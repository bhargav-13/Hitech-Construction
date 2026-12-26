"use client";

import { useEffect } from "react";
import { WHITE_LABEL } from "@/lib/brand";
import { useLanguage } from "@/lib/i18n/language";
import { startTranslating } from "@/lib/i18n/engine";

/** Runs the language switch over every page, pop-up included. White-label builds only. */
export function LanguageLayer() {
  const lang = useLanguage((s) => s.lang);
  const restore = useLanguage((s) => s.restore);

  useEffect(() => {
    if (WHITE_LABEL) restore();
  }, [restore]);

  useEffect(() => {
    if (!WHITE_LABEL) return;
    document.documentElement.lang = lang;
    let stop: (() => void) | undefined;
    let cancelled = false;
    // The Hindi word list is only downloaded by people who use it.
    const words = lang === "en" ? null : import("@/lib/i18n/hi");
    void Promise.all([words, whenReactHasThePage()]).then(([m]) => {
      if (!cancelled) stop = startTranslating(document.body, m ? m.toHindi : null);
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [lang]);

  return null;
}

/**
 * Resolves once React has taken over everything the server sent. Changing a word before that makes
 * React see different text from what it expects and draw the page again. Capped, because markup put
 * in by other libraries never gets React's mark.
 */
function whenReactHasThePage(): Promise<void> {
  const until = performance.now() + 2000;
  return new Promise((resolve) => {
    const look = () => {
      const all = document.querySelectorAll("body > div:not([data-nextjs-toast]) *");
      const waiting = Array.from(all).some((el) => !Object.keys(el).some((k) => k.startsWith("__reactFiber$")));
      if (!waiting || performance.now() > until) resolve();
      else setTimeout(look, 60);
    };
    look();
  });
}
