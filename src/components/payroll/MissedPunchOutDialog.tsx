"use client";

import { useState } from "react";
import { Modal } from "@/components/Modal";
import { Spinner } from "@/components/Spinner";
import { ApiError } from "@/lib/api";
import type { MissedPunchOutBody, OpenPunchApi } from "@/lib/api";
import { requestCoords } from "@/lib/useLocationPermission";
import { Info } from "lucide-react";

/** "Mon 14 Dec" from "2026-12-14". */
export function shortDay(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

export function time12(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}

/**
 * Close a day the member punched in on and forgot to punch out. They give the time they left —
 * no later than the shift end, because a missed punch-out never counts overtime — and a reason.
 * The punch goes to the approval queue; the GPS fix is attached when the phone gives one, but the
 * member doesn't have to be on site.
 */
export function MissedPunchOutDialog({
  open,
  onSubmit,
  onClose,
}: {
  open: OpenPunchApi;
  onSubmit: (body: MissedPunchOutBody) => Promise<unknown>;
  onClose: () => void;
}) {
  const [outTime, setOutTime] = useState(open.maxOutTime);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const day = shortDay(open.date);

  async function submit() {
    if (!outTime) { setError("Pick the time you left."); return; }
    if (outTime <= open.inTime) { setError(`The time you left must be after your punch-in at ${time12(open.inTime)}.`); return; }
    if (outTime > open.maxOutTime) { setError(`The time you left can't be after ${time12(open.maxOutTime)} (your shift end).`); return; }
    if (!reason.trim()) { setError("Add a short reason."); return; }
    setBusy(true);
    setError("");
    try {
      // Location is helpful context for the approver but not required — they may be at home now.
      const fix = await requestCoords().catch(() => null);
      await onSubmit({
        date: open.date,
        outTime,
        reason: reason.trim(),
        lat: fix?.ok ? fix.lat : null,
        lng: fix?.ok ? fix.lng : null,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save the punch-out. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <Modal onClose={onClose}>
      <div className="border-b border-gray-100 px-5 py-4 pr-12">
        <h3 className="text-base font-semibold text-gray-800">Punch out for {day}</h3>
        <p className="mt-0.5 text-xs text-gray-500">You punched in at {time12(open.inTime)} and didn&apos;t punch out.</p>
      </div>
      <div className="space-y-4 px-5 py-4">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-600">What time did you leave?</span>
          <input
            type="time"
            value={outTime}
            min={open.inTime}
            max={open.maxOutTime}
            onChange={(e) => setOutTime(e.target.value)}
            className="input w-40"
          />
          <span className="mt-1 block text-[11px] text-gray-400">Latest allowed: {time12(open.maxOutTime)} (your shift end)</span>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-600">Reason</span>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value.slice(0, 200))}
            rows={2}
            placeholder="e.g. Phone battery died, forgot to punch out"
            className="input w-full"
          />
        </label>
        <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <Info size={14} className="mt-0.5 shrink-0" />
          <span>Overtime isn&apos;t counted for a missed punch-out. The day counts at most a normal shift day, and it goes to your admin for approval.</span>
        </div>
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}
      </div>
      <div className="flex justify-end gap-2 border-t border-gray-100 px-5 py-3">
        <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium text-gray-500 hover:text-gray-800">Cancel</button>
        <button onClick={submit} disabled={busy} className="flex items-center gap-1.5 rounded-lg bg-rose-500 px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
          {busy && <Spinner size={14} />} Punch out for {day}
        </button>
      </div>
    </Modal>
  );
}
