import { useState } from "react";
import { ExamDialog, examButton, examDanger, examField, examPrimary, examSecondary } from "../examLibrary/examDialog";
import { TeacherSelect } from "../shared/teacherSelect";
import type { UserRecord } from "../../services/userManagementService";

type Action = { value: string; label: string; message: string; run: () => Promise<void>; tone?: "danger" | "neutral" };

const actionStyles = {
  danger: { label: "text-red-700", button: examDanger },
  neutral: { label: "text-stone-600", button: `${examButton} border-transparent bg-stone-600 text-white hover:bg-stone-700` },
};

export function EditAccountDialog({ user, canChangeAdmin, actions, onSave, onClose }: {
  user: UserRecord;
  canChangeAdmin: boolean;
  actions: Action[];
  onSave: (firstName: string, lastName: string, hasAdminGrant: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const [firstName, setFirstName] = useState(user.first_name);
  const [lastName, setLastName] = useState(user.last_name);
  const [admin, setAdmin] = useState(user.has_admin_grant);
  const [pending, setPending] = useState<Action>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const changed = firstName.trim() !== user.first_name || lastName.trim() !== user.last_name || admin !== user.has_admin_grant;

  async function run(operation: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try { await operation(); onClose(); }
    catch (err) {
      setError(err instanceof Error ? err.message : "The account change could not be saved.");
      setBusy(false);
    }
  }

  return (
    <ExamDialog title={pending?.label ?? "Edit account"} subtitle={`${user.first_name} ${user.last_name}`} busy={busy} onClose={onClose}
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && !pending && changed && firstName.trim() && lastName.trim()) {
          void run(() => onSave(firstName.trim(), lastName.trim(), admin));
        }
      }}
      footer={pending ? <>
        <button type="button" className={examSecondary} disabled={busy} onClick={() => { setPending(undefined); setError(undefined); }}>Cancel</button>
        <button type="button" className={pending.tone ? actionStyles[pending.tone].button : examPrimary} disabled={busy} onClick={() => void run(pending.run)}>
          {busy ? "Working…" : pending.label}
        </button>
      </> : <>
        {actions.length > 0 && <TeacherSelect<string | null> label="Account actions" placeholder="Actions" value={null} disabled={busy}
          className="w-32 sm:mr-auto" options={actions.map(({ value, label, tone }) => ({
            value, label, labelClassName: tone && actionStyles[tone].label,
          }))} onChange={(value) => {
            setError(undefined);
            setPending(actions.find((action) => action.value === value));
          }} />}
        <button type="button" className={examSecondary} disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className={examPrimary} disabled={busy || !changed || !firstName.trim() || !lastName.trim()}>{busy ? "Saving…" : "Save"}</button>
      </>}>
      {pending ? <p className="text-sm leading-relaxed">{pending.message}{changed && " Unsaved edits will be discarded."}</p> : <>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-medium">First name
            <input className={examField} value={firstName} onChange={(event) => setFirstName(event.target.value)} required disabled={busy} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">Last name
            <input className={examField} value={lastName} onChange={(event) => setLastName(event.target.value)} required disabled={busy} />
          </label>
        </div>
        <dl className="mt-4 grid gap-x-3 gap-y-2 border-t border-[var(--color-base-300)] pt-4 text-sm sm:grid-cols-2">
          <div><dt className="text-xs opacity-60">ID number</dt><dd>{user.id_number}</dd></div>
          <div><dt className="text-xs opacity-60">Role</dt><dd className="capitalize">{user.role}</dd></div>
          <div className="sm:col-span-2"><dt className="text-xs opacity-60">Email</dt><dd className="break-all">{user.email}</dd></div>
        </dl>
        {canChangeAdmin && <label className="mt-4 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={admin} disabled={busy} onChange={(event) => setAdmin(event.target.checked)} /> Admin access
        </label>}
      </>}
      {error && <p role="alert" className="mt-3 text-sm text-[var(--color-error)]">{error}</p>}
    </ExamDialog>
  );
}
