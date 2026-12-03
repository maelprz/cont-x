import { useId, useState } from "react";
import { FilterColumns, FilterPopover } from "../../components/shared/filterPopover";
import type { AuditActionType } from "./auditLogsScreen.types";

const groups: readonly { label: string; actions: readonly AuditActionType[] }[] = [
  { label: "Accounts", actions: ["create", "update", "delete", "enable", "disable", "reset_password"] },
  { label: "Classes & Enrollment", actions: ["create_subject", "create_class", "enroll"] },
  { label: "Exam Codes", actions: ["exam_code_check", "verification_code_check"] },
  { label: "Exam Attempts", actions: ["attempt_started", "attempt_finished", "attempt_timed_out", "attempt_removed"] },
];

export function AuditActionFilter({ value, onChange, labels }: {
  value: AuditActionType | "all";
  onChange: (value: AuditActionType | "all") => void;
  labels: Readonly<Record<AuditActionType, string>>;
}) {
  const actionGroupId = useId();
  const [groupIndex, setGroupIndex] = useState(0);
  const group = groups[groupIndex];

  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="text-sm text-[var(--color-base-content)]/70">
        {value === "all" ? "All actions" : labels[value]}
      </span>
      <FilterPopover label="Filter admin log actions" activeCount={value === "all" ? 0 : 1}
        onClear={() => onChange("all")}>
        <FilterColumns
          first={
            <div className="grid gap-1" role="group" aria-label="Action categories">
              {groups.map(({ label }, index) => (
                <button key={label} type="button" aria-pressed={groupIndex === index}
                  aria-controls={actionGroupId} onClick={() => setGroupIndex(index)}
                  className="rounded-md px-2.5 py-2 text-left hover:bg-[var(--color-base-200)] focus-visible:outline-2 aria-pressed:bg-[#e9eee3] aria-pressed:font-semibold">
                  {label}
                </button>
              ))}
            </div>
          }
          second={
            <fieldset id={actionGroupId} className="grid gap-1">
              <legend className="mb-1 px-2.5 text-xs font-semibold text-[var(--color-base-content)]/70">
                {group.label}
              </legend>
              {group.actions.map((action) => (
                <label key={action} className="flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 hover:bg-[var(--color-base-200)]">
                  <input type="radio" name={actionGroupId} checked={value === action}
                    onChange={() => onChange(action)} className="size-4 shrink-0 accent-[#465a3b]" />
                  {labels[action]}
                </label>
              ))}
            </fieldset>
          }
        />
      </FilterPopover>
    </div>
  );
}
