import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, RefreshCw } from "lucide-react";
import { AdminHeader } from "../../components/layoutAdmin/adminHeader";
import { AdminSidebar } from "../../components/layoutAdmin/adminSidebar";
import { TeacherSelect } from "../../components/shared/teacherSelect";
import { supabase } from "../../services/supabaseClient";
import type { TechnicalEvent } from "../../../../../packages/shared/technicalEvents";

const sources = {
  teacher_web: "Teacher Web", student_desktop: "Student Desktop",
  electron_main: "Electron Main", compiler_server: "Compiler Server",
};
const compilerSources = {
  ...sources,
  electron_main: "Student Desktop (Local Compiler)",
  compiler_server: "Teacher Web (Test Case Validation)",
};
const kinds = {
  click: "Clicks", navigation: "Navigation", request: "Requests", auth: "Authentication",
  lifecycle: "Processes", connectivity: "Connectivity", sync: "Offline Sync", lockdown: "Lockdown",
  compiler: "Compiler", error: "App Errors", crash: "Crashes",
};
const outcomes = { success: "Success", failure: "Failure", observed: "Observed" };
const ranges = { "24": "Last 24 hours", "168": "Last 7 days", "720": "Last 30 days" };
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "medium" });
const buttonClass = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--color-base-300)] bg-[var(--color-base-100)] px-3 text-sm font-medium hover:bg-[var(--color-base-200)] focus-visible:outline-2 disabled:opacity-40";

type TechnicalLogRow = Omit<TechnicalEvent, "outcome" | "detail_code" | "status" | "duration_ms"> & {
  actor_id: string | null;
  received_at: string;
  outcome: keyof typeof outcomes;
  detail_code: string | null;
  status: number | null;
  duration_ms: number | null;
};
type Cursor = { received_at: string; id: string } | null;

function options(labels: Record<string, string>) {
  return Object.entries(labels).map(([value, label]) => ({ value, label }));
}

function describe(code: string) {
  return code.replace(/_/g, " ");
}

const detailLabels: Readonly<Record<string, string>> = {
  offline: "Device offline",
  network_error: "Could not reach the service",
  cancelled: "Request cancelled",
  timeout: "Request timed out",
  rate_limited: "Too many requests",
  authentication_required: "Sign-in or a valid session is required",
  permission_denied: "Access denied",
  auth_user_banned: "Account disabled",
  auth_session_expired: "Sign-in session expired",
  auth_session_not_found: "Sign-in session no longer exists",
  auth_invalid_credentials: "Invalid sign-in credentials",
  db_42501: "Database permission denied",
  db_23505: "Duplicate record",
  db_23503: "Related database record is missing or still in use",
  db_57014: "Database query cancelled or timed out",
  db_pgrst116: "Database returned zero or multiple rows where one was expected",
};

function describeDetail(code: string) {
  return detailLabels[code] ?? (code.startsWith("db_") ? `Database error ${code.slice(3).toUpperCase()}` : describe(code));
}

