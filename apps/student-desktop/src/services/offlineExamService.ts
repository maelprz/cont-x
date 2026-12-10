import { getSessionQuestions, getSessionRules, getSessionTiming } from "./examService";
import { supabase } from './supabaseClient';
import type { AuthUser } from "./authService";
import type { OfflineExamSnapshot, OfflineAttemptKey } from "../types/offlineExam";

const resumeKey = "contx-active-offline-attempt";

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

  const { data: { session }, error } = await supabase.auth.getSession();
  const signInMessage = 'Reconnect and sign in with the same student account to download the exam.';
  if (error || session?.user.id !== studentId) throw new Error(signInMessage);
  const snapshot: OfflineExamSnapshot = {
    studentId, sessionId, examId: exam.id ?? undefined, title: exam.title ?? undefined,
    questions, rules, timing, timingReceivedAt,
  };
  const download = (token: string) => window.ipcRenderer.prepareOfflineExam(snapshot, token).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Could not download the exam. Try again.';
    throw new Error(message.replace(/^Error invoking remote method 'prepare-offline-exam': (?:Error: )?/, ''));
  });
  const prepared = await download(session.access_token);
  if (prepared) return prepared;

  const { data, error: refreshError } = await supabase.auth.refreshSession();
  if (refreshError || data.session?.user.id !== studentId) throw new Error(signInMessage);
  const retried = await download(data.session.access_token);
  if (!retried) throw new Error(signInMessage);
  return retried;
}

export function finishOfflineExam(key: OfflineAttemptKey): void {
  void window.ipcRenderer.deleteOfflineExam(key).then(() => forgetOfflineAttempt(key)).catch(() => {
    console.warn("Could not remove the completed offline exam from local storage.");
  });
}
