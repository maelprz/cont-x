import { useState } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { AdminHeader } from "../../components/layoutAdmin/adminHeader";
import { AdminAreaSidebar } from "../../components/layoutAdmin/adminAreaSidebar";
import { useAuditLogs } from "../../hooks/useAuditLogs";
import { AUDIT_LOG_PAGE_SIZE } from "../../services/auditLogService";
import { AuditActionFilter } from "./auditActionFilter";
import type { AuditActionType } from "./auditLogsScreen.types";

// badge style per action type
const actionBadgeStyle: Record<AuditActionType, string> = {
  create: "bg-[var(--color-success)] text-[var(--color-success-content)]",
  update: "bg-[var(--color-primary)] text-[var(--color-primary-content)]",
  delete: "bg-[var(--color-error)] text-[var(--color-error-content)]",
  disable: "bg-[var(--color-warning)] text-[var(--color-warning-content)]",
  enable: "bg-[var(--color-info)] text-[var(--color-info-content)]",
  reset_password: "bg-[var(--color-base-300)] text-[var(--color-base-content)]",
  enroll: "bg-[var(--color-info)] text-[var(--color-info-content)]",
  create_subject: "bg-[var(--color-success)] text-[var(--color-success-content)]",
  create_class: "bg-[var(--color-success)] text-[var(--color-success-content)]",
  exam_code_check: "bg-[var(--color-info)] text-[var(--color-info-content)]",
  verification_code_check: "bg-[var(--color-info)] text-[var(--color-info-content)]",
  attempt_started: "bg-[var(--color-primary)] text-[var(--color-primary-content)]",
  attempt_finished: "bg-[var(--color-success)] text-[var(--color-success-content)]",
  attempt_timed_out: "bg-[var(--color-warning)] text-[var(--color-warning-content)]",
  attempt_removed: "bg-[var(--color-error)] text-[var(--color-error-content)]",
};

// human readable label per action type
const actionLabel: Record<AuditActionType, string> = {
  create: "Created",
  update: "Updated",
  delete: "Deleted",
  disable: "Disabled",
  enable: "Enabled",
  reset_password: "Reset Password",
  enroll: "Enrolled",
  create_subject: "Subject Created",
  create_class: "Class Created",
  exam_code_check: "Exam Code Checked",
  verification_code_check: "Verification Code Checked",
  attempt_started: "Attempt Started",
  attempt_finished: "Attempt Finished",
  attempt_timed_out: "Attempt Timed Out",
  attempt_removed: "Attempt Removed",
};

const timestampFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const pageButtonClass = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--color-base-300)] bg-[var(--color-base-100)] px-3 text-sm font-medium hover:bg-[var(--color-base-200)] focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-40 aria-disabled:opacity-60";

