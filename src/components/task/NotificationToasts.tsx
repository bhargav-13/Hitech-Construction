"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bell, X } from "lucide-react";
import { browserNotifyEnabled, OPEN_EVENT, TOAST_EVENT, type ToastItem } from "@/lib/browserNotify";
import { disablePush, enablePush } from "@/lib/push";
import { useNotifications } from "@/lib/notifications";
import { useAuthStore } from "@/lib/authStore";

const SHOW_MS = 10_000;

/**
 * New notifications as pop-ups inside the ERP, on every screen (the bell only changed its count, and
 * people missed reminders while working). Also keeps this browser registered for server push, and
 * polls the feed on pages that have no bell.
 */
export function NotificationToasts() {
  const router = useRouter();
  const path = usePathname();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const { markRead, refresh } = useNotifications();
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    if (userId == null) return;
    const sync = () => void (browserNotifyEnabled() ? enablePush() : disablePush());
    sync();
    window.addEventListener("hitech:notify-pref", sync);
    return () => window.removeEventListener("hitech:notify-pref", sync);
  }, [userId]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === "hitech:push") void refresh();
      if (e.data?.type === "hitech:open") window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { id: null, link: e.data.link } }));
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [refresh]);

  useEffect(() => {
    const onToast = (e: Event) => {
      const fresh = (e as CustomEvent<ToastItem[]>).detail ?? [];
      setToasts((t) => [...t.filter((x) => !fresh.some((f) => f.id === x.id)), ...fresh].slice(-3));
      for (const f of fresh) setTimeout(() => setToasts((t) => t.filter((x) => x.id !== f.id)), SHOW_MS);
    };
    window.addEventListener(TOAST_EVENT, onToast);
    return () => window.removeEventListener(TOAST_EVENT, onToast);
  }, []);

  if (userId == null || path === "/login" || toasts.length === 0) return null;
  const drop = (id: number) => setToasts((t) => t.filter((x) => x.id !== id));

  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-[120] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2" role="status">
      {toasts.map((t) => (
        <div key={t.id} className="animate-fade-in pointer-events-auto flex items-start gap-3 rounded-xl border border-gray-200 bg-white p-3 shadow-lg">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cyan-50 text-brand-accent"><Bell size={15} /></span>
          <button
            type="button"
            onClick={() => { drop(t.id); void markRead(t.id); if (t.link) router.push(t.link); }}
            className="min-w-0 flex-1 text-left"
          >
            <span className="block text-[13px] font-medium text-gray-800">{t.title}</span>
            {t.body && <span className="line-clamp-2 block text-xs text-gray-500">{t.body}</span>}
          </button>
          <button type="button" aria-label="Dismiss" onClick={() => drop(t.id)} className="text-gray-400 hover:text-gray-600"><X size={14} /></button>
        </div>
      ))}
    </div>
  );
}
