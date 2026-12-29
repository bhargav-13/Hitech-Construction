"use client";

import { useEffect, useState } from "react";
import type { NotificationDto } from "./tasksApi";
import { pushActive } from "./push";

/**
 * Desktop (browser) notifications — the Chrome / Edge pop-ups — mirroring the in-app bell.
 *
 * The bell already polls the server every 30 s on every page (lib/notifications.ts). Each poll hands
 * its list to {@link announceNew}, which pops a desktop notification for anything that arrived since
 * the last one we announced. Works while any ERP tab is open. Once this browser is registered for
 * server push (lib/push.ts) the service worker shows them instead, with or without a tab open.
 *
 * Rules:
 *  - only after the person allowed it (browsers require a click to ask — see {@link requestBrowserNotify});
 *  - only when this tab isn't being looked at — on screen, a pop-up inside the page shows it;
 *  - never twice: the last announced id is kept per user in localStorage (shared by every open tab),
 *    and each pop-up is tagged with the notification id so the browser itself de-duplicates;
 *  - the first poll after loading only sets the mark — no flood of old items on every page load.
 */

const PREF_KEY = "hitech.browserNotify.v1"; // "on" | "off"
const lastKey = (userId: number) => `hitech.browserNotify.last.${userId}`;
/** Fired when a desktop notification is clicked; the bell routes to its link. */
export const OPEN_EVENT = "hitech:open-notification";

/** New notifications while the page is being looked at; NotificationToasts draws them. */
export const TOAST_EVENT = "hitech:toast";
export type ToastItem = { id: number; title: string; body: string | null; link: string | null };

export type NotifyState = "unsupported" | "default" | "granted" | "denied";

function supported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode — dedupe falls back to the notification tag */
  }
}

export function browserNotifyState(): NotifyState {
  if (!supported()) return "unsupported";
  return Notification.permission as NotifyState;
}

/** On = the browser allowed it and the person hasn't switched it off here. */
export function browserNotifyEnabled(): boolean {
  return browserNotifyState() === "granted" && read(PREF_KEY) !== "off";
}

/** Ask the browser (must run from a click). Resolves to the resulting state. */
export async function requestBrowserNotify(): Promise<NotifyState> {
  if (!supported()) return "unsupported";
  const result = await Notification.requestPermission();
  if (result === "granted") write(PREF_KEY, "on");
  window.dispatchEvent(new Event("hitech:notify-pref"));
  return result as NotifyState;
}

export function setBrowserNotifyOn(on: boolean) {
  write(PREF_KEY, on ? "on" : "off");
  window.dispatchEvent(new Event("hitech:notify-pref"));
}

/** React view of the permission + preference, kept current. */
export function useBrowserNotify() {
  const [state, setState] = useState<NotifyState>("unsupported");
  const [on, setOn] = useState(false);
  useEffect(() => {
    const sync = () => {
      setState(browserNotifyState());
      setOn(browserNotifyEnabled());
    };
    sync();
    window.addEventListener("hitech:notify-pref", sync);
    window.addEventListener("focus", sync);
    return () => {
      window.removeEventListener("hitech:notify-pref", sync);
      window.removeEventListener("focus", sync);
    };
  }, []);
  return { state, on };
}

/** Called with every poll result. Pops desktop notifications for anything new. */
export function announceNew(userId: number, items: NotificationDto[]) {
  if (!supported()) return;
  const maxId = items.reduce((m, n) => Math.max(m, n.id), 0);
  const stored = read(lastKey(userId));
  if (stored == null) {
    // First time on this browser: start from here rather than replaying history.
    write(lastKey(userId), String(maxId));
    return;
  }
  const last = Number(stored) || 0;
  const fresh = items.filter((n) => n.id > last && !n.read).sort((a, b) => a.id - b.id);
  if (maxId > last) write(lastKey(userId), String(maxId));
  if (!fresh.length) return;
  // Looking at the ERP right now: show it inside the page. Needs no browser permission.
  if (document.visibilityState === "visible" && document.hasFocus()) {
    const detail: ToastItem[] = fresh.slice(-3).map((n) => ({ id: n.id, title: n.title, body: n.body ?? null, link: n.link ?? null }));
    window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail }));
    return;
  }
  if (!browserNotifyEnabled() || pushActive()) return; // the server's push already popped it

  const show = (title: string, body: string, tag: string, link: string | null, id: number | null) => {
    try {
      const n = new Notification(title, { body, tag, icon: "/logo.png", badge: "/logo.png" });
      n.onclick = () => {
        window.focus();
        window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { id, link } }));
        n.close();
      };
    } catch {
      /* some browsers only allow notifications from a service worker — skip quietly */
    }
  };

  if (fresh.length > 3) {
    show(`${fresh.length} new notifications`, fresh.slice(-3).map((n) => n.title).join("\n"), "hitech-summary", "/taskopad", null);
    return;
  }
  for (const n of fresh) show(n.title, n.body ?? "", `hitech-${n.id}`, n.link, n.id);
}

const reminderKey = (userId: number) => `hitech.checklistNotify.shown.${userId}`;

/**
 * KAN-124: a checklist routine came due. The reminder box only lives inside the ERP page, so when
 * the person is on another tab or another program, also pop a Chrome / Edge notification that stays
 * until clicked (clicking brings the tab back, where the box is waiting).
 *
 * Each reminder is announced once per browser, however many ERP tabs are open: the keys already
 * handled are kept in localStorage (shared by every tab), and the notification tag lets the browser
 * itself replace a duplicate. A reminder that was first seen on screen is marked handled too, so it
 * never pops later. Returns how many pop-ups were shown.
 */
export function announceReminders(
  userId: number,
  items: { key: string; title: string; body: string }[],
): number {
  if (!items.length) return 0;
  let handled: string[] = [];
  try {
    handled = JSON.parse(read(reminderKey(userId)) ?? "[]");
    if (!Array.isArray(handled)) handled = [];
  } catch {
    handled = [];
  }
  const fresh = items.filter((i) => !handled.includes(i.key));
  if (!fresh.length) return 0;
  write(reminderKey(userId), JSON.stringify([...handled, ...fresh.map((i) => i.key)].slice(-100)));

  const inView = document.visibilityState === "visible" && document.hasFocus();
  if (inView || !supported() || !browserNotifyEnabled() || pushActive()) return 0;
  let shown = 0;
  for (const i of fresh) {
    try {
      const n = new Notification(i.title, {
        body: i.body,
        tag: `hitech-checklist-${i.key}`,
        icon: "/logo.png",
        badge: "/logo.png",
        requireInteraction: true, // a reminder should wait for the person, not fade after seconds
      });
      n.onclick = () => {
        window.focus();
        n.close();
      };
      shown++;
    } catch {
      /* a browser that only allows notifications from a service worker — the in-page box remains */
    }
  }
  return shown;
}
