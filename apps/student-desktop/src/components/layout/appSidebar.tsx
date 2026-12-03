import { useState } from "react"; // remembers values across re-renders
import {
  LayoutDashboard,
  Archive as ArchiveIcon,
  LogOut,
  ChevronLeft,
  ChevronRight,
} from "lucide-react"; // pre-made icon components
import contxWhiteWordmark from "../../assets/contx-white-wordmark.png";
import type { AppSidebarProps } from "./appSidebar.types";
import { useRouterLogic } from "../../router/routerLogic"; // this component's expected props
import { useAuthStore } from "../../stores/useAuthStore"; // for logging out
import { logout } from "../../services/authService"; // for logging out

export function AppSidebar({ activeItem }: AppSidebarProps) {
  // Tracks whether the sidebar shows full labels or just icons. Local only.
  const [isCollapsed, setIsCollapsed] = useState(false);
  const navigateTo = useRouterLogic((state) => state.navigateTo);
  const setUser = useAuthStore((state) => state.setUser); // for logging out

  // Runs when the student clicks the collapse/expand arrow button.
  function handleToggleCollapse() {
    setIsCollapsed((current) => !current); // flips true/false, whatever it currently is
  }

  // TODO: wire this up once a real Login screen exists — Login is explicitly out of
  // scope right now, so this intentionally does nothing yet.
  async function handleLogout() {
    try {
      await logout(); // calls the authService logout function
    } catch {
    } finally {
      setUser(null); // clears the user from the store, which will redirect to login
      navigateTo("login");
      window.ipcRenderer.exitApp(); // redirect to login screen after logout
    }
  }

  const labelVisibility = isCollapsed
    ? "invisible opacity-0"
    : "opacity-100 transition-opacity delay-150 duration-100 motion-reduce:transition-none";
  const navClass = "flex w-full shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg border-none text-left text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white";
  return (
    <aside className={`flex shrink-0 flex-col overflow-x-clip bg-[#101828] text-[#f8f8f8] transition-[width] duration-200 motion-reduce:transition-none ${isCollapsed ? "w-12" : "w-12 lg:w-64"}`}>
      <div className="relative hidden h-[76px] shrink-0 items-center justify-end px-3 lg:flex">
        <img
          src={contxWhiteWordmark}
          alt="Cont/x"
          width={89}
          className={`absolute left-[17px] h-auto ${labelVisibility}`}
        />
        <button
          type="button"
          onClick={handleToggleCollapse}
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!isCollapsed}
          className="relative flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md border-none bg-transparent p-0 text-white/70 hover:bg-white/10 hover:text-white"
        >
          {isCollapsed ? (
            <ChevronRight size={16} className="shrink-0" aria-hidden="true" />
          ) : (
            <ChevronLeft size={16} className="shrink-0" aria-hidden="true" />
          )}
        </button>
      </div>
      <nav aria-label="Student navigation" className="flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto px-1 py-4">
        <p className={`mb-1 hidden shrink-0 whitespace-nowrap px-4 text-[10px] uppercase tracking-wider text-white/60 lg:block ${labelVisibility}`}>Main Menu</p>
        {([{ id: "dashboard", label: "Dashboard", icon: LayoutDashboard }, { id: "archive", label: "Archive", icon: ArchiveIcon }] as const).map(({id, label, icon: Icon}) => (
          <button key={id} type="button" title={label} aria-label={label} aria-current={activeItem === id ? "page" : undefined}
            onClick={() => navigateTo(id)} className={`${navClass} px-3 py-2.5 ${activeItem === id ? "bg-[#30476a] font-semibold text-white" : "bg-transparent text-white/70 hover:bg-white/10 hover:text-white"}`}>
            <Icon size={16} className="shrink-0" aria-hidden="true" />
            <span className={`hidden lg:block ${labelVisibility}`}>{label}</span>
          </button>
        ))}
      </nav>
      <div className="border-t border-white/10">
        <button type="button" onClick={handleLogout} aria-label="Log out" title="Log out" className={`${navClass} rounded-none bg-transparent px-4 py-4 text-white/70 hover:bg-white/10 hover:text-white`}>
          <LogOut size={16} className="shrink-0" aria-hidden="true" />
          <span className={`hidden lg:block ${labelVisibility}`}>Log Out</span>
        </button>
      </div>
    </aside>
  );
}
