import { useAuthStore } from "../stores/useAuthStore";
import { useExamSessionStore } from "../stores/useExamSessionStore";
import { useRouterLogic } from "../router/routerLogic";
import { recoverOfflineAttempt, rememberOfflineAttempt } from "../services/offlineExamService";
import {
  login as loginService,
  logout as logoutService,
  completePasswordChange as completePasswordChangeService, // the server call for the first-login password change
  type AuthUser,
} from "../services/authService";

interface UseAuthReturn {
  user: AuthUser | null;
  isLoading: boolean;
  login: (idNumber: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (newPassword: string) => Promise<void>; // used by the first-login modal
}

// no useEffect here — session check lives in AppRouter only
export function useAuth(): UseAuthReturn {
  const { user, setUser, isLoading } = useAuthStore(); 

  async function login(idNumber: string, password: string) {
    const loggedInUser = await loginService(idNumber, password);
    if (!loggedInUser.mustChangePassword) {
      const exam = await recoverOfflineAttempt(loggedInUser);
      if (exam) {
        rememberOfflineAttempt(loggedInUser, exam.sessionId);
        useExamSessionStore.getState().restoreOfflineExam(exam);
        useRouterLogic.getState().navigateTo("examQuestion");
      }
    }
    setUser(loggedInUser);
  }

  async function logout() {
    await logoutService();
    setUser(null);
  }

  async function changePassword(newPassword: string) { // runs when the modal is submitted
    if (!user) throw new Error('Sign in again before changing your password.');
    await completePasswordChangeService(newPassword, user);
    setUser({ ...user, mustChangePassword: false });
  } // end of changePassword

  return { user, isLoading, login, logout, changePassword };
}
