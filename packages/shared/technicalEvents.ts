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
      const length = Number(response.headers.get("content-length"));
      if (!response.ok && length > 0 && length <= 8192 && response.headers.get("content-type")?.includes("application/json")) {
        void response.clone().json().then((body: { code?: unknown } | null) => {
          const code = body?.code;
          record(typeof code === "string" && /^(?:[0-9A-Z]{5}|PGRST[0-9]{3})$/.test(code)
            ? { ...event, detail_code: `db_${code.toLowerCase()}` } : event);
        }, () => record(event));
      } else record(event);
      return response;
    } catch (error) {
      const code = error instanceof Error ? error.name : "";
      record({ kind: "request", operation, detail_code: code === "AbortError" ? "cancelled" : code === "TimeoutError" ? "timeout" : "network_error",
        outcome: "failure", duration_ms: Date.now() - started });
      throw error;
    }
  };
}
