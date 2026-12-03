// Defines the shape of data the Audit Logs screen needs.

export type AuditActionType =
  | "create"
  | "update"
  | "delete"
  | "disable"
  | "enable"
  | "reset_password"
  | "enroll"
  | "create_subject"
  | "create_class"
  | "exam_code_check"
  | "verification_code_check"
  | "attempt_started"
  | "attempt_finished"
  | "attempt_timed_out"
  | "attempt_removed";

// one row in the audit log table
export interface AuditLogEntry {
  id: string;
  actorName: string;
  actionType: AuditActionType;
  targetName: string;
  targetRole: string;
  details: string; // human-readable description of what changed
  performedAt: string; // ISO timestamp string
}

export interface AuditLogPage {
  rows: AuditLogEntry[];
  total: number;
  totalActions: number;
  accountsCreated: number;
  accountsDeleted: number;
}
