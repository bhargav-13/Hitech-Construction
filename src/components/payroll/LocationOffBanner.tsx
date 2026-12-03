"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MapPinOff } from "lucide-react";
import { useWebTracking } from "@/components/WebLocationReporter";

/**
 * A red bar across every page while someone is punched in but their location stopped reaching
 * the server — blocked for the site, or GPS switched off. Tracking is part of the shift, so it
 * stays in view until it is fixed. The Punch screen has its own card with the steps, so the bar
 * isn't repeated there.
 */
export function LocationOffBanner() {
  const { onShift, state, retry } = useWebTracking();
  const pathname = usePathname();
  if (!onShift || (state !== "denied" && state !== "unavailable")) return null;
  if (pathname?.startsWith("/punch")) return null;

  return (
    <div
      role="alert"
      className="fixed inset-x-0 top-0 z-[60] flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-red-600 px-4 py-2 text-center text-sm text-white shadow"
    >
      <MapPinOff size={16} className="shrink-0" />
      <span className="font-semibold">
        {state === "denied" ? "Location is blocked" : "Location (GPS) is off"} — your attendance tracking has stopped.
      </span>
      <span className="flex items-center gap-2">
        <button onClick={retry} className="rounded-md bg-white/20 px-2.5 py-0.5 text-xs font-semibold hover:bg-white/30">
          Try again
        </button>
        <Link href="/punch" className="rounded-md bg-white px-2.5 py-0.5 text-xs font-semibold text-red-700 hover:bg-red-50">
          How to fix
        </Link>
      </span>
    </div>
  );
}
