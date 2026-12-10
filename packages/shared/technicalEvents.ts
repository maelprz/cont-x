export type TechnicalSource = "teacher_web" | "student_desktop" | "electron_main" | "compiler_server";
export type TechnicalKind = "click" | "navigation" | "request" | "auth" | "lifecycle" | "connectivity" | "sync" | "lockdown" | "compiler" | "error" | "crash";
export type TechnicalOutcome = "success" | "failure" | "observed";

export interface TechnicalEventInput {
  kind: TechnicalKind;
  operation: string;
  outcome?: TechnicalOutcome;
  detail_code?: string;
  status?: number;
  duration_ms?: number;
}

export interface TechnicalEvent extends TechnicalEventInput {
  id: string;
  stream_id: string;
  source: TechnicalSource;
  occurred_at: string;
}

// The deployed ingestion RPC accepts at most 50 events per request.
export const technicalLogBatchSize = 50;
export const technicalLogFlushIntervalMs = 30_000;

const metadataCode = /^[a-z][a-z0-9_]{0,63}$/;

export function safeTechnicalCode(value: string, fallback = "unknown"): string {
  const code = value.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/-/g, "_").toLowerCase();
  return metadataCode.test(code) ? code : fallback;
}

type RecordEvent = (event: TechnicalEventInput) => void;

const authErrorCodes = new Set([
  "bad_jwt", "email_not_confirmed", "invalid_credentials", "over_request_rate_limit",
  "refresh_token_already_used", "refresh_token_not_found", "request_timeout",
  "session_expired", "session_not_found", "user_banned",
]);
const httpFailureCodes: Record<number, string> = {
  400: "invalid_request", 401: "authentication_required", 403: "permission_denied",
  404: "not_found", 408: "timeout", 409: "conflict", 413: "payload_too_large",
  422: "invalid_data", 429: "rate_limited", 500: "server_error",
  502: "bad_gateway", 503: "service_unavailable", 504: "gateway_timeout",
};

export function httpFailureCode(status: number): string {
  return httpFailureCodes[status] ?? "http_error";
}

export function requestFailureCode(error: unknown, signal?: AbortSignal | null): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "TimeoutError" || signal?.reason?.name === "TimeoutError") return "timeout";
  if (name === "AbortError" || signal?.aborted) return "cancelled";
  return typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "network_error";
}

async function responseFailureCode(response: Response, authRequest: boolean): Promise<string> {
  const fallback = httpFailureCode(response.status);
  const limit = 8192;
  if (!response.headers.get("content-type")?.includes("json") || Number(response.headers.get("content-length")) > limit) return fallback;
  try {
    const reader = response.clone().body?.getReader();
    if (!reader) return fallback;
    const timeout = setTimeout(() => { void reader.cancel().catch(() => {}); }, 1500);
    try {
      const decoder = new TextDecoder();
      let size = 0;
      let payload = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) return fallback;
        payload += decoder.decode(value, { stream: true });
      }
      const body = JSON.parse(payload + decoder.decode()) as { code?: unknown; error_code?: unknown } | null;
      const code = body?.error_code ?? body?.code;
      if (typeof code !== "string") return fallback;
      if (authRequest && authErrorCodes.has(code)) return `auth_${code}`;
      return /^(?:[0-9A-Z]{5}|PGRST[0-9]{3})$/.test(code) ? `db_${code.toLowerCase()}` : fallback;
    } finally {
      clearTimeout(timeout);
      void reader.cancel().catch(() => {});
    }
  } catch { return fallback; }
}

export function trackedSupabaseFetch(capture: () => RecordEvent, transport = globalThis.fetch.bind(globalThis)): typeof fetch {
  return async (input, init) => {
    const segments = new URL(typeof input === "string" || input instanceof URL ? input : input.url).pathname.split("/");
    const [, area, , resource, rpc] = segments;
    let operation = "supabase_request";
    if (area === "rest" && resource === "rpc") operation = safeTechnicalCode(`rpc_${rpc ?? "unknown"}`);
    else if (area === "rest") operation = safeTechnicalCode(`table_${resource ?? "unknown"}`);
    else if (area === "auth") operation = safeTechnicalCode(`auth_${resource ?? "unknown"}`);
    else if (area === "functions") operation = safeTechnicalCode(`function_${resource ?? "unknown"}`);
    else if (area === "storage") operation = "storage_request";

    if (operation === "rpc_record_technical_events" || operation === "rpc_get_technical_logs") return transport(input, init);
    const record = capture();
    const started = Date.now();
    const method = safeTechnicalCode(init?.method ?? (input instanceof Request ? input.method : "GET"));
    try {
      const response = await transport(input, init);
      if (response.ok && operation === "rpc_get_session_timing") return response;
      const event: TechnicalEventInput = { kind: "request", operation, detail_code: method, status: response.status,
        outcome: response.ok ? "success" : "failure", duration_ms: Date.now() - started };
      if (response.ok) record(event);
      else void responseFailureCode(response, area === "auth").then((detail_code) => record({ ...event, detail_code }));
      return response;
    } catch (error) {
      record({ kind: "request", operation, detail_code: requestFailureCode(error, init?.signal ?? (input instanceof Request ? input.signal : undefined)),
        outcome: "failure", duration_ms: Date.now() - started });
      throw error;
    }
  };
}
