import { ExamSessionAuthError, getSessionQuestions, getSessionRules, getSessionTiming } from "./examService";
import { supabase } from './supabaseClient';
import type { AuthUser } from "./authService";
import type { OfflineExamSnapshot, OfflineAttemptKey } from "../types/offlineExam";

const resumeKey = "contx-active-offline-attempt";
const examSignInMessage = 'Your session expired. Sign in again with the same student account, then reopen this exam.';

export async function requireExamSession(studentId: string, refresh = false) {
  const { data: { session }, error } = await (refresh ? supabase.auth.refreshSession() : supabase.auth.getSession());
  if (error && (error.name === 'AuthRetryableFetchError' || (error.status ?? 0) >= 500)) {
    throw new Error('Could not verify your sign-in. Check your connection and try again.');
  }
  if (error || session?.user.id !== studentId) throw new Error(examSignInMessage);
  return session;
}

export function rememberOfflineAttempt(user: AuthUser, sessionId: string) {
  localStorage.setItem(resumeKey, JSON.stringify({ user, sessionId }));
}

export function getOfflineResumeIdentity(): { user: AuthUser; sessionId: string } | null {
  try {
    const data = JSON.parse(localStorage.getItem(resumeKey) ?? "null");
    return data?.user?.role === "student" && typeof data.sessionId === "string" ? data : null;
  } catch {
    return null;
  }
}

export function forgetOfflineAttempt(key?: OfflineAttemptKey) {
  const active = getOfflineResumeIdentity();
  if (!key || (active?.user.id === key.studentId && active.sessionId === key.sessionId)) {
    localStorage.removeItem(resumeKey);
  }
}

export async function recoverOfflineAttempt(user: AuthUser): Promise<OfflineExamSnapshot | null> {
  const resume = getOfflineResumeIdentity();
  const storedSessionId = resume?.user.id === user.id ? resume.sessionId : undefined;
  if (storedSessionId) {
    const exam = await window.ipcRenderer.loadOfflineExam({ studentId: user.id, sessionId: storedSessionId });
    if (exam) return exam;
  }

  // The downloaded exam and draft can survive even if Chromium lost the resume pointer.
  const { data, error } = await supabase.from("exam_sessions")
    .select("id")
    .eq("student_id", user.id)
    .eq("status", "in_progress")
    .order("joined_at", { ascending: false });
  if (error) throw new Error("Could not check for a saved exam. Reconnect and try signing in again.");

  for (const { id } of data) {
    if (id === storedSessionId) continue;
    const exam = await window.ipcRenderer.loadOfflineExam({ studentId: user.id, sessionId: id });
    if (exam) return exam;
  }
  return null;
}

export async function prepareOfflineExam(
  studentId: string,
  sessionId: string,
  classExamId: string,
  exam: { id: string | null; title: string | null },
): Promise<OfflineExamSnapshot> {
  const session = await requireExamSession(studentId);
  try {
    return await downloadOfflineExam(studentId, sessionId, classExamId, exam, session.access_token);
  } catch (error) {
    if (!(error instanceof ExamSessionAuthError)) throw error;
  }

  const refreshed = await requireExamSession(studentId, true);
  try {
    return await downloadOfflineExam(studentId, sessionId, classExamId, exam, refreshed.access_token);
  } catch (error) {
    if (error instanceof ExamSessionAuthError) throw new Error(examSignInMessage);
    throw error;
  }
}

async function downloadOfflineExam(
  studentId: string,
  sessionId: string,
  classExamId: string,
  exam: { id: string | null; title: string | null },
  accessToken: string,
): Promise<OfflineExamSnapshot> {
  const [questions, rules, { timing, timingReceivedAt }] = await Promise.all([
    getSessionQuestions(sessionId),
    getSessionRules(sessionId),
    getSessionTiming(sessionId).then((timing) => ({ timing, timingReceivedAt: Date.now() })),
  ]);

  if (
    questions.length === 0 ||
    timing.classExamId !== classExamId ||
    ![timing.serverNow, timing.normalDeadline, timing.hardDeadline].every((value) =>
      Number.isFinite(Date.parse(value)),
    )
  ) {
    throw new Error("The exam download is incomplete. Try again.");
  }

  if (timing.sessionStatus !== "in_progress" || timing.forceSubmit) {
    throw new Error("This exam attempt is no longer active.");
  }

  const snapshot: OfflineExamSnapshot = {
    studentId, sessionId, examId: exam.id ?? undefined, title: exam.title ?? undefined,
    questions, rules, timing, timingReceivedAt,
  };
  const prepared = await window.ipcRenderer.prepareOfflineExam(snapshot, accessToken).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Could not download the exam. Try again.';
    throw new Error(message.replace(/^Error invoking remote method 'prepare-offline-exam': (?:Error: )?/, ''));
  });
  if (!prepared) throw new ExamSessionAuthError(examSignInMessage);
  return prepared;
}

export function finishOfflineExam(key: OfflineAttemptKey): void {
  void window.ipcRenderer.deleteOfflineExam(key).then(() => forgetOfflineAttempt(key)).catch(() => {
    console.warn("Could not remove the completed offline exam from local storage.");
  });
}
