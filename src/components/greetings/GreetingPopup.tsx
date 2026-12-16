"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useAuthStore } from "@/lib/authStore";
import { getMyGreetings, markGreetingSeen, type Greeting } from "@/lib/greetingsApi";
import { DownloadCardButton, GreetingCardView } from "./GreetingCardView";

/**
 * Shows a greeting card the first time the person opens Hitech on their day (birthday, work
 * anniversary, or a celebration that sends a card). Closing it marks it seen; it stays in
 * My Profile → My Greetings.
 */
export function GreetingPopup() {
  const signedIn = useAuthStore((s) => !!s.user);
  const [queue, setQueue] = useState<Greeting[]>([]);

  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    const t = setTimeout(() => {
      getMyGreetings(true).then((g) => { if (alive) setQueue(g); }).catch(() => {});
    }, 0);
    return () => { alive = false; clearTimeout(t); };
  }, [signedIn]);

  const current = queue[0];
  if (!signedIn || !current) return null;

  const close = () => {
    void markGreetingSeen(current.id).catch(() => {});
    setQueue((q) => q.slice(1));
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4" onClick={close}>
      <div className="w-full max-w-lg rounded-2xl bg-white p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <span className="text-sm font-semibold text-gray-700">A greeting for you</span>
          <button onClick={close} aria-label="Close" className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100"><X size={18} /></button>
        </div>
        <GreetingCardView card={current} />
        <div className="mt-3 flex items-center justify-between">
          <DownloadCardButton card={current} fileName={`greeting-${current.date}.png`} />
          <button onClick={close} className="rounded-lg bg-brand-accent px-4 py-1.5 text-sm font-medium text-white hover:opacity-90">Thank you!</button>
        </div>
      </div>
    </div>
  );
}
