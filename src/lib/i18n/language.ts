"use client";

import { create } from "zustand";

/** English / Hindi for the whole app, chosen in the top bar and remembered on this browser. */
export type Lang = "en" | "hi";

const KEY = "app.language";

interface LanguageState {
  lang: Lang;
  setLang: (lang: Lang) => void;
  /** Reads the saved choice. Called after mount, so the first paint matches the server's. */
  restore: () => void;
}

export const useLanguage = create<LanguageState>((set) => ({
  lang: "en",
  setLang: (lang) => {
    try {
      localStorage.setItem(KEY, lang);
    } catch {
      /* private window: the choice lasts until the tab closes */
    }
    set({ lang });
  },
  restore: () => {
    try {
      if (localStorage.getItem(KEY) === "hi") set({ lang: "hi" });
    } catch {
      /* stays English */
    }
  },
}));
