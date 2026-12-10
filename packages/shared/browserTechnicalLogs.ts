import { safeTechnicalCode, technicalLogBatchSize, technicalLogFlushIntervalMs, type TechnicalEvent, type TechnicalEventInput, type TechnicalSource } from "./technicalEvents";

const maxPending = 1000;
const retryAgeMs = 7 * 24 * 60 * 60 * 1000;
const runtimeErrorNames = new Set(["TypeError", "ReferenceError", "RangeError", "SyntaxError", "SecurityError", "QuotaExceededError"]);

function runtimeErrorCode(error: unknown, fallback: string): string {
  return error instanceof Error && runtimeErrorNames.has(error.name) ? safeTechnicalCode(error.name) : fallback;
}
const dayMs = 24 * 60 * 60 * 1000;
// Supabase buckets the daily anonymous budget at midnight in Asia/Manila (UTC+8).
const budgetDayOffsetMs = 8 * 60 * 60 * 1000;
type Session = { user: { id: string }; access_token: string } | null;
type PendingEvent = { owner: string | null; event: TechnicalEvent };

export function createBrowserTechnicalLogs(source: TechnicalSource, url: string, key: string, durable = false) {
  const queueKey = `contx-technical-queue-${source}`;
  const cooldownKey = `${queueKey}-anonymous-cooldown`;
  const cooldowns = new Map<string | null, { until: number; failures: number }>();
  let pending: PendingEvent[] = [];
  let storage: Storage | undefined;
  try {
    storage = durable ? window.localStorage : window.sessionStorage;
    const saved: unknown = JSON.parse(storage.getItem(queueKey) ?? "[]");
    if (Array.isArray(saved)) pending = saved.filter((row) => row?.event?.source === source).slice(-maxPending);
    const until = Number(storage.getItem(cooldownKey));
    if (until > Date.now()) cooldowns.set(null, { until, failures: 0 });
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

  function backOff(owner: string | null, minimumMs = 0) {
    const previous = cooldowns.get(owner);
    const failures = Math.min((previous?.failures ?? 0) + 1, 6);
    const delay = Math.max(minimumMs, Math.min(30_000 * 2 ** (failures - 1), 15 * 60_000));
    const until = Math.max(previous?.until ?? 0, Date.now() + delay + Math.random() * 15_000);
    cooldowns.set(owner, { until, failures });
    if (owner === null) {
      try { storage?.setItem(cooldownKey, String(until)); } catch { /* Keep the in-memory cooldown. */ }
    }
  }

  async function upload(events: TechnicalEvent[], auth: Session = null, keepalive = false): Promise<boolean> {
    if (events.length === 0) return true;
    const owner = auth?.user.id ?? null;
    const cooldown = cooldowns.get(owner);
    if (cooldown && cooldown.until > Date.now()) return false;
    try {
      const response = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/record_technical_events`, {
        method: "POST",
        headers: { apikey: key, "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth.access_token}` } : {}) },
        body: JSON.stringify({ p_events: events }),
        signal: AbortSignal.timeout(8000),
        keepalive,
      });
      if (response.ok) {
        if (cooldowns.get(owner) === cooldown) cooldowns.delete(owner);
        return true;
      }
      if (response.status === 429) {
        const now = Date.now();
        const header = response.headers.get("Retry-After");
        const retryAfter = header === null ? 0 : /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - now;
        const body = await response.json().catch(() => null) as { message?: string } | null;
        const windowMs = owner === null && body?.message === "Anonymous technical event budget reached."
          ? dayMs - (now + budgetDayOffsetMs) % dayMs
          : 60_000 - now % 60_000;
        backOff(owner, Math.max(windowMs, Number.isFinite(retryAfter) ? retryAfter : 0));
      } else {
        backOff(owner);
      }
    } catch {
      backOff(owner);
    }
    return false;
  }

  async function flush(keepalive = false) {
    if (flushing || !navigator.onLine || pending.length === 0) return;
    flushing = true;
    try {
      const activeSession = session;
      pending = pending.filter(({ event }) => Date.parse(event.occurred_at) >= Date.now() - retryAgeMs);
      for (const owner of activeSession ? [null, activeSession.user.id] : [null]) {
        const batch = pending.filter((row) => row.owner === owner).slice(0, technicalLogBatchSize).map((row) => row.event);
        if (batch.length && await upload(batch, owner ? activeSession : null, keepalive)) {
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
      detail_code: event instanceof ErrorEvent ? runtimeErrorCode(event.error, "uncaught_error") : "asset_load_error", outcome: "failure" }), true);
    window.addEventListener("unhandledrejection", (event) => record({ kind: "error", operation: safeTechnicalCode(screen()),
      detail_code: runtimeErrorCode(event.reason, "unhandled_rejection"), outcome: "failure" }));
    window.addEventListener("offline", () => { record({ kind: "connectivity", operation: "went_offline" }); persist(); });
    window.addEventListener("online", () => { record({ kind: "connectivity", operation: "came_online" }); void flush(); });
    window.addEventListener("pagehide", () => { persist(); void flush(true); });
    window.setInterval(() => void flush(), technicalLogFlushIntervalMs);
  }

  return {
    record, capture, start, upload,
    setSession(value: Session) {
      if (session?.user.id !== value?.user.id) streamId = undefined;
      session = value;
    },
  };
}
