import { ipcRenderer, contextBridge } from "electron";
import type { ViolationEvent } from "../src/types/violationEvent";
import type {
  OfflineAttemptKey,
  OfflineExamDraft,
  OfflineExamSnapshot,
  OfflineOperation,
} from "../src/types/offlineExam";
import type { SubmittedAnswer } from "../src/services/examService";
import type { LocalSubmission } from "../src/types/localGrading";
import type { RunOutcome } from "../src/services/codeExecutionService";
import type { TechnicalEvent } from "../../../packages/shared/technicalEvents";

async function invokeTracked<T>(channel: string, ...args: unknown[]): Promise<T> {
  const started = Date.now();
  let outcome = "failure";
  try {
    const result = await ipcRenderer.invoke(channel, ...args) as T;
    outcome = "success";
    return result;
  } finally {
    try { ipcRenderer.send("observe-technical-ipc", channel, outcome, Date.now() - started); }
    catch { /* A closing window can no longer send telemetry. */ }
  }
}

// --------- Expose some API to the Renderer process ---------
contextBridge.exposeInMainWorld("ipcRenderer", {
  listTechnicalEvents: (): Promise<TechnicalEvent[]> => ipcRenderer.invoke("list-technical-events"),
  acknowledgeTechnicalEvents: (ids: string[]): Promise<void> => ipcRenderer.invoke("ack-technical-events", ids),
  runLocalCode: (
    key: OfflineAttemptKey,
    questionId: string,
    code: string,
    visibleOnly: boolean,
    operationId?: string,
  ): Promise<RunOutcome> =>
    invokeTracked("run-local-code", key, questionId, code, visibleOnly, operationId),
  gradeLocalSubmission: (
    key: OfflineAttemptKey,
    status: LocalSubmission["status"],
    answers: SubmittedAnswer[],
    requestedAt?: string,
  ): Promise<LocalSubmission> =>
    invokeTracked("grade-local-submission", key, status, answers, requestedAt),
  invoke(channel: string, payload: unknown) {
    if (channel !== "run-test-cases")
      throw new Error("IPC channel is not allowed.");
    return invokeTracked(channel, payload);
  },
  onViolation: (callback: (payload: ViolationEvent) => void) => {
    const listener = (_event: unknown, payload: ViolationEvent) =>
      callback(payload);
    ipcRenderer.on("violation-detected", listener);
    return () => ipcRenderer.off("violation-detected", listener); // cleanup for React
  },

  exitApp: () => ipcRenderer.send("exit-app"),
  setExamProcessMonitoring: (enabled: boolean) =>
    ipcRenderer.send("set-exam-process-monitoring", enabled),
  checkExamApps: (closeApps: boolean): Promise<string[]> =>
    invokeTracked("check-exam-apps", closeApps),
  endExamAppCheck: () => ipcRenderer.send("end-exam-app-check"),
  checkOfflineExamStorage: (): Promise<boolean> =>
    invokeTracked("check-offline-exam-storage"),
  prepareOfflineExam: (snapshot: OfflineExamSnapshot, accessToken: string): Promise<OfflineExamSnapshot | null> =>
    invokeTracked("prepare-offline-exam", snapshot, accessToken),
  loadOfflineExam: (
    key: OfflineAttemptKey,
  ): Promise<OfflineExamSnapshot | null> =>
    invokeTracked("load-offline-exam", key),
  updateOfflineTiming: (
    key: OfflineAttemptKey,
    timing: OfflineExamSnapshot["timing"],
    receivedAt: number,
  ): Promise<void> =>
    invokeTracked("update-offline-timing", key, timing, receivedAt),
  deleteOfflineExam: (key: OfflineAttemptKey): Promise<void> =>
    invokeTracked("delete-offline-exam", key),
  saveOfflineDraft: (
    key: OfflineAttemptKey,
    draft: OfflineExamDraft,
  ): Promise<void> => invokeTracked("save-offline-draft", key, draft),
  enqueueOfflineOperation: (
    key: OfflineAttemptKey,
    operation: OfflineOperation,
  ): Promise<void> =>
    invokeTracked("enqueue-offline-operation", key, operation),
  listOfflineOperations: (
    key: OfflineAttemptKey,
  ): Promise<OfflineOperation[]> =>
    invokeTracked("list-offline-operations", key),
  acknowledgeOfflineOperation: (
    key: OfflineAttemptKey,
    operation: OfflineOperation,
  ): Promise<void> =>
    invokeTracked("acknowledge-offline-operation", key, operation),
});