export function TechnicalLogsScreen() {
  const [search, setSearch] = useState("");
  const [source, setSource] = useState<string | null>(null);
  const [kind, setKind] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [hours, setHours] = useState("24");
  const [cursors, setCursors] = useState<Cursor[]>([null]);
  const [refresh, setRefresh] = useState(0);
  const cursor = cursors[cursors.length - 1];
  const requestKey = JSON.stringify([search, source, kind, outcome, hours, cursor, refresh]);
  const [result, setResult] = useState<{ key: string; rows: TechnicalLogRow[]; error?: string }>();

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      try {
        const { data, error } = await supabase.rpc("get_technical_logs", {
          p_search: search.trim(), p_source: source, p_kind: kind, p_outcome: outcome,
          p_hours: Number(hours), p_before_id: cursor?.id ?? null, p_before_at: cursor?.received_at ?? null,
        }).abortSignal(controller.signal);
        if (error) throw new Error(error.message);
        if (!controller.signal.aborted) setResult({ key: requestKey, rows: data as TechnicalLogRow[] });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ key: requestKey, rows: [], error: error instanceof Error ? error.message : "Could not load technical logs." });
      }
    }, 200);
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [search, source, kind, outcome, hours, cursor, requestKey]);

  const current = result?.key === requestKey ? result : undefined;
  const rows = current?.rows.slice(0, 50) ?? [];

  function nextPage() {
    const last = rows.at(-1);
    if (last && current && current.rows.length > 50) setCursors((pages) => [...pages, { id: last.id, received_at: last.received_at }]);
  }

  return (
    <div className="flex h-screen bg-[var(--color-base-200)] text-[var(--color-base-content)]">
      <AdminSidebar activeItem="technicalLogs" />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <AdminHeader searchValue={search} searchPlaceholder="Search operations, error codes, or IDs"
          onSearchChange={(value) => { setSearch(value); setCursors([null]); }} />
        <main className="flex-1 overflow-y-auto px-6 py-6 lg:px-8">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="mb-1 text-2xl font-bold">Technical Logs</h1>
              <p className="text-sm opacity-70">Trace app requests, offline activity, lockdown, compiler runs, and errors.</p>
            </div>
            <button type="button" className={buttonClass} onClick={() => { setCursors([null]); setRefresh((count) => count + 1); }}>
              <RefreshCw size={16} aria-hidden="true" /> Refresh
            </button>
          </div>

          <div className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <TeacherSelect label="Time range" value={hours} options={options(ranges)} onChange={(value) => { setHours(value); setCursors([null]); }} />
            <TeacherSelect label="Source" value={source} options={[{ value: null, label: "All sources" }, ...options(kind === "compiler" ? compilerSources : sources)]}
              onChange={(value) => { setSource(value); setCursors([null]); }} />
            <TeacherSelect label="Event" value={kind} options={[{ value: null, label: "All events" }, ...options(kinds)]}
              onChange={(value) => { setKind(value); setCursors([null]); }} />
            <TeacherSelect label="Outcome" value={outcome} options={[{ value: null, label: "All outcomes" }, ...options(outcomes)]}
              onChange={(value) => { setOutcome(value); setCursors([null]); }} />
          </div>

          {!current && <p role="status" className="flex items-center gap-2 py-8 text-sm opacity-70"><Loader2 size={16} className="animate-spin" /> Loading technical logs…</p>}
          {current?.error && <p role="alert" className="rounded-xl bg-[var(--color-error)]/10 p-4 text-sm">{current.error}</p>}
          {current && !current.error && (
            <div className="overflow-x-auto rounded-xl border border-[var(--color-base-300)] bg-[var(--color-base-100)]">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-[var(--color-base-300)] bg-[var(--color-base-200)] text-xs">
                  <tr>{["Time", "Source", "Event", "Outcome", "Details", "Actor / stream"].map((label) => (
                    <th key={label} scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">{label}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className="border-b border-[var(--color-base-300)] last:border-b-0">
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums" title={`Received ${dateTime.format(new Date(row.received_at))}`}>
                        {dateTime.format(new Date(row.occurred_at))}
                      </td>
                      <td className="px-4 py-3">{(row.kind === "compiler" ? compilerSources : sources)[row.source]}</td>
                      <td className="px-4 py-3"><p className="font-medium capitalize">{describe(row.operation)}</p><p className="text-xs opacity-60">{kinds[row.kind]}</p></td>
                      <td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-medium ${row.outcome === "failure"
                        ? "bg-[var(--color-error)]/15 text-[var(--color-error)]"
                        : "bg-[var(--color-base-200)]"}`}>{outcomes[row.outcome]}</span></td>
                      <td className="px-4 py-3 tabular-nums" title={row.detail_code ?? undefined}>{[
                        row.detail_code && describeDetail(row.detail_code), row.status && `HTTP ${row.status}`,
                        row.duration_ms !== null && `${row.duration_ms} ms`,
                      ].filter(Boolean).join(" · ") || "—"}</td>
                      <td className="px-4 py-3 text-xs"><p title={row.actor_id ?? undefined}>{row.actor_id ? `${row.actor_id.slice(0, 8)}…` : "Anonymous"}</p>
                        <button type="button" title={row.stream_id} aria-label={`Filter by stream ${row.stream_id}`}
                          onClick={() => { setSearch(row.stream_id); setCursors([null]); }} className="font-mono text-[var(--color-primary)] underline underline-offset-2">
                          {row.stream_id.slice(0, 8)}…
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length === 0 && <p className="py-8 text-center text-sm opacity-60">No events match these filters.</p>}
            </div>
          )}

          {(cursors.length > 1 || (current?.rows.length ?? 0) > 50) && (
            <nav aria-label="Technical log pages" className="mt-3 flex items-center justify-end gap-3">
              <button type="button" className={buttonClass} disabled={cursors.length === 1}
                onClick={() => setCursors((pages) => pages.slice(0, -1))}><ChevronLeft size={16} aria-hidden="true" /> Previous</button>
              <span aria-live="polite" className="text-xs tabular-nums">Page {cursors.length}</span>
              <button type="button" className={buttonClass} disabled={(current?.rows.length ?? 0) <= 50} onClick={nextPage}>
                Next <ChevronRight size={16} aria-hidden="true" />
              </button>
            </nav>
          )}
        </main>
      </div>
    </div>
  );
}
