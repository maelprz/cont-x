const fieldLabels: Record<string, string> = {
  name: "Class name", class_offer_code: "Class code", status: "Status",
  starts_at: "Entry opens", ends_at: "Entry closes", display_at: "Visible from",
  ended_at: "Ended at", end_reason: "End reason", archived_at: "Archived at",
  duration_minutes: "Duration", max_attempts: "Allowed attempts", pass_mark: "Pass mark",
  randomize_order: "Shuffle questions", sequential: "Sequential answering",
  allow_review: "Answer review", allow_overtime: "Allow overtime",
  overtime_minutes: "Overtime allowance", overtime_seconds: "Overtime used",
  overtime_deduction: "Overtime deduction", overtime_deduction_applied: "Overtime deduction",
  answer_change_deduction: "Answer change deduction", attempt_number: "Attempt number",
  total_score: "Score", reason: "Reason", joined_at: "Joined at", submitted_at: "Submitted at",
};

const valueLabels: Record<string, string> = {
  invalid_code: "Invalid verification code", no_attempts: "No attempts remaining",
  not_enrolled: "Student is not enrolled in this class", class_archived: "Class is archived",
  exam_ended: "Exam has ended", entry_window_ended: "Entry window has closed",
  not_displayed: "Exam is not yet visible", not_started: "Exam has not started",
  not_scheduled: "Exam has no start time", not_available: "Exam is not available",
  in_progress: "In progress", submitted: "Submitted", timed_out: "Timed out",
  removed: "Removed", scheduled: "Scheduled", active: "Active", ended: "Ended",
  manual: "Ended by teacher", scheduled_end: "Scheduled end",
};

function humanize(value: string): string {
  return value.replace(/_/g, " ").replace(/^./, letter => letter.toUpperCase());
}

function canonical(value: unknown): string | undefined {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return JSON.stringify(Object.keys(value).sort().map(key => [key, canonical((value as Record<string, unknown>)[key])]));
  }
  return JSON.stringify(value);
}

function formatValue(key: string, value: unknown): string {
  if (value === undefined) return "—";
  if (value === null || value === "") return "Not set";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") {
    if (key.endsWith("_minutes")) return `${value} ${value === 1 ? "minute" : "minutes"}`;
    if (key.endsWith("_seconds")) return `${value} ${value === 1 ? "second" : "seconds"}`;
  }
  if (typeof value === "string") {
    if (key.endsWith("_at") && !Number.isNaN(Date.parse(value))) return new Date(value).toLocaleString();
    if (key === "reason" || key === "status" || key === "end_reason") return valueLabels[value] ?? humanize(value);
    return value;
  }
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

export function getClassLogChanges(before: Record<string, unknown>, after: Record<string, unknown>) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter(key => key !== "id" && !key.endsWith("_id") && key !== "created_at"
      && key !== "exam_title" && key !== "overtime_policy"
      && !/verification_code|session_code|password|token|secret/i.test(key)
      && canonical(before[key]) !== canonical(after[key]))
    .map(key => ({ key, label: fieldLabels[key] ?? humanize(key), before: formatValue(key, before[key]), after: formatValue(key, after[key]) }));
}
