import { supabase } from "./supabaseClient";
import type { AuditActionType, AuditLogPage } from "../screens/auditLogs/auditLogsScreen.types";

// shape of the data needed to write one new log row
export interface CreateAuditLogPayload {
  adminId: string;         // id of the admin performing the action
  adminName: string;       // name of the admin performing the action
  actionType: AuditActionType; // what kind of action happened
  targetUserId: string | null; // id of the affected user, null if not applicable
  targetName: string;      // name of the affected user
  targetRole: string;      // role of the affected user
  details: string;         // human readable description
}

// writes one audit log row after an admin action succeeds
export async function logAdminAction(payload: CreateAuditLogPayload): Promise<void> {
  const { error } = await supabase.from("audit_logs").insert({
    admin_id: payload.adminId,
    admin_name: payload.adminName,
    action_type: payload.actionType,
    target_user_id: payload.targetUserId,
    target_name: payload.targetName,
    target_role: payload.targetRole,
    details: payload.details,
  });

  // logging failures should not crash the admin's actual action
  // so we surface it in the console instead of throwing
  if (error) {
    console.error("Failed to write audit log:", error.message);
  }
}

export const AUDIT_LOG_PAGE_SIZE = 50;

export async function getAuditLogs(
  search: string,
  action: AuditActionType | "all",
  page: number,
  signal: AbortSignal,
): Promise<AuditLogPage> {
  const { data, error } = await supabase.rpc("get_admin_action_logs", {
    p_search: search.trim(),
    p_action_type: action === "all" ? null : action,
    p_limit: AUDIT_LOG_PAGE_SIZE,
    p_offset: page * AUDIT_LOG_PAGE_SIZE,
  }).abortSignal(signal);
  if (error) throw new Error(error.message);
  return data as AuditLogPage;
}