export function AuditLogsScreen() {
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(0);
  const [actionFilter, setActionFilter] = useState<AuditActionType | "all">(
    "all",
  );
  const { data, displayedPage, isLoading, error } = useAuditLogs(searchQuery, actionFilter, page);
  const logs = data?.rows ?? [];
  const pageCount = Math.ceil((data?.total ?? 0) / AUDIT_LOG_PAGE_SIZE);
  const firstEntry = displayedPage * AUDIT_LOG_PAGE_SIZE + 1;

  function handleSearchChange(value: string) {
    setSearchQuery(value);
    setPage(0);
  }

  function handleActionChange(value: AuditActionType | "all") {
    setActionFilter(value);
    setPage(0);
  }

  return (
    <div className="flex h-screen bg-[var(--color-base-200)] text-[var(--color-base-content)]">
      <AdminAreaSidebar activeItem="auditLogs" />

      <div className="flex-1 flex flex-col overflow-hidden">
        <AdminHeader
          searchValue={searchQuery}
          onSearchChange={handleSearchChange}
        />

        <main className="flex-1 overflow-y-auto px-8 py-6">
          <p className="text-xs opacity-60 mb-2">Core System &gt; Admin Logs</p>

          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold mb-1">Admin Logs</h1>
              <p className="text-sm opacity-70 max-w-xl">
                Review account and class changes, exam code checks, and student attempts.
              </p>
            </div>

            <AuditActionFilter value={actionFilter} onChange={handleActionChange} labels={actionLabel} />
          </div>

          {/* stat cards */}
          <div className="grid grid-cols-3 gap-4 mb-6">
            <div className="bg-[var(--color-base-100)] border border-[var(--color-base-300)] rounded-2xl p-4">
              <p className="text-xs uppercase tracking-wide opacity-60 mb-1">
                Total Actions
              </p>
              <p className="text-2xl font-bold">{data?.totalActions ?? "—"}</p>
            </div>
            <div className="bg-[var(--color-base-100)] border border-[var(--color-base-300)] rounded-2xl p-4">
              <p className="text-xs uppercase tracking-wide opacity-60 mb-1">
                Accounts Created
              </p>
              <p className="text-2xl font-bold">
                {data?.accountsCreated ?? "—"}
              </p>
            </div>
            <div className="bg-[var(--color-base-100)] border border-[var(--color-base-300)] rounded-2xl p-4">
              <p className="text-xs uppercase tracking-wide opacity-60 mb-1">
                Accounts Deleted
              </p>
              <p className="text-2xl font-bold">
                {data?.accountsDeleted ?? "—"}
              </p>
            </div>
          </div>

          {/* loading state */}
          {isLoading && !data && (
            <div role="status" className="flex items-center gap-2 text-sm opacity-60 py-8">
              <Loader2 size={16} className="animate-spin" />
              Loading admin logs...
            </div>
          )}

          {/* error state */}
          {error && (
            <div className="bg-[var(--color-error)]/10 text-[var(--color-error)] rounded-xl px-5 py-4 text-sm mb-4">
              {error}
            </div>
          )}

          {/* log table */}
          {data && !error && (
            <div aria-busy={isLoading} className="overflow-x-auto rounded-2xl border border-[var(--color-base-300)] bg-[var(--color-base-100)] transition-opacity aria-busy:opacity-60">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="text-xs uppercase tracking-wide opacity-60 bg-[var(--color-base-200)]">
                    <th className="text-left py-3 px-5 font-medium">
                      Timestamp
                    </th>
                    <th className="text-left py-3 px-5 font-medium">Actor</th>
                    <th className="text-left py-3 px-5 font-medium">Action</th>
                    <th className="text-left py-3 px-5 font-medium">
                      Target
                    </th>
                    <th className="text-left py-3 px-5 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log, index) => (
                    <tr
                      key={log.id}
                      className={`hover:bg-[var(--color-base-200)] ${
                        index < logs.length - 1
                          ? "border-b border-[var(--color-base-300)]"
                          : ""
                      }`}
                    >
                      {/* timestamp */}
                      <td className="py-3.5 px-5 text-sm font-mono opacity-70 whitespace-nowrap">
                        {timestampFormatter.format(new Date(log.performedAt))}
                      </td>

                      <td className="py-3.5 px-5 text-sm font-medium">
                        {log.actorName}
                      </td>

                      {/* action badge */}
                      <td className="py-3.5 px-5">
                        <span
                          className={`text-[10px] font-medium uppercase tracking-wide px-2.5 py-1 rounded-full ${actionBadgeStyle[log.actionType]}`}
                        >
                          {actionLabel[log.actionType] ?? log.actionType}
                        </span>
                      </td>

                      {/* target user */}
                      <td className="py-3.5 px-5">
                        <p className="text-sm font-medium">{log.targetName}</p>
                        <p className="text-xs opacity-60 capitalize">
                          {log.targetRole}
                        </p>
                      </td>

                      {/* details */}
                      <td className="py-3.5 px-5 text-sm opacity-70 max-w-xs">
                        {log.details}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {logs.length === 0 && (
                <p className="text-center text-sm opacity-60 py-8">
                  No log entries match that search.
                </p>
              )}
            </div>
          )}

          {data && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs tabular-nums opacity-70">
                {logs.length ? `Showing ${firstEntry}–${firstEntry + logs.length - 1} of ${data.total} entries` : `Showing 0 of ${data.total} entries`}
              </p>
              {pageCount > 1 && (
                <nav aria-label="Admin log pages" className="flex items-center gap-2">
                  <button type="button" disabled={displayedPage === 0} aria-disabled={isLoading || undefined}
                    onClick={() => { if (!isLoading) setPage(displayedPage - 1); }} className={pageButtonClass}>
                    <ChevronLeft size={16} aria-hidden="true" /> Previous
                  </button>
                  <span aria-live="polite" className="min-w-24 text-center text-xs font-medium tabular-nums">
                    Page {displayedPage + 1} of {pageCount}
                  </span>
                  <button type="button" disabled={displayedPage + 1 >= pageCount} aria-disabled={isLoading || undefined}
                    onClick={() => { if (!isLoading) setPage(displayedPage + 1); }} className={pageButtonClass}>
                    Next <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </nav>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
