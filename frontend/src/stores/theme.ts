"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

type ThemeState = { theme: "light" | "dark"; toggle: () => void };

export const useTheme = create<ThemeState>()(
  persist(
    (set, get) => ({
      theme: "light",
      toggle: () => {
        const next = get().theme === "dark" ? "light" : "dark";
        document.documentElement.classList.toggle("dark", next === "dark");
        localStorage.setItem("vc-theme", next);
        set({ theme: next });
      },
    }),
    { name: "vc-theme-store" },
  ),
);
