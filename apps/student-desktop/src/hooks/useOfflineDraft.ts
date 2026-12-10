import { useLayoutEffect, useRef, useState } from "react";
import type { OfflineExamDraft, OfflineExamSnapshot } from "../types/offlineExam";

export function useOfflineDraft(
  exam: OfflineExamSnapshot | null,
  draft: Omit<OfflineExamDraft, "questionTimesMs">,
  getTimesMs: () => Record<string, number>,
  paused: boolean,
) {
  const [error, setError] = useState(false);
  const latest = useRef({ draft, getTimesMs });
  latest.current = { draft, getTimesMs };
  const saveDraft = useRef<(() => void) | null>(null);
  const revision = exam && !paused ? JSON.stringify(draft) : null;

  useLayoutEffect(() => {
    if (!exam || paused) return;
    const key = { studentId: exam.studentId, sessionId: exam.sessionId };
    let active = true;
    let lastSent: string | undefined;
    let write = 0;
    let completed = 0;
    const save = async () => {
      const current = latest.current;
      const snapshot = { ...current.draft, questionTimesMs: current.getTimesMs() };
      const serialized = JSON.stringify(snapshot);
      if (serialized === lastSent) return;
      lastSent = serialized;
      const request = ++write;
      let failed = false;
      try {
        // Send each committed edit to Electron immediately, even during an earlier write.
        await window.ipcRenderer.saveOfflineDraft(key, snapshot);
      } catch {
        failed = true;
        if (request === write) lastSent = undefined;
      }
      if (active && request > completed) {
        completed = request;
        setError(failed);
      }
    };
    saveDraft.current = () => void save();
    void save();
    const onVisibility = () => { if (document.visibilityState === "hidden") void save(); };
    const interval = setInterval(() => void save(), 1000);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      saveDraft.current = null;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [exam, paused]);
  useLayoutEffect(() => {
    if (revision !== null) saveDraft.current?.();
  }, [revision]);

  return error;
}
