import { supabase } from "./supabaseClient";
import { FunctionsHttpError } from "@supabase/supabase-js";

export interface UserRecord {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  role: "teacher" | "student" | "admin" | "superadmin";
  id_number: string;
  created_at: string;
  has_admin_grant: boolean;
  is_disabled: boolean;
  is_archived: boolean | null;
}

// shape of the data needed to create a new user account
export interface CreateUserPayload {
  first_name: string;
  last_name: string;
  email: string;
  password: string;
  role: "teacher" | "student";
  id_number: string;
}

// shape of the data allowed when updating an existing user
export interface UpdateUserPayload {
  first_name?: string;
  last_name?: string;
  email?: string;
  role?: "teacher" | "student";
  id_number?: string;
}

// pulls the real message out of an edge function error, falling back to a generic one
async function readFunctionError(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    // the function replied with an error status
    try {
      // reading the body can fail, so guard it
      const body = await error.context.json(); // the JSON our function sent back, such as { error: "..." }
      if (body?.error) return String(body.error); // use our own message when there is one
    } catch {
      /* ignore and fall through to the generic message */
    } // body was not JSON, so keep going
  }
  return error instanceof Error ? error.message : "Request failed.";
}

// fetches every user plus their admin grants, newest first
export async function getAllUsers(): Promise<UserRecord[]> {
  const { data, error } = await supabase
    .from("users")
    .select("id, first_name, last_name, email, role, id_number, created_at")
    .neq("role", "superadmin")
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);

  const [{ data: grants, error: grantsError }, { data: disabled, error: disabledError }, archive] = await Promise.all([
    supabase.from("user_roles").select("user_id").eq("role", "admin"),
    supabase.rpc("get_disabled_accounts"),
    supabase.rpc("get_archived_accounts"),
  ]);
  if (grantsError) throw new Error(grantsError.message);
  if (disabledError) throw new Error(disabledError.message);
  if (archive.error && archive.error.code !== "PGRST202") throw new Error(archive.error.message);

  const grantedIds = new Set((grants ?? []).map((g) => g.user_id));
  const disabledIds = new Set<string>(disabled ?? []);
  const archivedIds = new Set<string>(archive.data ?? []);
  return (data ?? []).map((u) => ({
    ...u,
    has_admin_grant: grantedIds.has(u.id),
    is_disabled: disabledIds.has(u.id),
    is_archived: archive.error ? null : archivedIds.has(u.id),
  })) as UserRecord[];
}

// calls the create-user edge function and returns the new account's id
export async function createUser(
  payload: CreateUserPayload,
): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke("create-user", {
    body: payload,
  });
  if (error) throw new Error(await readFunctionError(error));
  if (data?.error) throw new Error(data.error);
  return data?.userId ?? null;
}

// updates allowed fields on an existing user row
export async function updateUser(
  userId: string,
  payload: UpdateUserPayload,
): Promise<void> {
  const { data, error } = await supabase
    .from("users")
    .update(payload)
    .eq("id", userId)
    .select("id");
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) {
    throw new Error(
      "Update was not applied. You may not have permission to edit this account.",
    );
  }
}

export async function setUserDisabled(userId: string, disabled: boolean): Promise<void> {
  const { error } = await supabase.rpc("set_user_disabled", {
    p_user_id: userId,
    p_disabled: disabled,
  });
  if (error) throw new Error(error.message);
}

export async function setUserArchived(userId: string, archived: boolean): Promise<void> {
  const { error } = await supabase.rpc("set_user_archived", {
    p_user_id: userId,
    p_archived: archived,
  });
  if (error) throw new Error(error.message);
}

// grants (true) or revokes (false) the admin role for a teacher
export async function setUserAdmin(
  userId: string,
  grant: boolean,
): Promise<void> {
  const { data, error } = await supabase.functions.invoke("set-user-admin", {
    body: { userId, grant },
  });
  if (error) throw new Error(await readFunctionError(error));
  if (data?.error) throw new Error(data.error);
}

// asks the server to set the account's password back to the default and force a change at next login
export async function resetUserPassword(userId: string): Promise<void> { // used by the Reset password button
  const { data, error } = await supabase.functions.invoke("reset-user-password", { // calls the function you just deployed
    body: { userId }, // only the target; the caller comes from the login token
  }); // end of the call
  if (error) throw new Error(await readFunctionError(error)); // show the server's own message, for example the rank rule
  if (data?.error) throw new Error(data.error); // a 200 reply that still carries an error
} // end of resetUserPassword

export type BulkRole = "teacher" | "student";

export type BulkRoleOutcome =
  | "created"
  | "email_taken"
  | "id_taken"
  | "invalid"
  | "duplicate_in_file"
  | "error";

export interface BulkAccountRow {
  first_name: string;
  last_name: string;
  email: string;
  id_number: string;
}

export interface BulkRowResult {
  index: number; // row index in the CSV file
  outcome: BulkRoleOutcome;
  reason?: string;
}

export interface BulkCreateResult {
  role: BulkRole;
  summary: Record<BulkRoleOutcome, number>; // counts of each outcome
  results: BulkRowResult[]; // one result per row in the CSV file
  stopped_early: boolean; // true if the function stopped processing before reaching the end of the file
  audit_logged: boolean; // true if the function logged the results to the audit log
}

export async function createUsersBulk(
  role: BulkRole,
  accounts: BulkAccountRow[],
): Promise<BulkCreateResult> {
  const { data, error } = await supabase.functions.invoke("create-user-bulk", {
    body: { role, accounts },
  });

  if (error) throw new Error(await readFunctionError(error));
  if (data?.error) throw new Error(data.error);
  // guards against a deploy mix-up where a different function answers with an unexpected shape
  if (!data?.summary || !Array.isArray(data?.results)) {
    throw new Error("Unexpected response from the server.");
  }
  return data as BulkCreateResult;
}
