"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Profile = {
  id: number;
  email: string;
  role: "owner" | "manager" | "employee";
  display_name: string;
  employee_id: number | null;
  permissions: string[];
  employee_code?: string | null;
  title?: string | null;
  department?: string | null;
};

type AuthState = {
  token: string | null;
  profile: Profile | null;
  setSession: (token: string, profile?: Profile | null) => void;
  setProfile: (p: Profile) => void;
  logout: () => void;
};

export const useAuth = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      profile: null,
      setSession: (token, profile = null) => set({ token, profile }),
      setProfile: (profile) => set({ profile }),
      logout: () => set({ token: null, profile: null }),
    }),
    { name: "vc-auth" },
  ),
);
