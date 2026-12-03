import { useEffect, useState } from "react";
import { getAuditLogs } from "../services/auditLogService";
import type { AuditActionType, AuditLogPage } from "../screens/auditLogs/auditLogsScreen.types";

export function useAuditLogs(search: string, action: AuditActionType | "all", page: number) {
  const filterKey = JSON.stringify([search, action]);
  const [result, setResult] = useState<{
    filterKey: string;
    page: number;
    data?: AuditLogPage;
    error?: string;
  }>();

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      try {
        const data = await getAuditLogs(search, action, page, controller.signal);
        if (!controller.signal.aborted) setResult({ filterKey, page, data });
      } catch (error) {
        if (!controller.signal.aborted) {
          setResult({
            filterKey,
            page,
            error: error instanceof Error ? error.message : "Failed to load audit logs.",
          });
        }
      }
    }, 200);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [search, action, page, filterKey]);

  const matchingResult = result?.filterKey === filterKey ? result : undefined;
  const isLoading = matchingResult?.page !== page;
  return {
    data: matchingResult?.data,
    displayedPage: matchingResult?.page ?? page,
    error: isLoading ? undefined : matchingResult?.error,
    isLoading,
  };
}
