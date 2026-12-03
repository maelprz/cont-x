import { safeTechnicalCode, type TechnicalEvent, type TechnicalEventInput, type TechnicalSource } from "./technicalEvents";

const maxPending = 1000;
const batchSize = 40;
const retryAgeMs = 7 * 24 * 60 * 60 * 1000;
type Session = { user: { id: string }; access_token: string } | null;
type PendingEvent = { owner: string | null; event: TechnicalEvent };

export function createBrowserTechnicalLogs(source: TechnicalSource, url: string, key: string, durable = false) {
  const queueKey = `contx-technical-queue-${source}`;
  let pending: PendingEvent[] = [];
  let storage: Storage | undefined;
  try {
    storage = durable ? window.localStorage : window.sessionStorage;
    const saved: unknown = JSON.parse(storage.getItem(queueKey) ?? "[]");
    if (Array.isArray(saved)) pending = saved.filter((row) => row?.event?.source === source).slice(-maxPending);
  } catch { /* Storage may be disabled. The in-memory queue still works. */ }

  let session: Session = null;
  let streamId: string | undefined;
  let flushing = false;
  let started = false;
  let persistTimer: number | undefined;

  function persist() {
    window.clearTimeout(persistTimer);
    persistTimer = undefined;
    try { storage?.setItem(queueKey, JSON.stringify(pending)); } catch { /* Keep the in-memory queue. */ }
  }

  async function upload(events: TechnicalEvent[], token?: string, keepalive = false): Promise<boolean> {
    if (events.length === 0) return true;
    try {
      const response = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/record_technical_events`, {
        method: "POST",
        headers: { apikey: key, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ p_events: events }),
        signal: AbortSignal.timeout(8000),
        keepalive,
      });
      return response.ok;
    } catch { return false; }
  }

  async function flush(keepalive = false) {
    if (flushing || !navigator.onLine || pending.length === 0) return;
    flushing = true;
    try {
      const activeSession = session;
      pending = pending.filter(({ event }) => Date.parse(event.occurred_at) >= Date.now() - retryAgeMs);
      for (const owner of activeSession ? [null, activeSession.user.id] : [null]) {
        const batch = pending.filter((row) => row.owner === owner).slice(0, batchSize).map((row) => row.event);
        if (batch.length && await upload(batch, owner ? activeSession?.access_token : undefined, keepalive)) {
          const sent = new Set(batch.map(({ id }) => id));
          pending = pending.filter(({ event }) => !sent.has(event.id));
        }
      }
    } finally {
      flushing = false;
      persist();
    }
  }

  function capture(): (event: TechnicalEventInput) => void {
    try {
      streamId ??= crypto.randomUUID();
      const eventStreamId = streamId;
      const owner = session?.user.id ?? null;
      return (event) => {
        try {
          pending.push({ owner, event: {
            ...event, source, stream_id: eventStreamId, id: crypto.randomUUID(), occurred_at: new Date().toISOString(),
          } });
          if (pending.length > maxPending) {
            const routine = pending.findIndex(({ event }) => event.outcome !== "failure" && event.kind !== "crash");
            pending.splice(Math.max(0, routine), 1);
          }
          if (event.kind === "crash") persist();
          else persistTimer ??= window.setTimeout(persist, 250);
        } catch { /* Telemetry must never interrupt the app. */ }
      };
    } catch { return () => {}; }
  }

  const record = (event: TechnicalEventInput) => capture()(event);

  function start(screen: () => string) {
    if (started) return;
    started = true;
    record({ kind: "lifecycle", operation: "app_opened" });
    document.addEventListener("click", (event) => {
      if (!event.isTrusted) return;
      const target = event.target instanceof Element ? event.target : null;
      const control = target?.closest("[data-technical-action],button,a,input,select,textarea,[role=button],[role=option]");
      const element = control?.tagName.toLowerCase() ?? "content";
      const action = control?.getAttribute("data-technical-action");
      record({ kind: "click", operation: safeTechnicalCode(screen()),
        detail_code: safeTechnicalCode(`click_${action ?? element}`) });
    }, true);
    window.addEventListener("error", (event) => record({ kind: "error", operation: safeTechnicalCode(screen()),
      detail_code: event instanceof ErrorEvent ? "uncaught_error" : "asset_load_error", outcome: "failure" }), true);
    window.addEventListener("unhandledrejection", () => record({ kind: "error", operation: safeTechnicalCode(screen()), detail_code: "unhandled_rejection", outcome: "failure" }));
    window.addEventListener("offline", () => { record({ kind: "connectivity", operation: "went_offline" }); persist(); });
    window.addEventListener("online", () => { record({ kind: "connectivity", operation: "came_online" }); void flush(); });
    window.addEventListener("pagehide", () => { persist(); void flush(true); });
    window.setInterval(() => void flush(), 5000);
  }

  return {
    record, capture, start, upload,
    setSession(value: Session) {
      if (session?.user.id !== value?.user.id) streamId = undefined;
      session = value;
    },
  };
}
