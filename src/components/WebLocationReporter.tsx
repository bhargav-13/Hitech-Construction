"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { apiRequest } from "@/lib/api";
import { useAuthStore } from "@/lib/authStore";

/** What GET /attendance/location-config says — the same answer the mobile app reads. */
interface LocationConfig {
  enabled: boolean;
  trackingAllowed: boolean;
  mode: string;
  intervalSec: number;
  distanceFilterM: number;
  maxHours: number;
  punchedIn: boolean;
}

type Ping = { lat: number; lng: number; accuracy: number | null; battery: number | null; recordedAt: number };

/**
 * Where browser tracking stands for the signed-in person, so the Punch screen can say it plainly
 * instead of tracking silently failing (KAN-73).
 */
export type WebTrackingState =
  | "idle" // not checked yet
  | "unsupported" // desktop, or a browser with no geolocation
  | "not-allowed" // admin set tracking to No for this person
  | "waiting" // allowed, but outside the window (not punched in, in PUNCH mode)
  | "starting" // asking the phone for a position
  | "sharing" // positions are reaching the server
  | "denied" // the person (or the browser) blocked location for this site
  | "unavailable" // GPS off / no fix
  | "offline"; // readings taken but the server couldn't be reached

interface TrackingStore {
  state: WebTrackingState;
  lastSentAt: number | null;
  accuracy: number | null;
  /** Tracking applies right now (admin set Yes and the person is punched in, in PUNCH mode). */
  onShift: boolean;
  /** Re-ask now — a tap gives the browser a user gesture, which some phones need to prompt. */
  retry: () => void;
  set: (p: Partial<Omit<TrackingStore, "set" | "retry">>) => void;
}

export const useWebTracking = create<TrackingStore>((set) => ({
  state: "idle",
  lastSentAt: null,
  accuracy: null,
  onShift: false,
  retry: () => window.dispatchEvent(new Event("hitech:punch")),
  set: (p) => set(p),
}));

const CONFIG_EVERY_MS = 2 * 60_000;

/** The phone reads and sends its position this often while sharing: the map is live. */
const TICK_MS = 1_000;

