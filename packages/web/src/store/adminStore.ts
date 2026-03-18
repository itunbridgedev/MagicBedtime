import { create } from 'zustand';
import type { AdminUser } from '@magic-bedtime/shared';

const TOKEN_KEY = 'mb_admin_token';

interface AdminState {
  token: string | null;
  adminUser: AdminUser | null;
  setAuth: (token: string, admin: AdminUser) => void;
  logout: () => void;
}

export const useAdminStore = create<AdminState>()((set) => ({
  token: localStorage.getItem(TOKEN_KEY),
  adminUser: null,

  setAuth: (token, admin) => {
    localStorage.setItem(TOKEN_KEY, token);
    set({ token, adminUser: admin });
  },

  logout: () => {
    localStorage.removeItem(TOKEN_KEY);
    set({ token: null, adminUser: null });
  },
}));
