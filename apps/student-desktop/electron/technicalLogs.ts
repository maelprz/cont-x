import { app, ipcMain } from "electron";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { safeTechnicalCode, technicalLogBatchSize, trackedSupabaseFetch, type TechnicalEvent, type TechnicalEventInput } from "../../../packages/shared/technicalEvents";

const maxPending = 600;
const routineStorageChannels = new Set([
  "save-offline-draft", "list-offline-operations", "enqueue-offline-operation",
  "acknowledge-offline-operation", "update-offline-timing",
]);
const streamId = randomUUID();
let pending: TechnicalEvent[] | undefined;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const queuePath = () => join(app.getPath("userData"), "technical-events.json");

function events(): TechnicalEvent[] {
  if (!pending) {
    try {
      const path = queuePath();
      const stored: unknown = statSync(path).size < 1024 * 1024 ? JSON.parse(readFileSync(path, "utf8")) : [];
      pending = Array.isArray(stored) ? stored.filter((event) => event?.source === "electron_main" &&
        Date.parse(event.occurred_at) >= Date.now() - 7 * 24 * 60 * 60 * 1000).slice(-maxPending) : [];
    } catch { pending = []; }
  }
  return pending;
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  try {
    const file = queuePath();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify(events()));
    renameSync(`${file}.tmp`, file);
  } catch { /* Keep telemetry best effort, even during a filesystem failure. */ }
}

export function recordNativeEvent(event: TechnicalEventInput) {
  const current = events();
  current.push({ ...event, id: randomUUID(), stream_id: streamId, occurred_at: new Date().toISOString(), source: "electron_main" });
  if (current.length > maxPending) {
    const routine = current.findIndex((row) => row.kind !== "crash" && row.outcome !== "failure");
    current.splice(Math.max(0, routine), 1);
  }
  if (event.kind === "crash") save();
  else saveTimer ??= setTimeout(save, 300).unref();
}

export const trackedNativeFetch = trackedSupabaseFetch(() => recordNativeEvent);

export function registerTechnicalLogging(isMainFrame: (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) => boolean) {
  recordNativeEvent({ kind: "lifecycle", operation: "electron_started" });
  process.on("uncaughtExceptionMonitor", () => recordNativeEvent({ kind: "crash", operation: "main_process", outcome: "failure", detail_code: "uncaught_exception" }));
  app.on("child-process-gone", (_event, details) => recordNativeEvent({ kind: "crash", operation: "child_process", outcome: "failure", detail_code: safeTechnicalCode(details.reason) }));
  app.on("before-quit", () => { recordNativeEvent({ kind: "lifecycle", operation: "electron_quit" }); save(); });

  ipcMain.handle("list-technical-events", (event) => isMainFrame(event) ? events().slice(0, technicalLogBatchSize) : []);
  ipcMain.handle("ack-technical-events", (event, ids: unknown) => {
    if (!isMainFrame(event) || !Array.isArray(ids) || ids.length > technicalLogBatchSize || ids.some((id) => typeof id !== "string")) return;
    const sent = new Set(ids);
    pending = events().filter(({ id }) => !sent.has(id));
    save();
  });
  ipcMain.on("observe-technical-ipc", (event, channel: unknown, outcome: unknown, duration: unknown) => {
    if (!isMainFrame(event) || typeof channel !== "string" || !/^[a-z-]{1,48}$/.test(channel) ||
      (outcome !== "success" && outcome !== "failure") || typeof duration !== "number" || !Number.isFinite(duration)) return;
    if (outcome === "success" && routineStorageChannels.has(channel)) return;
    const kind = channel === "run-test-cases" || channel === "run-local-code" || channel === "grade-local-submission" ? "compiler" : "lifecycle";
    recordNativeEvent({ kind, operation: safeTechnicalCode(channel), outcome, duration_ms: Math.max(0, Math.min(duration, 3600000)),
      ...(outcome === "failure" ? { detail_code: "ipc_failed" } : {}) });
  });
}
