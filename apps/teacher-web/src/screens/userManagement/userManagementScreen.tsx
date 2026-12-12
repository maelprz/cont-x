import { TeacherSelect } from "../../components/shared/teacherSelect";
import { Pagination } from "../../components/shared/pagination";
import { useState, useEffect } from "react";
import { UserPlus, Loader2 } from "lucide-react";
import { AdminHeader } from "../../components/layoutAdmin/adminHeader";
import { AdminAreaSidebar } from "../../components/layoutAdmin/adminAreaSidebar";
import { useUserManagement } from "../../hooks/useUserManagement";
import { usePagination } from "../../hooks/usePagination";
import { getCurrentUser, type AuthUser } from "../../services/authService"; // new: tells us who is logged in
import type {
  CreateUserPayload,
  UserRecord,
} from "../../services/userManagementService";
import { BulkAccountsPanel } from "../../components/userManagement/bulkAccountsPanel";
import { EditAccountDialog } from "../../components/userManagement/editAccountDialog";

// new: the default password the server gives new accounts, read from the environment so it is never written in the code
const DEFAULT_PASSWORD: string = import.meta.env.VITE_DEFAULT_ACCOUNT_PASSWORD ?? ""; // an empty string means the setting is missing, so the field stays blank
const USERS_PER_PAGE = 20;

// badge color per role
const roleBadgeStyle: Record<UserRecord["role"], string> = {
  teacher: "bg-[var(--color-accent)] text-[var(--color-accent-content)]",
  student: "bg-[var(--color-secondary)] text-[var(--color-secondary-content)]",
  admin: "bg-[var(--color-primary)] text-[var(--color-primary-content)]",
  superadmin:
    "bg-white text-[var(--color-primary)] border border-[var(--color-primary)]",
};

const roleOptions = [
  { value: "all", label: "All roles" },
  { value: "student", label: "Students" },
  { value: "teacher", label: "Teachers" },
  { value: "admin", label: "Admin" },
] as const;
type RoleFilter = (typeof roleOptions)[number]["value"];

// formats a raw ISO timestamp into a readable date string e.g. "2023-10-12"
function formatDate(isoString: string): string {
  return isoString.slice(0, 10);
}

