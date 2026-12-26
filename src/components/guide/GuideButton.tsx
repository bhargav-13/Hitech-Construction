"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpenText, X } from "lucide-react";
import { useLanguage } from "@/lib/i18n/language";
import { topicFor } from "@/lib/guide/topics";
import { GuideTopicView } from "./GuideTopicView";

const SEEN_KEY = "app.guide.opened";

function neverOpened(): boolean {
  try {
    return typeof window !== "undefined" && !localStorage.getItem(SEEN_KEY);
  } catch {
    return false;
  }
}

/** The header's Guide button: opens the help for the screen you are on, beside your work. */
export function GuideButton() {
  const pathname = usePathname();
  const lang = useLanguage((s) => s.lang);
  const [open, setOpen] = useState(false);
  // Rings until it has been opened once on this browser.
  const [fresh, setFresh] = useState(neverOpened);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const show = () => {
    setOpen(true);
    setFresh(false);
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* rings again next time */
    }
  };

  if (pathname.startsWith("/guide")) return null;
  const name = lang === "hi" ? "गाइड" : "Guide";

  return (
    <>
      <button
        type="button"
        data-no-i18n
        data-guide-button
        onClick={show}
        aria-haspopup="dialog"
        className={`flex h-9 items-center gap-1.5 rounded-full bg-amber-500 px-3.5 text-[13px] font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-amber-600 active:scale-95 ${
          fresh ? "animate-guide-ring" : ""
        }`}
      >
        <BookOpenText size={15} />
        <span className="hidden sm:inline">{name}</span>
      </button>
      {open &&
        createPortal(
          <div data-no-i18n className="fixed inset-0 z-[9200] flex justify-end">
            <div aria-hidden onClick={() => setOpen(false)} className="animate-overlay-in absolute inset-0 bg-slate-900/40" />
            <div role="dialog" aria-modal="true" aria-label={name} className="animate-slide-in-right relative flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-gray-100 px-6 py-3.5">
                <span className="flex items-center gap-2 text-sm font-semibold text-gray-800">
                  <BookOpenText size={16} className="text-amber-500" /> {lang === "hi" ? "इस स्क्रीन की गाइड" : "Guide for this screen"}
                </span>
                <button autoFocus onClick={() => setOpen(false)} aria-label={lang === "hi" ? "बंद करें" : "Close"} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
                  <X size={18} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-6 py-5">
                <GuideTopicView topic={topicFor(pathname)} compact onNavigate={() => setOpen(false)} />
              </div>
              <Link
                href={`/guide?topic=${topicFor(pathname).key}`}
                onClick={() => setOpen(false)}
                className="border-t border-gray-100 px-6 py-3.5 text-center text-sm font-medium text-brand-accent hover:bg-cyan-50"
              >
                {lang === "hi" ? "पूरी गाइड देखें" : "See the full guide"}
              </Link>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
