import { useEffect, useId, useRef, useState } from "react";
import { CLASS_LOG_PAGE_SIZE, getClassLogs, type ClassLogEntry, type ClassLogExam, type ClassLogFilters } from "../../services/classLogService";
import { TeacherSelect } from "../shared/teacherSelect";
import { Pagination } from "../shared/pagination";
import { getClassLogChanges } from "./classLogFormat";

const emptyFilters: ClassLogFilters = { search: "", event: "", outcome: "", from: "", to: "", classExamId: "" };
const eventLabels: Record<string, string> = {
  exam_settings: "Exam settings", session_code: "Session code", exam_entry: "Exam entry",
  attempt_status: "Attempt status", enrollment: "Enrollment", class_insert: "Class created", class_update: "Class changed",
};
export function ClassLogsModal({ classId, className, onClose }: { classId: string; className: string; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const detailsRef = useRef<HTMLElement>(null);
  const detailsLauncher = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = dialogRef.current!;
    const launcher = document.activeElement;
    dialog.showModal();
    searchRef.current?.focus();
    return () => {
      dialog.close();
      if (launcher instanceof HTMLElement && launcher.isConnected) launcher.focus();
    };
  }, []);
  const [draft, setDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(0);
  const [reload, setReload] = useState(0);
  const [rows, setRows] = useState<ClassLogEntry[]>([]);
  const [exams, setExams] = useState<ClassLogExam[]>([]);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ClassLogEntry | null>(null);
  useEffect(() => {
    if (selected) {
      detailsRef.current?.scrollIntoView({ block: "nearest" });
      detailsRef.current?.focus({ preventScroll: true });
    }
  }, [selected]);
  useEffect(() => {
    let active = true;
    let redirected = false;
    const controller = new AbortController();
    getClassLogs(classId, filters, page * CLASS_LOG_PAGE_SIZE, controller.signal).then(result => {
      if (active) {
        const lastPage = Math.max(0, Math.ceil(result.total / CLASS_LOG_PAGE_SIZE) - 1);
        if (page > lastPage) { redirected = true; setPage(lastPage); return; }
        setRows(result.rows); setTotal(result.total); setExams(result.exams);
      }
    }).catch(err => { if (active) setError(err instanceof Error ? err.message : "Could not load class logs."); })
      .finally(() => { if (active && !redirected) setBusy(false); });
    return () => { active = false; controller.abort(); };
  }, [classId, filters, page, reload]);
  function beginLoad() { setBusy(true); setError(null); setSelected(null); }
  function refresh() { beginLoad(); setReload(value => value + 1); }
  function changePage(value: number) { beginLoad(); setPage(value); }
  function applyFilters(event: React.FormEvent) {
    event.preventDefault();
    if (draft.from && draft.to && new Date(draft.from) > new Date(draft.to)) {
      setError("End date must follow start date.");
      return;
    }
    beginLoad(); setPage(0); setFilters({ ...draft });
  }
  function clearFilters() { beginLoad(); setDraft(emptyFilters); setFilters({ ...emptyFilters }); setPage(0); }
  function closeDetails() { setSelected(null); detailsLauncher.current?.focus(); }
  const changes = selected ? getClassLogChanges(selected.old_values, selected.new_values) : [];
  return <dialog ref={dialogRef} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
    }}
    className="m-auto w-[calc(100%-2rem)] max-w-5xl max-h-[90dvh] overflow-y-auto rounded-xl border p-6 bg-[var(--color-base-100)] text-[var(--color-base-content)] backdrop:bg-black/50">
      <div className="flex justify-between gap-4 mb-4"><div><h2 id={titleId} className="text-xl font-bold">Class logs — {className}</h2><p className="text-xs opacity-70">Search recorded events by person, exam or changed value. Earlier activity and unsynced offline activity may be absent.</p></div><button type="button" onClick={onClose} aria-label="Close class logs">Close</button></div>
      <form onSubmit={applyFilters} className="flex flex-wrap gap-3 items-end mb-4">
        <label className="text-sm">Search<input ref={searchRef} aria-label="Search class logs" maxLength={200} value={draft.search} onChange={e => setDraft({ ...draft, search: e.target.value })} className="block border rounded p-2" /></label>
        <div className="w-52 text-sm"><label htmlFor="class-log-exam">Exam</label><TeacherSelect id="class-log-exam" label="Exam" value={draft.classExamId} onChange={(classExamId) => setDraft({ ...draft, classExamId })} options={[{ value: "", label: "All exams" }, ...exams.map(exam => ({ value: exam.id, label: exam.title }))]} /></div>
        <div className="w-40 text-sm"><label htmlFor="class-log-event">Event</label><TeacherSelect id="class-log-event" label="Event type" value={draft.event} onChange={(event) => setDraft({ ...draft, event })} options={[{ value: "", label: "All events" }, ...Object.entries(eventLabels).map(([value, label]) => ({ value, label }))]} /></div>
        <div className="w-40 text-sm"><label htmlFor="class-log-outcome">Outcome</label><TeacherSelect id="class-log-outcome" label="Event outcome" value={draft.outcome} onChange={(outcome) => setDraft({ ...draft, outcome })} options={[{ value: "", label: "All outcomes" }, { value: "success", label: "Success" }, { value: "denied", label: "Denied" }]} /></div>
        <label className="text-sm">From<input aria-label="Logs from" type="datetime-local" value={draft.from} onChange={e => setDraft({ ...draft, from: e.target.value })} className="block border rounded p-2" /></label>
        <label className="text-sm">To<input aria-label="Logs to" type="datetime-local" value={draft.to} onChange={e => setDraft({ ...draft, to: e.target.value })} className="block border rounded p-2" /></label>
        <button disabled={busy} type="submit" className="border rounded p-2">Search logs</button><button type="button" disabled={busy} onClick={refresh} className="border rounded p-2">Refresh</button><button type="button" disabled={busy} onClick={clearFilters} className="underline p-2">Clear filters</button>
      </form>
      {busy && <p role="status">Loading class logs...</p>}
      {error && <div role="alert"><p>{error}</p><button type="button" onClick={refresh}>Retry logs</button></div>}
      {!busy && !error && <>
        <p className="text-sm mb-2">{total} matching events</p>
        {rows.length === 0 ? <p>No recorded class events match these filters.</p> : <div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead><tr><th className="p-2">Time</th><th className="p-2">Actor / student</th><th className="p-2">Exam / event</th><th className="p-2">Outcome</th><th className="p-2">Details</th></tr></thead><tbody>{rows.map(row => <tr key={row.id} className="border-t"><td className="p-2 whitespace-nowrap">{new Date(row.occurred_at).toLocaleString()}</td><td className="p-2">{row.actor_name}{row.target_name && <div className="text-xs opacity-70">Student: {row.target_name}</div>}</td><td className="p-2">{row.class_exam_id && <div className="font-semibold">{row.exam_title ?? "Exam no longer available"}</div>}{row.summary}</td><td className="p-2">{row.outcome === "denied" ? "Denied" : "Success"}</td><td className="p-2"><button type="button" onClick={event => { detailsLauncher.current = event.currentTarget; setSelected(row); }} aria-label={`View log ${row.id}`} className="underline">View details</button></td></tr>)}</tbody></table></div>}
        <Pagination label="Class log pages" page={page + 1} pageCount={Math.ceil(total / CLASS_LOG_PAGE_SIZE)} onPageChange={value => changePage(value - 1)} />
      </>}
      {selected && <section ref={detailsRef} tabIndex={-1} aria-label="Event details" className="border rounded p-4 mt-4">
        <h3 className="font-semibold">{selected.summary}</h3>
        <p className="text-sm">{selected.actor_name} · {new Date(selected.occurred_at).toLocaleString()}</p>
        {selected.target_name && <p className="text-sm">Student: {selected.target_name}</p>}
        {selected.class_exam_id && <p className="text-sm">Exam: {selected.exam_title ?? "Exam no longer available"}</p>}
        {selected.event_type === "session_code" ? <p className="text-sm mt-3">Verification code {selected.summary.toLowerCase().includes("cleared") ? "cleared" : selected.summary.toLowerCase().includes("created") ? "created" : "changed"}; values hidden.</p>
          : changes.length ? <div className="overflow-x-auto mt-3"><table className="w-full text-sm text-left"><caption className="sr-only">Recorded changes</caption><thead><tr><th className="p-2">Field</th><th className="p-2">Before</th><th className="p-2">After</th></tr></thead><tbody>{changes.map(change => <tr key={change.key} className="border-t"><th scope="row" className="p-2 font-medium">{change.label}</th><td className="p-2 whitespace-pre-wrap break-words">{change.before}</td><td className="p-2 whitespace-pre-wrap break-words">{change.after}</td></tr>)}</tbody></table></div>
          : <p className="text-sm mt-3">No field changes were recorded for this event.</p>}
        <p className="text-xs opacity-70 break-all mt-3">Event ID: {selected.id}</p>
        <button type="button" onClick={closeDetails} className="underline mt-3">Close details</button>
      </section>}
  </dialog>;
}
