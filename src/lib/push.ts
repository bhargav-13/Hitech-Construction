"use client";

import { apiRequest } from "./api";

/**
 * Web push: registers this browser with the server so alerts arrive with the ERP in another tab,
 * behind another program, or closed (KAN-194 / 195 / 210). `public/sw.js` shows them.
 *
 * Needs https (or localhost) and the browser's own permission. Where push isn't available the
 * page's own pop-ups in browserNotify.ts carry on as before.
 */

let active = false;

/** True once the server pushes to this browser — the page then stops popping its own duplicates. */
export function pushActive(): boolean {
  return active;
}

export function pushSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && window.isSecureContext;
}

function bytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const raw = atob((base64Url + "=".repeat((4 - (base64Url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function encode(buf: ArrayBuffer | null): string {
  if (!buf) return "";
  return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Register this browser for the signed-in person. Safe to call on every load; false = not possible here. */
export async function enablePush(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  try {
    await navigator.serviceWorker.register("/sw.js");
    const reg = await navigator.serviceWorker.ready;
    const { publicKey } = await apiRequest<{ publicKey: string }>("/api/v1/push/key");
    let sub = await reg.pushManager.getSubscription();
    // Subscribed under another server's key (restored database, demo copy): start again.
    if (sub && encode(sub.options.applicationServerKey) !== publicKey) {
      await sub.unsubscribe();
      sub = null;
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) });
    await apiRequest<void>("/api/v1/push/subscribe", {
      method: "POST",
      body: {
        endpoint: sub.endpoint,
        p256dh: encode(sub.getKey("p256dh")),
        auth: encode(sub.getKey("auth")),
        device: navigator.userAgent.slice(0, 200),
      },
    });
    active = true;
  } catch {
    active = false;
  }
  return active;
}

/** Stop: signing out, or "Turn off". Must run while the session is still valid. */
export async function disablePush(): Promise<void> {
  active = false;
  if (!pushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    await apiRequest<void>("/api/v1/push/unsubscribe", { method: "POST", body: { endpoint: sub.endpoint } }).catch(() => {});
    await sub.unsubscribe();
  } catch {
    /* nothing registered */
  }
}

export function sendTestPush() {
  return apiRequest<void>("/api/v1/push/test", { method: "POST" });
}
