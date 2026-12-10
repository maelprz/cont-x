import { createPool, type Pool, type ResultSetHeader, type RowDataPacket } from "mysql2/promise";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import type { OfflineAttemptKey, OfflineExamDraft, OfflineExamSnapshot, OfflineOperation } from "../../src/types/offlineExam";
import { openEmbeddedExamStorage } from "./embeddedExamStorage";
import { examDownload, queueSlot, restoreExam } from "./offlineStorageData";
import { checkGradingProtection, openSnapshot, protectSnapshot, sealGradingData } from './gradingProtection';

const TIMEOUT_MS = 5_000;
let pool: Pool | undefined;
let configFile: string | undefined;
let embeddedFile: string | undefined;
let embedded: ReturnType<typeof openEmbeddedExamStorage> | undefined;
const draftWrites = new Map<string, { latest?: string; completion: Promise<void> }>();

function attemptId(key: OfflineAttemptKey): string {
  return `${key.studentId}:${key.sessionId}`;
}

export function configureOfflineExamStorage(sqlitePath: string, mysqlConfigPath?: string): void {
  embeddedFile = sqlitePath;
  configFile = mysqlConfigPath;
}

function getPool(): Pool | undefined {
  if (pool) return pool;
  if (embedded) return undefined;

  let config: NodeJS.Dict<string> = {};
  if (configFile) {
    try {
      config = parseEnv(readFileSync(configFile, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw new Error("Could not read the local MySQL configuration.");
      }
    }
  }
  const setting = (key: string) => process.env[key] ?? config[key];
  const mode = setting("CONTX_OFFLINE_STORAGE") ?? "auto";
  if (mode !== "auto" && mode !== "mysql" && mode !== "embedded") {
    throw new Error("CONTX_OFFLINE_STORAGE must be auto, mysql, or embedded.");
  }
  const user = setting("CONTX_MYSQL_USER");
  const password = setting("CONTX_MYSQL_PASSWORD");
  if (mode === "embedded" || (mode === "auto" && user === undefined && password === undefined)) {
    return undefined;
  }
  if (!user || !password) {
    throw new Error("Set both the username and password for local exam storage.");
  }

  const port = Number(setting("CONTX_MYSQL_PORT") ?? 3306);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("The local MySQL port is invalid.");
  }

  pool = createPool({
    host: "127.0.0.1",
    port,
    user,
    password,
    database: setting("CONTX_MYSQL_DATABASE") ?? "contx_offline",
    connectTimeout: TIMEOUT_MS,
    connectionLimit: 2,
  });
  return pool;
}

function getEmbeddedStorage() {
  if (!embeddedFile) throw new Error("Built-in exam storage has no database path.");
  return embedded ??= openEmbeddedExamStorage(embeddedFile);
}

export async function checkOfflineExamStorage(): Promise<"mysql" | "embedded"> {
  await checkGradingProtection();
  const db = getPool();
  getEmbeddedStorage().check();
  if (!db) return "embedded";

  await db.query({
    sql: `CREATE TABLE IF NOT EXISTS offline_exam_snapshots (
      student_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      session_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      snapshot JSON NOT NULL,
      PRIMARY KEY (student_id, session_id)
    ) ENGINE=InnoDB`,
    timeout: TIMEOUT_MS,
  });
  await db.query({
    sql: `CREATE TABLE IF NOT EXISTS offline_exam_queue (
      sequence_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      student_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      session_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      slot VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      operation JSON NOT NULL,
      UNIQUE KEY attempt_slot (student_id, session_id, slot),
      FOREIGN KEY (student_id, session_id)
        REFERENCES offline_exam_snapshots (student_id, session_id) ON DELETE CASCADE
    ) ENGINE=InnoDB`,
    timeout: TIMEOUT_MS,
  });
  return "mysql";
}

export async function saveOfflineExam(snapshot: OfflineExamSnapshot): Promise<void> {
  snapshot = await protectSnapshot(snapshot);
  const db = getPool();
  if (!db) return getEmbeddedStorage().save(snapshot);
  const payload = JSON.stringify(examDownload(snapshot));

  await db.execute({
    sql: `INSERT INTO offline_exam_snapshots (student_id, session_id, snapshot)
      VALUES (?, ?, ?) AS incoming
      ON DUPLICATE KEY UPDATE snapshot = JSON_MERGE_PATCH(offline_exam_snapshots.snapshot, incoming.snapshot)`,
    timeout: TIMEOUT_MS,
  }, [snapshot.studentId, snapshot.sessionId, payload]);
}

