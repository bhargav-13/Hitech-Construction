import { create } from "zustand";
import * as api from "./api";
import type { CurrentUserResponse } from "./api";
import { resetCompanyScope } from "./companyScope";
import { disablePush } from "./push";

// Real session against the Spring Boot backend — separate from the mock `useAppStore`
// (which still drives the not-yet-wired-up features). Login bridges the two so existing
// mock-data screens keep working once real auth features replace them one by one.
interface AuthState {
  user: CurrentUserResponse | null;
  hydrated: boolean;
  error: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  hydrate: () => Promise<void>;
  /**
   * Re-read who I am and what I may do. Access is checked live on the server, so this keeps menus,
   * tabs and buttons in step when someone edits my role — without signing out and back in.
   */
  refreshAccess: () => Promise<void>;
}

/** Same person, same role, same permissions? Order-insensitive. */
function sameAccess(a: CurrentUserResponse, b: CurrentUserResponse): boolean {
  if (a.id !== b.id || a.role?.id !== b.role?.id || a.role?.name !== b.role?.name) return false;
  const pa = [...(a.permissions ?? [])].sort().join("|");
  const pb = [...(b.permissions ?? [])].sort().join("|");
  return pa === pb;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  hydrated: false,
  error: null,
  loading: false,

  login: async (email, password) => {
    set({ loading: true, error: null });
    try {
      const res = await api.login(email, password);
      api.setTokens(res.accessToken, res.refreshToken);
      api.setSessionUser(res.user.id);
      // A new session starts with no company: the previous user's choice may not be one this user
      // can open. The list reloads for them and settles on the first company they have.
      resetCompanyScope();
      set({ user: res.user, loading: false });
      return true;
    } catch (err) {
      const message = err instanceof api.ApiError ? err.message : "Unable to reach the server.";
      set({ error: message, loading: false });
      return false;
    }
  },

  logout: async () => {
    // The next person on this computer must not get this person's alerts. Never hold sign-out up for it.
    await Promise.race([disablePush(), new Promise((r) => setTimeout(r, 2500))]);
    const refreshToken = api.getRefreshToken();
    if (refreshToken) {
      try {
        await api.logoutApi(refreshToken);
      } catch {
        // best-effort revoke; clear local session regardless
      }
    }
    api.clearTokens();
    resetCompanyScope();
    set({ user: null });
  },

  refreshAccess: async () => {
    const current = get().user;
    if (!current || !api.getAccessToken()) return;
    try {
      const fresh = await api.getCurrentUser();
      // Signed out or switched while the request was in flight.
      if (get().user?.id !== current.id) return;
      if (!sameAccess(current, fresh)) set({ user: fresh });
    } catch {
      // A network blip keeps the current view; an expired session is handled by the API layer.
    }
  },

  hydrate: async () => {
    if (get().hydrated) return;
    const token = api.getAccessToken();
    if (!token) {
      api.setSessionUser(null);
      set({ hydrated: true });
      return;
    }
    // Only the server saying "no" ends a session. The sign-in is shared by every tab, so dropping it
    // over a lost connection, a server restart or a page left mid-load would sign them all out.
    for (const wait of [1000, 2000, 4000, 0]) {
      try {
        const user = await api.getCurrentUser();
        api.setSessionUser(user.id);
        set({ user, hydrated: true });
        return;
      } catch (err) {
        if (err instanceof api.ApiError && [401, 403, 404].includes(err.status)) {
          api.clearTokens();
          break;
        }
        if (wait) await new Promise((r) => setTimeout(r, wait));
      }
    }
    set({ user: null, hydrated: true });
  },
}));
