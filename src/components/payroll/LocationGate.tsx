"use client";

import { useState } from "react";
import { Loader2, MapPin, MapPinOff, RefreshCw } from "lucide-react";
import { deviceKind, type LocationPermission } from "@/lib/useLocationPermission";

const STEPS: Record<ReturnType<typeof deviceKind>, string[]> = {
  android: [
    "Tap the ⓘ or lock icon next to the website address at the top.",
    "Tap Permissions → Location → Allow.",
    "Also check that Location is on in your phone's quick settings (swipe down from the top).",
    "Come back and tap Try again.",
  ],
  ios: [
    "Open the Settings app → Privacy & Security → Location Services → turn it On.",
    "In the same list, open Safari Websites (or Chrome) → choose While Using the App / Ask.",
    "Back in the browser, tap “aA” in the address bar → Website Settings → Location → Allow.",
    "Come back and tap Try again.",
  ],
  desktop: [
    "Click the lock or ⓘ icon at the left of the address bar.",
    "Set Location to Allow.",
    "Make sure location is on in your computer's settings (Windows: Settings → Privacy & security → Location).",
    "Click Try again.",
  ],
};

/**
 * What the Punch screen shows before letting someone punch: location must be allowed, because
 * the punch is checked against the work site and tracking runs from punch-in to punch-out.
 *
 * - Not asked yet: say why first, then the browser's own Allow / Block question. People refuse a
 *   bare prompt far more often than one they were told to expect.
 * - Blocked: the browser will not ask again on its own, so show the exact steps to turn it back
 *   on for this phone, and a Try again button. Punch stays locked until it's on.
 * Renders nothing once location is allowed.
 */
export function LocationGate({
  permission,
  onRequest,
  action = "punch in",
}: {
  permission: LocationPermission;
  onRequest: () => Promise<unknown>;
  action?: string;
}) {
  const [busy, setBusy] = useState(false);
  if (permission === "granted" || permission === "unknown") return null;

  const ask = async () => {
    setBusy(true);
    try {
      await onRequest();
    } finally {
      setBusy(false);
    }
  };

  if (permission === "unsupported") {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800" role="alert">
        <div className="flex items-start gap-3">
          <MapPinOff size={20} className="mt-0.5 shrink-0" />
          <div>
            <div className="text-sm font-semibold">This browser can&apos;t share your location</div>
            <p className="mt-0.5 text-xs">Open Hitech in Chrome or Safari on your phone (or the Hitech app) to {action}.</p>
          </div>
        </div>
      </div>
    );
  }

  if (permission === "prompt") {
    return (
      <div className="rounded-xl border border-cyan-200 bg-cyan-50 p-4 text-cyan-900" role="status">
        <div className="flex items-start gap-3">
          <MapPin size={20} className="mt-0.5 shrink-0 text-brand-accent" />
          <div className="flex-1">
            <div className="text-sm font-semibold">Allow location to {action}</div>
            <p className="mt-0.5 text-xs">
              Attendance checks that you are at your work site, and your location is shared with HR only from punch-in to
              punch-out. On the next screen, tap <b>Allow</b>.
            </p>
            <button
              onClick={ask}
              disabled={busy}
              className="mt-3 flex items-center gap-2 rounded-lg bg-brand-accent px-3.5 py-2 text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-95 disabled:opacity-60"
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : <MapPin size={15} />} Allow location
            </button>
          </div>
        </div>
      </div>
    );
  }

  // denied
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800" role="alert">
      <div className="flex items-start gap-3">
        <MapPinOff size={20} className="mt-0.5 shrink-0" />
        <div className="flex-1">
          <div className="text-sm font-semibold">Location is blocked — you can&apos;t {action} yet</div>
          <p className="mt-0.5 text-xs">Your browser was told not to share location with Hitech. Turn it back on:</p>
          <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs">
            {STEPS[deviceKind()].map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <button
            onClick={ask}
            disabled={busy}
            className="mt-3 flex items-center gap-2 rounded-lg bg-red-600 px-3.5 py-2 text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-95 disabled:opacity-60"
          >
            {busy ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Try again
          </button>
        </div>
      </div>
    </div>
  );
}
