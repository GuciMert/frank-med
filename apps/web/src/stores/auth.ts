import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { api, ApiError, setUnauthorizedHandler } from '../lib/api';
import { queryClient } from '../lib/query-client';
import { disablePushOnThisDevice } from '../lib/push-notifications';
import type { UserWithRoles } from '@frank-med/shared';

interface AuthUser extends Omit<UserWithRoles, 'roles'> {
  roles: string[];
  patientId?: string | null;
}

interface AuthState {
  user: AuthUser | null;
  token: string | null;
  isLoading: boolean;
  /** True until we've asked the server who the stored token belongs to. */
  isChecking: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
  setUser: (user: AuthUser) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      isLoading: false,
      isChecking: true,

      login: async (email: string, password: string) => {
        set({ isLoading: true });
        try {
          const response = await api.post<{ token: string; user: AuthUser }>('/auth/login', {
            email: email.trim().toLowerCase(),
            password,
          });
          localStorage.setItem('token', response.token);

          // /auth/me also tells us the patient profile id, if there is one
          let patientId: string | null = null;
          try {
            const me = await api.get<{ patientId: string | null }>('/auth/me');
            patientId = me.patientId;
          } catch {
            // Not fatal: patient pages will show a friendly error
          }

          set({
            token: response.token,
            user: { ...response.user, patientId },
            isLoading: false,
            isChecking: false,
          });
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      logout: async () => {
        // Unsubscribe while we still have a valid token
        if (localStorage.getItem('token')) {
          await disablePushOnThisDevice();
        }
        localStorage.removeItem('token');
        // Don't let the next person on a shared tablet see cached data
        queryClient.clear();
        set({ user: null, token: null, isChecking: false });
      },

      checkAuth: async () => {
        const token = localStorage.getItem('token');
        if (!token) {
          set({ user: null, token: null, isChecking: false });
          return;
        }

        set({ isChecking: true });
        try {
          const user = await api.get<AuthUser>('/auth/me');
          set({ token, user, isChecking: false });
        } catch (error) {
          // Only a real "you're not signed in" ends the session. No signal or
          // a server restart shouldn't make Frank type his password again.
          if (error instanceof ApiError && error.status === 401) {
            localStorage.removeItem('token');
            queryClient.clear();
            set({ user: null, token: null, isChecking: false });
          } else {
            set({ isChecking: false });
          }
        }
      },

      setUser: (user: AuthUser) => {
        set({ user });
      },
    }),
    {
      name: 'auth-storage',
      // Keep the user too, so a page refresh doesn't flash the login screen
      partialize: (state) => ({ token: state.token, user: state.user }),
    }
  )
);

// Expired or revoked session: drop it and send the person back to sign in
setUnauthorizedHandler(() => {
  const { token } = useAuthStore.getState();
  if (token) {
    // The token is already dead, so skip the push clean-up call
    localStorage.removeItem('token');
    queryClient.clear();
    useAuthStore.setState({ user: null, token: null, isChecking: false });
    if (window.location.pathname !== '/login') {
      window.location.assign('/login?expired=1');
    }
  }
});
