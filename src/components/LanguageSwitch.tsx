"use client";

import { useLanguage, type Lang } from "@/lib/i18n/language";

const OPTIONS: { value: Lang; label: string; name: string }[] = [
  { value: "en", label: "EN", name: "English" },
  { value: "hi", label: "हिं", name: "हिंदी" },
];

/** English / Hindi for the whole app. */
export function LanguageSwitch() {
  const lang = useLanguage((s) => s.lang);
  const setLang = useLanguage((s) => s.setLang);
  return (
    <div data-no-i18n data-language-switch role="group" aria-label="Language" className="relative flex h-9 items-center rounded-full bg-slate-100 p-1">
      <span
        aria-hidden
        className={`absolute top-1 left-1 h-7 w-9 rounded-full bg-white shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${
          lang === "hi" ? "translate-x-9" : ""
        }`}
      />
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => setLang(o.value)}
          aria-pressed={lang === o.value}
          title={o.name}
          className={`relative h-7 w-9 rounded-full text-xs font-semibold transition-colors duration-200 ${
            lang === o.value ? "text-brand-accent" : "text-slate-400 hover:text-slate-600"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