export async function loadOfflineExam(key: OfflineAttemptKey): Promise<OfflineExamSnapshot | null> {
  const db = getPool();
  if (!db) return openStoredExam(getEmbeddedStorage().load(key));
  const [rows] = await db.execute<RowDataPacket[]>({
    sql: `SELECT s.snapshot, q.operation AS submission
      FROM offline_exam_snapshots s LEFT JOIN offline_exam_queue q
        ON q.student_id = s.student_id AND q.session_id = s.session_id AND q.slot = 'submit'
      WHERE s.student_id = ? AND s.session_id = ?`,
    timeout: TIMEOUT_MS,
  }, [key.studentId, key.sessionId]);
  if (!rows[0]) return null;
  const snapshot = typeof rows[0].snapshot === 'string' ? JSON.parse(rows[0].snapshot) : rows[0].snapshot;
  const queued = rows[0].submission;
  const operation = typeof queued === "string" ? JSON.parse(queued) : queued;
  snapshot.draft = getEmbeddedStorage().readJournaledDraft(key) ?? snapshot.draft;
  return openStoredExam(restoreExam(key, snapshot, operation));
}

async function openStoredExam(stored: OfflineExamSnapshot | null): Promise<OfflineExamSnapshot | null> {
  const exam = await openSnapshot(stored);
  // Upgrade older complete downloads on first access; do not discard saved drafts.
  if (exam?.gradingMaterial && !exam.protectedGradingMaterial) await saveOfflineExam(exam);
  return exam;
}

export async function saveLocalGradingState(key: OfflineAttemptKey, state: OfflineExamSnapshot['gradingState']): Promise<void> {
  const protectedState = await sealGradingData(state);
  const db = getPool();
  if (!db) return getEmbeddedStorage().saveGradingState(key, protectedState);
  await db.execute({
    sql: "UPDATE offline_exam_snapshots SET snapshot = JSON_SET(JSON_REMOVE(snapshot, '$.gradingState'), '$.protectedGradingState', ?) WHERE student_id = ? AND session_id = ?",
    timeout: TIMEOUT_MS,
  }, [protectedState, key.studentId, key.sessionId]);
}

export async function saveOfflineDraft(key: OfflineAttemptKey, draft: OfflineExamDraft): Promise<void> {
  const db = getPool();
  if (!db) return getEmbeddedStorage().saveDraft(key, draft);

  // Commit to the local journal before waiting for MySQL so a reboot can recover the newest edit.
  const journal = getEmbeddedStorage();
  const payload = JSON.stringify(draft);
  journal.journalDraft(key, payload);
  const id = attemptId(key);
  const pending = draftWrites.get(id);
  if (pending) {
    pending.latest = payload;
    return pending.completion;
  }

  const queue: { latest?: string; completion: Promise<void> } = {
    latest: payload,
    completion: Promise.resolve().then(async () => {
      try {
        while (queue.latest) {
          const next = queue.latest;
          queue.latest = undefined;
          const [result] = await db.execute<ResultSetHeader>({
            sql: `UPDATE offline_exam_snapshots SET snapshot = JSON_SET(snapshot, '$.draft', CAST(? AS JSON))
              WHERE student_id = ? AND session_id = ?`,
            timeout: TIMEOUT_MS,
          }, [next, key.studentId, key.sessionId]);
          if (!result.affectedRows) throw new Error("Offline exam snapshot is missing.");
          journal.clearJournaledDraft(key, next);
        }
      } finally {
        draftWrites.delete(id);
      }
    }),
  };
  draftWrites.set(id, queue);
  return queue.completion;
}

export async function enqueueOfflineOperation(key: OfflineAttemptKey, operation: OfflineOperation): Promise<void> {
  const db = getPool();
  if (!db) return getEmbeddedStorage().enqueue(key, operation);
  const slot = queueSlot(operation);
  await db.execute({
    sql: `INSERT INTO offline_exam_queue (student_id, session_id, slot, operation) VALUES (?, ?, ?, ?) AS incoming
      ON DUPLICATE KEY UPDATE operation = IF(offline_exam_queue.slot = 'live', incoming.operation, offline_exam_queue.operation)`,
    timeout: TIMEOUT_MS,
  }, [key.studentId, key.sessionId, slot, JSON.stringify(operation)]);
}

