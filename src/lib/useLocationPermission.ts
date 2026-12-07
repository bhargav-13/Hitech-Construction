"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Where this browser stands on location for the site:
 * - granted: allowed, punch freely
 * - prompt: not asked yet — explain first, then let the browser ask
 * - denied: blocked — the browser won't ask again, the person must turn it back on
 * - unsupported: no GPS in this browser
 * - unknown: the browser can't say (older Safari) — find out on the first request
 */
export type LocationPermission = "granted" | "prompt" | "denied" | "unsupported" | "unknown";

export type CoordsResult =
  | { ok: true; lat: number; lng: number; accuracy: number | null }
  | { ok: false; reason: "denied" | "unavailable" | "timeout" | "unsupported" };

/** One GPS fix. Never throws: says why there is none, so the screen can say what to do. */
export function requestCoords(timeout = 15_000): Promise<CoordsResult> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve({ ok: false, reason: "unsupported" });
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ ok: true, lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy ?? null }),
      (err) =>
        resolve({
          ok: false,
          reason: err.code === err.PERMISSION_DENIED ? "denied" : err.code === err.POSITION_UNAVAILABLE ? "unavailable" : "timeout",
        }),
      { enableHighAccuracy: true, timeout, maximumAge: 10_000 },
    );
  });
}

/**
 * Live location permission for this site. Follows changes made in the browser's settings while
 * the page is open, so turning location back on unlocks Punch In without a reload.
 */
export function useLocationPermission() {
  // Always "unknown" on the first render: the server has no GPS (Node even has a navigator), so
  // deciding here would differ between server and browser and break hydration.
  const [permission, setPermission] = useState<LocationPermission>("unknown");

  useEffect(() => {
    if (!navigator.geolocation) {
      queueMicrotask(() => setPermission("unsupported"));
      return;
    }
    if (!navigator.permissions?.query) return;
    let status: PermissionStatus | null = null;
    let cancelled = false;
    const sync = () => {
      if (status && !cancelled) setPermission(status.state as LocationPermission);
    };
    navigator.permissions
      .query({ name: "geolocation" as PermissionName })
      .then((s) => {
        status = s;
        sync();
        s.addEventListener("change", sync);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      status?.removeEventListener("change", sync);
    };
  }, []);

  /** Ask for a fix now (a tap, so the browser shows its prompt) and record what came back. */
  const request = useCallback(async () => {
    const r = await requestCoords();
    if (r.ok) setPermission("granted");
    else if (r.reason === "denied") setPermission("denied");
    else if (r.reason === "unsupported") setPermission("unsupported");
    return r;
  }, []);

  return { permission, setPermission, request };
}

/** Which phone / browser this is, for the "turn it back on" steps. */
export function deviceKind(): "android" | "ios" | "desktop" {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}
