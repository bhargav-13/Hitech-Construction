"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, CheckCircle2 } from "lucide-react";
import { announceReminders, requestBrowserNotify, useBrowserNotify } from "@/lib/browserNotify";
import { useAuthStore } from "@/lib/authStore";
import { completePopup, getDuePopups, type DuePopupDto } from "@/lib/checklistApi";

const POLL_MS = 60_000;

/**
 * KAN-124: a checklist routine scheduled by Super Admin pops up here, on whatever screen the person
 * is on, once its time comes — or as soon as they next open the app if they were away. It is only a
 * reminder that the checklist is waiting: Mark done closes it and logs the time. It does not tick the
 * checklist and nothing forces it (client, 2026-11-19).
 */
export function ChecklistPopupGate() {
  const userId = useAuthStore((s) => s.user?.id);
  const [due, setDue] = useState<DuePopupDto[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const notify = useBrowserNotify();

  const check = useCallback(async () => {
    try {
      const list = await getDuePopups();
      setDue(list);
      // Off in another tab or program: the box below can't be seen, so pop a browser notification.
      if (userId) {
        announceReminders(
          userId,
          list.map((p) => ({
            key: `${p.routineId}|${p.occurrenceKey}`,
            title: `Checklist reminder · ${p.dueAt.slice(11, 16)}`,
            body: p.note ? `${p.name} — ${p.note}` : p.name,
          })),
        );
      }
    } catch {
      /* not signed in yet, or offline — try again on the next tick */
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const first = setTimeout(() => void check(), 1500);
    const t = setInterval(() => void check(), POLL_MS);
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => {
      clearTimeout(first);
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [userId, check]);

  // While a reminder waits and the tab is in the background, flash its title so it stands out in
  // the tab bar. Stops (and puts the title back) as soon as the tab is looked at or it's done.
  const waiting = userId ? due.length : 0;
  useEffect(() => {
    if (!waiting) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    let original = document.title;
    const alert = `(${waiting}) Checklist reminder`;
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
      if (document.title === alert) document.title = original;
    };
    const start = () => {
      if (timer || document.visibilityState === "visible") return;
      original = document.title === alert ? original : document.title;
      let on = false;
      timer = setInterval(() => {
        on = !on;
        document.title = on ? alert : original;
      }, 1200);
    };
    const onVis = () => (document.visibilityState === "visible" ? stop() : start());
    start();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      stop();
    };
  }, [waiting]);

  const keyOf = (p: DuePopupDto) => `${p.routineId}|${p.occurrenceKey}`;
  const current = userId ? due[0] : undefined;
  if (!current) return null;

  async function done() {
    if (!current) return;
    setBusy(true);
    setError("");
    try {
      await completePopup(current.routineId, current.occurrenceKey);
      setDue((d) => d.filter((p) => keyOf(p) !== keyOf(current)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't mark it done. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const time = current.dueAt.slice(11, 16);
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-center gap-2 text-violet-700">
          <BellRing size={18} />
          <span className="text-xs font-semibold tracking-wide uppercase">Checklist reminder · {time}</span>
        </div>
        <h2 className="mt-2 text-lg font-semibold text-gray-900">{current.name}</h2>
        {current.note && <p className="mt-1 text-sm whitespace-pre-wrap text-gray-600">{current.note}</p>}
        {error && <p className="mt-3 text-sm text-rose-600">{error}</p>}
        {notify.state === "default" && (
          <div className="mt-4 rounded-lg border border-violet-100 bg-violet-50 px-3 py-2 text-xs text-violet-800">
            Get these reminders even when you are on another tab or app.{" "}
            <button onClick={() => void requestBrowserNotify()} className="font-semibold underline underline-offset-2 hover:text-violet-900">
              Allow notifications
            </button>
          </div>
        )}
        {notify.state === "denied" && (
          <p className="mt-4 text-xs text-gray-500">
            Notifications are blocked for this site, so reminders only show here. To get them on other tabs, allow
            Notifications from the lock icon next to the address bar.
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={() => void done()}
            disabled={busy}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <CheckCircle2 size={15} /> {busy ? "Saving…" : "Mark done"}
          </button>
        </div>
      </div>
    </div>
  );
}