export async function listOfflineOperations(key: OfflineAttemptKey): Promise<OfflineOperation[]> {
  const db = getPool();
  if (!db) return getEmbeddedStorage().list(key);
  const [rows] = await db.execute<RowDataPacket[]>({
    sql: `SELECT operation FROM offline_exam_queue WHERE student_id = ? AND session_id = ?
      ORDER BY CASE
        WHEN slot = 'submit' THEN 2
        WHEN JSON_UNQUOTE(JSON_EXTRACT(operation, '$.kind')) = 'graded' THEN 0
        ELSE 1
      END, sequence_id LIMIT 50`,
    timeout: TIMEOUT_MS,
  }, [key.studentId, key.sessionId]);
  return rows.map((row) => row.operation);
}

export async function acknowledgeOfflineOperation(key: OfflineAttemptKey, operation: OfflineOperation): Promise<void> {
  if (operation.kind === 'submit' && (await listOfflineOperations(key)).some(queued => queued.id === operation.id && queued.kind === 'submit')) {
    // A teacher extension reopens a timed-out attempt, retaining prior check penalties.
    const exam = await loadOfflineExam(key);
    if (exam?.gradingState) {
      const state = { ...exam.gradingState, submission: undefined };
      await saveLocalGradingState(key, state);
    }
  }
  const db = getPool();
  if (!db) return getEmbeddedStorage().acknowledge(key, operation);
  const slot = queueSlot(operation);
  if (operation.kind === "submit") {
    // Reopen the frozen draft after a teacher extension.
    await draftWrites.get(attemptId(key))?.completion.catch(() => {});
    const connection = await db.getConnection();
    let reopened = false;
    try {
      await connection.beginTransaction();
      const [deleted] = await connection.execute<ResultSetHeader>({
        sql: `DELETE FROM offline_exam_queue WHERE student_id = ? AND session_id = ? AND slot = 'submit'
          AND JSON_UNQUOTE(JSON_EXTRACT(operation, '$.id')) = ?`,
        timeout: TIMEOUT_MS,
      }, [key.studentId, key.sessionId, operation.id]);
      reopened = deleted.affectedRows > 0;
      if (reopened) {
        await connection.execute({
          sql: `UPDATE offline_exam_snapshots
            SET snapshot = JSON_REMOVE(JSON_SET(snapshot, '$.draft', CAST(? AS JSON)), '$.gradingState.submission')
            WHERE student_id = ? AND session_id = ?`,
          timeout: TIMEOUT_MS,
        }, [JSON.stringify(operation.submission.draft), key.studentId, key.sessionId]);
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    if (reopened) getEmbeddedStorage().clearJournaledDraft(key);
    return;
  }
  await db.execute({
    sql: `DELETE FROM offline_exam_queue WHERE student_id = ? AND session_id = ? AND slot = ?
      AND JSON_UNQUOTE(JSON_EXTRACT(operation, '$.id')) = ?`,
    timeout: TIMEOUT_MS,
  }, [key.studentId, key.sessionId, slot, operation.id]);
}

export async function updateOfflineTiming(
  key: OfflineAttemptKey, timing: OfflineExamSnapshot["timing"], receivedAt: number,
): Promise<void> {
  const db = getPool();
  if (!db) return getEmbeddedStorage().updateTiming(key, timing, receivedAt);
  await db.execute({
    sql: `UPDATE offline_exam_snapshots
      SET snapshot = JSON_SET(snapshot, '$.timing', CAST(? AS JSON), '$.timingReceivedAt', CAST(? AS UNSIGNED))
      WHERE student_id = ? AND session_id = ? AND JSON_EXTRACT(snapshot, '$.timingReceivedAt') <= ?`,
    timeout: TIMEOUT_MS,
  }, [JSON.stringify(timing), receivedAt, key.studentId, key.sessionId, receivedAt]);
}

export async function deleteOfflineExam(key: OfflineAttemptKey): Promise<void> {
  const db = getPool();
  if (!db) return getEmbeddedStorage().delete(key);
  await draftWrites.get(attemptId(key))?.completion.catch(() => {});
  await db.execute({
    sql: "DELETE FROM offline_exam_snapshots WHERE student_id = ? AND session_id = ?",
    timeout: TIMEOUT_MS,
  }, [key.studentId, key.sessionId]);
  getEmbeddedStorage().clearJournaledDraft(key);
}

export function closeOfflineExamStorage(): void {
  const db = pool;
  pool = undefined;
  void db?.end().catch(() => {});
  embedded?.close();
  embedded = undefined;
}