export function UserManagementScreen() {
  const {
    users,
    isLoading,
    error,
    createNewUser,
    createNewUsersBulk, // new: creates many accounts from a CSV
    editUser,
    changeAccountAccess,
    changeAccountArchive,
    changeAdminRole,
    resetPassword, // new: resets one account's password
  } = // changed: changeAdminRole is new
    useUserManagement();

  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");

  // controls whether the Add Account form panel is visible
  const [showAddForm, setShowAddForm] = useState(false);

  // new: which tab of the Add Account panel is showing
  const [addMode, setAddMode] = useState<"single" | "csv">("single");

  // holds the form field values when adding a new user
  const [newUser, setNewUser] = useState<CreateUserPayload>({
    first_name: "",
    last_name: "",
    email: "",
    password: DEFAULT_PASSWORD, // new: the field starts filled with the default
    role: "student",
    id_number: "",
  });

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);
  const [viewer, setViewer] = useState<AuthUser | null>(null); // new: the logged-in person looking at this screen

  useEffect(() => {
    // new: runs once when the screen opens
    getCurrentUser().then(setViewer); // new: loads who is logged in so we can decide what to offer
  }, []); // new: empty list means run only once

  const viewerIsTop = viewer?.role === "admin" || viewer?.role === "superadmin"; // new: true for the top-level account (000 until the rename)

  // Checks whether the viewer can edit the account.
  function canManage(user: UserRecord): boolean {
    if (!viewer) return false; // not loaded yet, so offer nothing
    if (viewerIsTop) return true; // the top-level account can manage every row
    const targetIsAdmin =
      user.role === "admin" ||
      user.role === "superadmin" ||
      user.has_admin_grant; // is the row an admin of any kind
    return !targetIsAdmin; // delegated admins can only manage accounts that are not admins
  }

  // new: can the viewer flip the Admin checkbox on this row
  function canChangeAdmin(user: UserRecord): boolean {
    if (!viewer || user.role !== "teacher" || user.id === viewer.id)
      return false; // only teachers, and never your own row
    return user.has_admin_grant ? viewerIsTop : true; // revoking needs the top-level account, granting is open to any admin
  }

  const directoryUsers = users.filter((user) => Boolean(user.is_archived) === showDeleted);
  const editedUser = users.find((user) => user.id === editingUserId);
  const query = searchQuery.trim().toLowerCase();
  const filteredUsers = directoryUsers.filter((user) => {
    const role = user.role === "teacher" && user.has_admin_grant ? "admin" : user.role;
    return (roleFilter === "all" || roleFilter === role) &&
      `${user.first_name} ${user.last_name} ${user.email} ${user.id_number}`.toLowerCase().includes(query);
  });
  const userPage = usePagination(filteredUsers, USERS_PER_PAGE, JSON.stringify([query, roleFilter, showDeleted]));
  const firstVisible = (userPage.page - 1) * USERS_PER_PAGE + 1;

  // counts for the stat cards, derived from live data
  const totalTeachers = users.filter((u) => u.role === "teacher" && !u.is_archived).length;
  const totalStudents = users.filter((u) => u.role === "student" && !u.is_archived).length;

  // submits the add-user form
  async function handleAddUser() {
    try {
      await createNewUser(newUser);
      setShowAddForm(false);
      setNewUser({
        first_name: "",
        last_name: "",
        email: "",
        password: DEFAULT_PASSWORD, // new: the field starts filled with the default
        role: "student",
        id_number: "",
      });
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to create user.");
    }
  }

  // new: closes the Add Account panel and resets it to the single form
  function closeAddForm() {
    setShowAddForm(false);
    setAddMode("single"); // so the panel reopens on the single form next time
  }

  async function saveAccount(user: UserRecord, firstName: string, lastName: string, admin: boolean) {
    if (firstName !== user.first_name || lastName !== user.last_name) {
      await editUser(user.id, { first_name: firstName, last_name: lastName });
    }
    if (admin !== user.has_admin_grant) await changeAdminRole(user.id, admin);
  }

  function accountActions(user: UserRecord) {
    if (user.id === viewer?.id || user.role === "admin" || user.role === "superadmin") return [];
    if (user.is_archived) return [{
      value: "restore", label: "Restore account",
      message: "Restore this account to the directory. It will remain disabled until you enable it.",
      run: () => changeAccountArchive(user.id, false),
    }];

    return [
      {
        value: "reset", label: "Reset password",
        message: "Reset this account to the default password. The account holder will need to choose a new password at their next sign-in.",
        run: () => resetPassword(user.id),
      },
      {
        value: "access", label: user.is_disabled ? "Enable Account" : "Disable Account",
        message: user.is_disabled ? "Allow this account to sign in again."
          : "Block this account from signing in and end online sessions. The account will stay in the directory.",
        run: () => changeAccountAccess(user.id, !user.is_disabled),
        tone: user.is_disabled ? undefined : "neutral" as const,
      },
      ...(user.is_archived === false ? [{
        value: "delete", label: "Delete Account",
        message: "Move this account to Deleted accounts and block sign-in. Its records will be kept, and you can restore it later.",
        run: () => changeAccountArchive(user.id, true),
        tone: "danger" as const,
      }] : []),
    ];
  }

  return (
    <div className="flex h-screen bg-[var(--color-base-200)] text-[var(--color-base-content)]">
      <AdminAreaSidebar activeItem="userManagement" />

      <div className="flex-1 flex flex-col overflow-hidden">
        <AdminHeader
          searchValue={searchQuery}
          onSearchChange={setSearchQuery}
        />

        <main className="flex-1 overflow-y-auto px-8 py-6">
          <p className="text-xs opacity-60 mb-2">
            Core System &gt; Account Management
          </p>

          <div className="flex items-start justify-between gap-4 mb-6">
            <div>
              <h1 className="text-2xl font-bold mb-1">User Directory</h1>
              <p className="text-sm opacity-70 max-w-xl">
                System-wide registry for administrative and academic
                credentials. Secure lifecycle management of student, teacher,
                and staff identities within the Cont/x network.
              </p>
            </div>
            <button
              onClick={() => setShowAddForm(true)}
              className="flex items-center gap-2 bg-[var(--color-primary)] text-[var(--color-primary-content)] rounded-lg px-4 py-2.5 text-sm font-medium hover:opacity-90 shrink-0"
            >
              <UserPlus size={16} />
              Add Account
            </button>
          </div>

          {/* add account form panel */}
          {showAddForm && (
            <div className="bg-[var(--color-base-100)] border border-[var(--color-base-300)] rounded-2xl p-6 mb-6">
              <h2 className="text-base font-semibold mb-4">New Account</h2>

              {/* new: switch between creating one account and uploading a CSV */}
              <div className="flex gap-2 mb-4">
                <button
                  type="button"
                  onClick={() => setAddMode("single")}
                  className={`rounded-lg px-3 py-1.5 text-sm border border-[var(--color-base-300)] ${
                    addMode === "single"
                      ? "bg-[var(--color-base-200)] font-medium"
                      : ""
                  }`}
                >
                  Single
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode("csv")}
                  className={`rounded-lg px-3 py-1.5 text-sm border border-[var(--color-base-300)] ${
                    addMode === "csv"
                      ? "bg-[var(--color-base-200)] font-medium"
                      : ""
                  }`}
                >
                  CSV upload
                </button>
              </div>

              {addMode === "csv" ? (
                <BulkAccountsPanel
                  onSubmit={createNewUsersBulk}
                  onClose={closeAddForm}
                />
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <label className="text-xs opacity-60 uppercase tracking-wide">
                        First Name
                      </label>
                      <input
                        type="text"
                        value={newUser.first_name}
                        onChange={(e) =>
                          setNewUser({ ...newUser, first_name: e.target.value })
                        }
                        className="border border-[var(--color-base-300)] rounded-lg px-3 py-2 text-sm outline-none bg-[var(--color-base-200)]"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-xs opacity-60 uppercase tracking-wide">
                        Last Name
                      </label>
                      <input
                        type="text"
                        value={newUser.last_name}
                        onChange={(e) =>
                          setNewUser({ ...newUser, last_name: e.target.value })
                        }
                        className="border border-[var(--color-base-300)] rounded-lg px-3 py-2 text-sm outline-none bg-[var(--color-base-200)]"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-xs opacity-60 uppercase tracking-wide">
                        ID Number
                      </label>
                      <input
                        type="text"
                        value={newUser.id_number}
                        onChange={(e) =>
                          setNewUser({ ...newUser, id_number: e.target.value })
                        }
                        className="border border-[var(--color-base-300)] rounded-lg px-3 py-2 text-sm outline-none bg-[var(--color-base-200)]"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-xs opacity-60 uppercase tracking-wide">
                        Email
                      </label>
                      <input
                        type="email"
                        value={newUser.email}
                        onChange={(e) =>
                          setNewUser({ ...newUser, email: e.target.value })
                        }
                        className="border border-[var(--color-base-300)] rounded-lg px-3 py-2 text-sm outline-none bg-[var(--color-base-200)]"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-xs opacity-60 uppercase tracking-wide">
                        Password
                      </label>
                      <input
                        type="password"
                        value={newUser.password}
                        onChange={(e) =>
                          setNewUser({ ...newUser, password: e.target.value })
                        }
                        className="border border-[var(--color-base-300)] rounded-lg px-3 py-2 text-sm outline-none bg-[var(--color-base-200)]"
                      />
                      {DEFAULT_PASSWORD && ( // only shown when the default is configured
                        <p className="text-[11px] opacity-60">
                          Default password (temp123). The user must change it at their first login.
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="new-user-role" className="text-xs opacity-60 uppercase tracking-wide">
                        Role
                      </label>
                      <TeacherSelect
                        id="new-user-role"
                        label="Role"
                        value={newUser.role}
                        onChange={(role) =>
                          setNewUser({
                            ...newUser,
                            role,
                          })
                        }
                        options={[{ value: "student", label: "Student" }, { value: "teacher", label: "Teacher" }]}
                      />
                    </div>
                  </div>
                  <div className="flex gap-3 mt-5">
                    <button
                      onClick={handleAddUser}
                      className="bg-[var(--color-primary)] text-[var(--color-primary-content)] rounded-lg px-4 py-2 text-sm font-medium hover:opacity-90"
                    >
                      Create Account
                    </button>
                    <button
                      onClick={closeAddForm}
                      className="border border-[var(--color-base-300)] rounded-lg px-4 py-2 text-sm hover:bg-[var(--color-base-200)]"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* stat cards derived from live data */}
          <div className="grid grid-cols-2 gap-4 mb-6 max-w-xl">
            <div className="bg-[var(--color-base-100)] border border-[var(--color-base-300)] rounded-2xl p-4">
              <p className="text-xs uppercase tracking-wide opacity-60 mb-1">
                Total Teachers
              </p>
              <p className="text-2xl font-bold">{totalTeachers}</p>
            </div>
            <div className="bg-[var(--color-base-100)] border border-[var(--color-base-300)] rounded-2xl p-4">
              <p className="text-xs uppercase tracking-wide opacity-60 mb-1">
                Total Students
              </p>
              <p className="text-2xl font-bold">{totalStudents}</p>
            </div>
          </div>

          {/* loading state */}
          {isLoading && (
            <div className="flex items-center gap-2 text-sm opacity-60 py-8">
              <Loader2 size={16} className="animate-spin" />
              Loading accounts...
            </div>
          )}

          {/* error state */}
          {error && (
            <div className="bg-[var(--color-error)]/10 text-[var(--color-error)] rounded-xl px-5 py-4 text-sm mb-4">
              {error}
            </div>
          )}

          <div className="mb-3 flex flex-wrap items-center gap-3">
            <TeacherSelect label="Filter by role" className="w-44" value={roleFilter} options={roleOptions} onChange={setRoleFilter} />
            {(showDeleted || users.some((user) => user.is_archived)) && (
              <label className="flex w-fit items-center gap-2 text-sm">
                <input type="checkbox" checked={showDeleted} onChange={(event) => setShowDeleted(event.target.checked)} />
                Show deleted accounts
              </label>
            )}
          </div>

          {/* user table */}
          {!isLoading && !error && (
            <div className="bg-[var(--color-base-100)] border border-[var(--color-base-300)] rounded-2xl overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="text-xs uppercase tracking-wide opacity-60 bg-[var(--color-base-200)]">
                    <th className="text-left py-3 px-5 font-medium">
                      First Name
                    </th>
                    <th className="text-left py-3 px-5 font-medium">
                      Last Name
                    </th>
                    <th className="text-left py-3 px-5 font-medium">ID</th>
                    <th className="text-left py-3 px-5 font-medium">Email</th>
                    <th className="text-left py-3 px-5 font-medium">Role</th>
                    <th className="text-left py-3 px-5 font-medium">Created</th>
                    <th className="text-left py-3 px-5 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {userPage.items.map((user, index) => (
                    <tr
                      key={user.id}
                      className={`hover:bg-[var(--color-base-200)] ${
                        index < userPage.items.length - 1
                          ? "border-b border-[var(--color-base-300)]"
                          : ""
                      }`}
                    >
                      <td className="px-5 py-3.5 text-sm font-medium">{user.first_name}</td>
                      <td className="px-5 py-3.5 text-sm font-medium">{user.last_name}</td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-sm opacity-70">{user.id_number}</td>
                      <td className="px-5 py-3.5 text-sm">{user.email}</td>
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`rounded-full px-2.5 py-1 text-[10px] font-medium uppercase tracking-wide ${roleBadgeStyle[user.role]}`}>
                            {user.role}
                          </span>
                          {user.has_admin_grant && <span className="rounded-full bg-[var(--color-primary)] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wide text-[var(--color-primary-content)]">Admin</span>}
                          {(user.is_disabled || user.is_archived) && (
                            <span className="rounded-full bg-[var(--color-error)]/10 px-2.5 py-1 text-[10px] font-medium text-[var(--color-error)]">
                              {user.is_archived ? "Deleted" : "Disabled"}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-sm opacity-70">{formatDate(user.created_at)}</td>
                      <td className="px-5 py-3.5">
                        {canManage(user) && (
                          <button type="button" onClick={() => setEditingUserId(user.id)}
                            aria-label={`Edit account for ${user.first_name} ${user.last_name}`}
                            className="rounded-lg border border-[var(--color-base-300)] px-3 py-1.5 text-sm font-medium hover:bg-[var(--color-base-200)] focus-visible:outline-2">
                            Edit
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {filteredUsers.length === 0 && (
                <p className="text-center text-sm opacity-60 py-8">
                  No accounts match these filters.
                </p>
              )}
              <Pagination label="User directory pages" {...userPage} />
            </div>
          )}

          {!isLoading && !error && (
            <p className="text-xs opacity-50 mt-3">
              {userPage.items.length > 0
                ? `Showing ${firstVisible}–${firstVisible + userPage.items.length - 1} of ${filteredUsers.length} accounts`
                : "Showing 0 accounts"}
              {filteredUsers.length !== directoryUsers.length && ` · ${directoryUsers.length} in directory`}
            </p>
          )}
        </main>
      </div>
      {editedUser && (
        <EditAccountDialog key={editedUser.id} user={editedUser} canChangeAdmin={canChangeAdmin(editedUser)}
          actions={accountActions(editedUser)} onClose={() => setEditingUserId(null)}
          onSave={(firstName, lastName, admin) => saveAccount(editedUser, firstName, lastName, admin)} />
      )}
    </div>
  );
}