/** Phones and tablets. A touch laptop also reports a fine pointer, so it stays out. */
function isPhone() {
  if (typeof window === "undefined") return false;
  if (window.matchMedia?.("(pointer: coarse)").matches) return true;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

/**
 * Live tracking from the browser (KAN-73: "location is on but tracking is not done").
 *
 * The Live Map is fed by the Hitech mobile app posting the phone's position. Someone who uses the
 * ERP in their phone's browser — or a build of the app that doesn't send positions yet — never
 * appears on it. This posts the same readings to the same endpoint while the site is open on a
 * phone, following the same rules the app does: only when the admin set tracking to Yes for this
 * person and they are inside the tracking window (punched in, in PUNCH mode). It stops the moment
 * the server says so. Desktops are left alone — an office PC's position isn't anyone's location.
 *
 * The first fix is sent at once (it used to wait a full interval, so a quick look at the site
 * never put anyone on the map), and every outcome lands in {@link useWebTracking} so the Punch
 * screen can show it, and in /location/status so the admin's map says why someone is missing.
 *
 * Limits, stated plainly: a browser can only read the location while the page is open (no
 * background tracking), so a full day's route still needs the mobile app.
 */
export function WebLocationReporter() {
  const userId = useAuthStore((s) => s.user?.id);
  const canPayroll = useAuthStore((s) => (s.user?.permissions ?? []).some((p) => p === "PAYROLL:VIEW"));

  useEffect(() => {
    const store = useWebTracking.getState();
    if (!userId || !canPayroll) return;
    if (typeof window === "undefined" || !navigator.geolocation || !isPhone()) {
      store.set({ state: "unsupported" });
      return;
    }

    let stopped = false;
    let watchId: number | null = null;
    let flushTimer: ReturnType<typeof setInterval> | null = null;
    let buffer: Ping[] = [];
    let lastTaken: { lat: number; lng: number; at: number } | null = null;
    let sentAny = false;
    let lastFixAt = 0;
    let gpsLost = false;
    let config: LocationConfig | null = null;
    let perm: PermissionStatus | null = null;
    let reported: string | null = null;
    let battery: number | null = null;

    type BatteryNav = Navigator & { getBattery?: () => Promise<{ level: number; addEventListener: (t: string, f: () => void) => void }> };
    (navigator as BatteryNav).getBattery?.()
      .then((b) => {
        battery = Math.round(b.level * 100);
        b.addEventListener("levelchange", () => { battery = Math.round(b.level * 100); });
      })
      .catch(() => {});

    /** Tell the server once per change, not on every reading. */
    const status = (state: string) => {
      if (reported === state) return;
      reported = state;
      apiRequest("/api/v1/payroll/attendance/location/status", { method: "POST", body: { state, at: Date.now() } }).catch(() => {
        reported = null;
      });
    };

    let flushing = false;
    async function flush() {
      if (!buffer.length || flushing) return;
      flushing = true;
      const points = buffer;
      buffer = [];
      try {
        const res = await apiRequest<{ accepted: number; trackingEnabled: boolean }>("/api/v1/payroll/attendance/location", {
          method: "POST",
          body: { points },
        });
        sentAny = true;
        reported = "TRACKING"; // a position marks the tracker as running on the server
        useWebTracking.getState().set({ state: "sharing", lastSentAt: Date.now() });
        if (!res.trackingEnabled) {
          stopWatch();
          void refresh();
        }
      } catch {
        buffer = [...points, ...buffer].slice(-300); // offline: keep them for the next try
        useWebTracking.getState().set({ state: "offline" });
      } finally {
        flushing = false;
      }
    }

    /** A reading arrived (from the watch or the 1-second poll). */
    function take(pos: GeolocationPosition) {
      if (watchId == null) return; // a late answer after tracking stopped
      const now = Date.now();
      const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      useWebTracking.getState().set({ accuracy: pos.coords.accuracy ?? null });
      const recovered = gpsLost;
      gpsLost = false;
      lastFixAt = now;
      // One reading a second at most: the map is live, the server keeps the route thinned.
      if (lastTaken && now - lastTaken.at < TICK_MS - 100) return;
      lastTaken = { ...p, at: now };
      buffer.push({ ...p, accuracy: pos.coords.accuracy ?? null, battery, recordedAt: now });
      void flush(); // straight to the map, every second
      // GPS just came back on: the old watch often stays silent after that, so start a fresh one.
      if (recovered) restartWatch();
    }

    async function onError(err: GeolocationPositionError) {
      if (err.code === err.PERMISSION_DENIED) {
        // Android Chrome reports "GPS switched off" as a denial too. If the site still has
        // permission, it is the GPS: keep polling so it resumes within a second of turning on.
        const allowed = perm?.state === "granted";
        if (!allowed) {
          status("PERMISSION_DENIED");
          useWebTracking.getState().set({ state: "denied" });
          if (perm?.state === "denied") stopWatch(); // resumes on the permission's change event
          return;
        }
      }
      if (err.code === err.TIMEOUT && !gpsLost && Date.now() - lastFixAt < 10_000) return; // a slow fix, not GPS off
      gpsLost = true;
      status("LOCATION_OFF");
      useWebTracking.getState().set({ state: "unavailable" });
    }

    let polling = false;
    /** Every second: if the watch hasn't given a reading, ask for one. Also how GPS-off recovers. */
    function tick() {
      if (watchId == null || polling || document.visibilityState === "hidden") return;
      if (Date.now() - lastFixAt < TICK_MS) return;
      polling = true;
      navigator.geolocation.getCurrentPosition(
        (pos) => { polling = false; take(pos); },
        (err) => { polling = false; void onError(err); },
        { enableHighAccuracy: true, maximumAge: TICK_MS, timeout: 5_000 },
      );
    }

    function stopWatch() {
      if (watchId != null) navigator.geolocation.clearWatch(watchId);
      watchId = null;
      if (flushTimer) clearInterval(flushTimer);
      flushTimer = null;
      releaseWake();
    }
    function startWatch(c: LocationConfig) {
      config = c;
      if (watchId != null) return;
      if (!sentAny) useWebTracking.getState().set({ state: "starting" });
      watchId = navigator.geolocation.watchPosition(take, (e) => void onError(e), {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 10_000,
      });
      flushTimer = setInterval(() => { tick(); void flush(); }, TICK_MS);
      tick(); // first reading now, not after the first interval
      void holdWake();
    }
    function restartWatch() {
      if (!config) return;
      const c = config;
      stopWatch();
      startWatch(c);
    }

    // Keep the screen on while sharing: a locked phone stops the browser reading the location.
    let wake: { release: () => Promise<void> } | null = null;
    async function holdWake() {
      type WakeNav = Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
      if (wake || document.visibilityState !== "visible") return;
      try {
        wake = (await (navigator as WakeNav).wakeLock?.request("screen")) ?? null;
      } catch {
        wake = null; // battery saver, or the browser has no wake lock: tracking still works while on
      }
    }
    function releaseWake() {
      void wake?.release().catch(() => {});
      wake = null;
    }

    async function refresh() {
      if (stopped) return;
      let cfg: LocationConfig;
      try {
        cfg = await apiRequest<LocationConfig>("/api/v1/payroll/attendance/location-config");
      } catch {
        return;
      }
      if (stopped) return;
      useWebTracking.getState().set({ onShift: cfg.enabled });
      if (cfg.enabled) {
        // A tap on "Share location" after a denial: start over so the browser asks again.
        if (useWebTracking.getState().state === "denied") stopWatch();
        startWatch(cfg);
        return;
      }
      await flush();
      stopWatch();
      lastTaken = null;
      useWebTracking.getState().set({ state: cfg.trackingAllowed ? "waiting" : "not-allowed" });
      if (sentAny && cfg.trackingAllowed) status("STOPPED");
    }

    void refresh();
    const cfgTimer = setInterval(() => void refresh(), CONFIG_EVERY_MS);
    // A punch-in on this page should start tracking without waiting for the next check.
    const onPunch = () => void refresh();
    window.addEventListener("hitech:punch", onPunch);
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        // The browser stops reading the location now. Say so at once, so the map shows why.
        void flush();
        wake = null; // the browser drops the wake lock on its own when hidden
        if (useWebTracking.getState().onShift && watchId != null) status("PAUSED");
      } else {
        // Back on the page: a fresh watch and a reading straight away, then re-check the rules.
        lastFixAt = 0;
        if (reported === "PAUSED") reported = null;
        restartWatch();
        void refresh();
      }
    };
    document.addEventListener("visibilitychange", onVis);

    // Location switched off for this site in the browser's settings mid-shift: a running watch
    // doesn't always fire an error for that, so follow the permission itself too.
    const onPerm = () => {
      if (!perm) return;
      if (perm.state === "denied") {
        if (useWebTracking.getState().onShift) status("PERMISSION_DENIED");
        useWebTracking.getState().set({ state: "denied" });
        stopWatch();
      } else if (perm.state === "granted") {
        // Turned back on: a fresh watch and a reading within a second.
        lastFixAt = 0;
        gpsLost = false;
        if (watchId != null) restartWatch();
        else void refresh();
      }
    };
    navigator.permissions
      ?.query({ name: "geolocation" as PermissionName })
      .then((p) => {
        if (stopped) return;
        perm = p;
        p.addEventListener("change", onPerm);
      })
      .catch(() => {});

    return () => {
      perm?.removeEventListener("change", onPerm);
      stopped = true;
      clearInterval(cfgTimer);
      window.removeEventListener("hitech:punch", onPunch);
      document.removeEventListener("visibilitychange", onVis);
      void flush();
      stopWatch();
    };
  }, [userId, canPayroll]);

  return null;
}
