"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, Check, RotateCcw, Undo2, X } from "lucide-react";
import { Modal } from "@/components/Modal";
import { Select } from "@/components/Select";
import {
  ApiError,
  cancelAdjustment,
  decideAdjustment,
  getAllAdjustments,
  getMemberAttendance,
  getPayrollProfile,
  getShifts,
  requestAdjustment,
  reverseAdjustment,
} from "@/lib/api";
import type { AttendanceApiResponse, DayAdjustment, DayAdjustmentStatus, LeaveRequestApi, ShiftResponse } from "@/lib/api";
import { todayIST } from "@/lib/datetime";
import { useHolidayPolicies, useShifts } from "@/lib/usePayrollSetup";

/*
 * Day adjustment (AD): a member on leave works a weekly off (usually a Sunday) in its place — in the
 * same month, or the week before / after across a month end. Whoever approved the leave decides it
 * (else the reporting manager, else the payroll preparer). A weekly off still to come is SCHEDULED
 * until it is worked in full; then the leave day shows AD (covered: no loss of pay, paid leave goes
 * back to the balance) and the weekly off stays Present. The server enforces every rule; these
 * helpers only decide what to offer, so the member isn't shown a button that would be refused.
 */

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-11-22" → "Sun 22 Nov". */
export function dayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return `${WEEKDAY[dt.getDay()]} ${d} ${MONTH[m - 1]}`;
}

/** A weekly off on this shift: an every-week off day, or an alternate off ("6:2,4" = 2nd & 4th Sat). */
export function isWeeklyOff(shift: ShiftResponse | null | undefined, iso: string): boolean {
  if (!shift) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  if ((shift.weeklyOffs ?? []).includes(dow)) return true;
  const nth = Math.floor((d - 1) / 7) + 1;
  for (const part of (shift.alternateOffs ?? "").split(";")) {
    const [day, weeks] = part.split(":");
    if (day === "" || weeks == null) continue;
    if (Number(day) === dow && weeks.split(",").map(Number).includes(nth)) return true;
  }
  return false;
}

/** Statuses that hold their two days (no other request may use them). */
const LIVE: DayAdjustmentStatus[] = ["PENDING", "SCHEDULED", "APPROVED"];
/** A weekly off in another month may be at most this many days from the leave day (DayAdjustmentService). */
export const CROSS_MONTH_DAYS = 7;

/*
 * One shared copy of every adjustment for the screens that show many members at once (the daily
 * board renders a row of day actions per member): fetched once, refreshed after any change.
 * Someone who isn't a payroll preparer gets an empty list (the server refuses them).
 */
let adjCache: DayAdjustment[] | null = null;
let adjLoading: Promise<void> | null = null;
const adjListeners = new Set<() => void>();

export function refreshAdjustments() {
  adjLoading = getAllAdjustments()
    .then((list) => { adjCache = list; })
    .catch(() => { adjCache = []; })
    .finally(() => { adjLoading = null; adjListeners.forEach((fn) => fn()); });
  return adjLoading;
}

export function useAllAdjustments(): DayAdjustment[] {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    adjListeners.add(fn);
    if (adjCache === null && !adjLoading) void refreshAdjustments();
    return () => { adjListeners.delete(fn); };
  }, []);
  return adjCache ?? [];
}

/** The live adjustment (pending / scheduled / approved) using this date, as the worked day or the leave day. */
export function adjustmentOn(list: DayAdjustment[], iso: string): DayAdjustment | undefined {
  return list.find((a) => LIVE.includes(a.status) && (a.workedDate === iso || a.leaveDate === iso));
}

/**
 * Can this day be offered as the worked weekly off? A weekly off (not a holiday) that is past,
 * fully punched for the shift's full day, and not already in a live adjustment. Requests stay open
 * until the month's payroll is locked; the server refuses after that.
 */
export function canAdjustFrom(
  iso: string,
  row: AttendanceApiResponse | undefined,
  shift: ShiftResponse | null | undefined,
  holidays: Set<string>,
  list: DayAdjustment[],
  ownRequest: boolean,
): boolean {
  const today = todayIST();
  if (iso > today || !isWeeklyOff(shift, iso) || holidays.has(iso)) return false;
  if (!row || row.code !== "P" || !row.inTime || !row.outTime) return false;
  const full = shift?.fullDayHours && shift.fullDayHours > 0 ? shift.fullDayHours : 8;
  if (Number(row.workedHours ?? 0) + 1e-9 < full) return false;
  return !adjustmentOn(list, iso);
}

/** Weekdays in the month this weekly off can cover: working days marked A / L / not marked. */
export function leaveOptions(
  workedIso: string,
  byDate: Map<string, AttendanceApiResponse>,
  shift: ShiftResponse | null | undefined,
  holidays: Set<string>,
  list: DayAdjustment[],
): string[] {
  const [y, m] = workedIso.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  const out: string[] = [];
  for (let d = 1; d <= last; d++) {
    const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (isWeeklyOff(shift, iso) || holidays.has(iso) || adjustmentOn(list, iso)) continue;
    const code = byDate.get(iso)?.code ?? "NM";
    if (code === "A" || code === "L" || code === "NM" || code === "PL") out.push(iso);
  }
  return out;
}

const CODE_NAME: Record<string, string> = { A: "Absent", L: "Unpaid Leave", PL: "Paid Leave", NM: "Not marked" };

export function AdjustmentStatusPill({ status }: { status: DayAdjustmentStatus }) {
  const cfg: Record<DayAdjustmentStatus, string> = {
    PENDING: "bg-amber-50 text-amber-700",
    SCHEDULED: "bg-sky-50 text-sky-700",
    APPROVED: "bg-emerald-50 text-emerald-700",
    LAPSED: "bg-orange-50 text-orange-700",
    REJECTED: "bg-rose-50 text-rose-700",
    CANCELLED: "bg-gray-100 text-gray-500",
    REVERSED: "bg-gray-100 text-gray-500",
  };
  const label: Record<DayAdjustmentStatus, string> = {
    PENDING: "Pending", SCHEDULED: "Scheduled", APPROVED: "Adjusted", LAPSED: "Lapsed",
    REJECTED: "Rejected", CANCELLED: "Cancelled", REVERSED: "Reversed",
  };
  return <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-medium ${cfg[status]}`}>{label[status]}</span>;
}

/** Ask to adjust a worked weekly off against a weekday leave in the same month. */
export function RequestAdjustmentDialog({
  userId,
  memberName,
  workedDate,
  workedRow,
  options,
  byDate,
  onClose,
  onDone,
}: {
  /** Set when a payroll preparer raises it for someone else. */
  userId?: number;
  memberName?: string;
  workedDate: string;
  workedRow?: AttendanceApiResponse;
  options: string[];
  byDate: Map<string, AttendanceApiResponse>;
  onClose: () => void;
  onDone: (a: DayAdjustment) => void;
}) {
  const [leaveDate, setLeaveDate] = useState(options[0] ?? "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    if (!leaveDate) return;
    setBusy(true);
    setError("");
    try {
      const a = await requestAdjustment({ userId, workedDate, leaveDate, reason: reason.trim() || undefined });
      void refreshAdjustments();
      onDone(a);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to send the request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal onClose={onClose}>
      <div className="space-y-4 p-6">
        <div>
          <h3 className="text-base font-semibold text-gray-800">Request day adjustment</h3>
          <p className="mt-0.5 text-xs text-gray-500">
            {memberName ? `${memberName} · ` : ""}The weekly off worked covers one leave day in the same month.
          </p>
        </div>
        <div className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Worked on <b>{dayLabel(workedDate)}</b>
          {workedRow?.inTime && workedRow.outTime ? ` (${workedRow.inTime}–${workedRow.outTime})` : ""}
        </div>
        {options.length === 0 ? (
          <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-500">
            There is no leave day (Paid / Unpaid Leave, Absent or not marked) in this month to adjust.
          </p>
        ) : (
          <label className="block text-xs text-gray-500">
            Adjust for
            <div className="mt-1">
              <Select
                value={leaveDate}
                onChange={setLeaveDate}
                options={options.map((d) => ({ value: d, label: `${dayLabel(d)} · ${CODE_NAME[byDate.get(d)?.code ?? "NM"] ?? "Not marked"}` }))}
              />
            </div>
          </label>
        )}
        <label className="block text-xs text-gray-500">
          Reason
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            placeholder="e.g. Family function on Wednesday"
            className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-800 outline-none focus:border-cyan-500"
          />
        </label>
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
          <button
            onClick={submit}
            disabled={busy || !leaveDate}
            className="rounded-lg bg-brand-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "Sending…" : "Send request"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Started from the leave day (the AD button in a day's actions): pick the weekly off worked in the
 * SAME month that covers it. Only that month's fully punched weekly offs are offered; an
 * adjustment never reaches into the next or previous month. "Approve now" lets the payroll preparer
 * confirm it in the same step.
 */
export function AdjustLeaveDialog({
  userId,
  name,
  leaveDate,
  onClose,
  onDone,
}: {
  userId: number;
  name: string;
  leaveDate: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [rows, setRows] = useState<AttendanceApiResponse[] | null>(null);
  const [shift, setShift] = useState<ShiftResponse | null>(null);
  const all = useAllAdjustments();
  const [worked, setWorked] = useState("");
  const [reason, setReason] = useState("");
  const [approveNow, setApproveNow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [y, m] = leaveDate.split("-").map(Number);
  const from = `${y}-${String(m).padStart(2, "0")}-01`;
  const to = `${y}-${String(m).padStart(2, "0")}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;

  useEffect(() => {
    let live = true;
    Promise.all([getMemberAttendance(userId, from, to), getPayrollProfile(userId).catch(() => null), getShifts()])
      .then(([r, profile, shifts]) => {
        if (!live) return;
        setRows(r);
        setShift(shifts.find((s) => s.id === profile?.shiftId) ?? null);
      })
      .catch(() => { if (live) setRows([]); });
    return () => { live = false; };
  }, [userId, from, to]);

  const mine = useMemo(() => all.filter((a) => a.userId === userId), [all, userId]);
  const options = useMemo(() => {
    const byDate = new Map((rows ?? []).map((r) => [r.date, r]));
    const out: string[] = [];
    for (const r of rows ?? []) {
      if (canAdjustFrom(r.date, byDate.get(r.date), shift, new Set(), mine, false)) out.push(r.date);
    }
    return out.sort();
  }, [rows, shift, mine]);

  useEffect(() => {
    if (!worked && options.length) setWorked(options[0]);
  }, [options, worked]);

  async function submit() {
    if (!worked) return;
    setBusy(true);
    setError("");
    try {
      const a = await requestAdjustment({ userId, workedDate: worked, leaveDate, reason: reason.trim() || undefined });
      if (approveNow) await decideAdjustment(a.id, true, "Approved while marking attendance");
      await refreshAdjustments();
      onDone();
    } catch (err) {
      await refreshAdjustments();
      setError(err instanceof ApiError ? err.message : "Unable to save the adjustment.");
    } finally {
      setBusy(false);
    }
  }

  const monthName = `${MONTH[m - 1]} ${y}`;
  return (
    <Modal onClose={onClose}>
      <div className="space-y-4 p-6">
        <div>
          <h3 className="text-base font-semibold text-gray-800">Adjust leave (AD)</h3>
          <p className="mt-0.5 text-xs text-gray-500">
            {name} · covers <b>{dayLabel(leaveDate)}</b> with a weekly off worked in {monthName}. Only this month&apos;s days count.
          </p>
        </div>
        {rows === null ? (
          <p className="text-sm text-gray-400">Loading…</p>
        ) : options.length === 0 ? (
          <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-500">
            No weekly off in {monthName} has a full-day punch that isn&apos;t already adjusted, so there is nothing to adjust this leave with.
          </p>
        ) : (
          <label className="block text-xs text-gray-500">
            Weekly off worked
            <div className="mt-1">
              <Select
                value={worked}
                onChange={setWorked}
                options={options.map((d) => {
                  const r = (rows ?? []).find((x) => x.date === d);
                  return { value: d, label: `${dayLabel(d)} · ${r?.inTime ?? ""}–${r?.outTime ?? ""}` };
                })}
              />
            </div>
          </label>
        )}
        <label className="block text-xs text-gray-500">
          Reason
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-800 outline-none focus:border-cyan-500"
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={approveNow} onChange={(e) => setApproveNow(e.target.checked)} />
          Approve now (otherwise it waits on the Attendance page)
        </label>
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
          <button
            onClick={submit}
            disabled={busy || !worked}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy ? "Saving…" : approveNow ? "Adjust" : "Send for approval"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** An approved or pending adjustment on this leave day: what it is, and Reverse / Approve. */
export function AdjustmentInfoDialog({ a, onClose, onDone }: { a: DayAdjustment; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState("");
  return (
    <Modal onClose={onClose} guardOnClose={false}>
      <div className="space-y-3 p-6">
        <h3 className="text-base font-semibold text-gray-800">Day adjustment</h3>
        <p className="text-sm text-gray-600">
          {a.memberName} worked <b>{dayLabel(a.workedDate)}</b> (weekly off) to cover <b>{dayLabel(a.leaveDate)}</b>.
        </p>
        <div className="rounded-xl border border-gray-100">
          <AdjustmentRow
            a={a}
            onError={setError}
            onChanged={async () => { await refreshAdjustments(); onDone(); }}
          />
        </div>
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}
      </div>
    </Modal>
  );
}

/** One adjustment as a row: the pair, reason, status and whatever the caller may do with it. */
export function AdjustmentRow({
  a,
  showMember,
  onChanged,
  onError,
}: {
  a: DayAdjustment;
  showMember?: boolean;
  onChanged: (a: DayAdjustment) => void;
  onError: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  async function run(fn: () => Promise<DayAdjustment>) {
    setBusy(true);
    onError("");
    try {
      const next = await fn();
      void refreshAdjustments();
      onChanged(next);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
      <div className="min-w-0 flex-1">
        {showMember && <span className="mr-2 font-medium text-gray-800">{a.memberName}</span>}
        <span className="text-gray-700">
          {a.status === "APPROVED" || a.workedDate < todayIST() ? "Worked" : "Work"} <b>{dayLabel(a.workedDate)}</b> → <span className="rounded bg-indigo-50 px-1 font-semibold text-indigo-700">AD</span> <b>{dayLabel(a.leaveDate)}</b>
        </span>
        {a.reason && <span className="ml-2 text-xs text-gray-500">“{a.reason}”</span>}
        {a.status === "PENDING" && (
          <div className="text-xs text-gray-400">
            {a.approval?.status === "PENDING"
              ? `Leave approval chain · step ${a.approval.currentLevel} of ${a.approval.totalLevels} · waiting on ${a.approval.awaitingRoleNames || "the next approver"}`
              : `Waiting for ${a.assignedApproverName ?? "the payroll preparer"}`}
          </div>
        )}
        {a.status === "SCHEDULED" && (
          <div className="text-xs text-sky-700">
            Approved{a.approverName ? ` by ${a.approverName}` : ""} · work a full day on {dayLabel(a.workedDate)} and {dayLabel(a.leaveDate)} counts as worked
          </div>
        )}
        {(a.approverName || a.decisionNote) && a.status !== "PENDING" && a.status !== "SCHEDULED" && (
          <div className="text-xs text-gray-400">
            {a.approverName ? `${a.status === "REVERSED" ? "Reversed" : "Decided"} by ${a.approverName}` : ""}
            {a.approverName && a.decisionNote ? " · " : ""}
            {a.decisionNote ?? ""}
          </div>
        )}
      </div>
      <AdjustmentStatusPill status={a.status} />
      {a.canDecide && a.status === "PENDING" && (
        <>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note (optional)"
            className="w-36 rounded-lg border border-gray-200 px-2 py-1 text-xs outline-none focus:border-cyan-500"
          />
          <button disabled={busy} onClick={() => run(() => decideAdjustment(a.id, true, note))} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
            <Check size={13} /> Approve
          </button>
          <button disabled={busy} onClick={() => run(() => decideAdjustment(a.id, false, note))} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50">
            <X size={13} /> Reject
          </button>
        </>
      )}
      {a.canDecide && a.status === "APPROVED" && (
        <button
          disabled={busy}
          onClick={() => window.confirm(`Reverse this adjustment? ${dayLabel(a.leaveDate)} goes back to its old mark.`) && run(() => reverseAdjustment(a.id))}
          className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
        >
          <Undo2 size={13} /> Reverse
        </button>
      )}
      {(a.canCancel ?? (!a.canDecide && a.status === "PENDING")) && !(a.canDecide && a.status === "PENDING") && (
        <button disabled={busy} onClick={() => run(() => cancelAdjustment(a.id))} className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50">
          <RotateCcw size={13} /> Cancel
        </button>
      )}
    </div>
  );
}

/**
 * The payroll preparer's queue on the Attendance page: pending requests to decide, with the decided
 * ones a click away. Renders nothing for someone who can't see adjustments, or when there are none.
 */
export function DayAdjustmentsPanel({ onChanged }: { onChanged?: () => void }) {
  const [items, setItems] = useState<DayAdjustment[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    getAllAdjustments().then(setItems).catch(() => setItems(null));
  }, []);
  // Stay in step with changes made from a day's AD button.
  useEffect(() => {
    adjListeners.add(load);
    return () => { adjListeners.delete(load); };
  }, [load]);
  useEffect(load, [load]);

  const pending = useMemo(() => (items ?? []).filter((a) => a.status === "PENDING"), [items]);
  const shown = showAll ? items ?? [] : pending;
  if (!items || items.length === 0) return null;

  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/40">
      <div className="flex flex-wrap items-center gap-2 border-b border-indigo-100 px-4 py-2 text-sm font-semibold text-indigo-800">
        <CalendarClock size={15} />
        {pending.length > 0 ? `${pending.length} day adjustment${pending.length === 1 ? "" : "s"} waiting for approval` : "Day adjustments"}
        <button onClick={() => setShowAll((v) => !v)} className="ml-auto text-xs font-medium text-indigo-600 hover:underline">
          {showAll ? "Show pending only" : `Show all (${items.length})`}
        </button>
      </div>
      {error && <div className="px-4 pt-2 text-xs text-rose-600">{error}</div>}
      {shown.length === 0 ? (
        <p className="px-4 py-3 text-xs text-gray-500">Nothing waiting for a decision.</p>
      ) : (
        <div className="divide-y divide-indigo-100">
          {shown.map((a) => (
            <AdjustmentRow
              key={a.id}
              a={a}
              showMember
              onError={setError}
              onChanged={(next) => {
                setItems((all) => (all ?? []).map((x) => (x.id === next.id ? next : x)));
                void refreshAdjustments();
                onChanged?.();
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ---- Started from an approved leave (My Leave) ----

/** "2026-12-31" + 3 → "2027-01-03" (calendar arithmetic, no time zone). */
function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}
function monthStart(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}
function monthEnd(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  return `${iso.slice(0, 7)}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
}
function daysApart(a: string, b: string): number {
  return Math.abs(Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000));
}

/** A weekly off already behind us counts only when it was worked in full (punch approved). */
function workedInFull(row: AttendanceApiResponse | undefined, shift: ShiftResponse | null): boolean {
  if (!row || row.code !== "P" || !row.inTime || !row.outTime || row.punchStatus === "PENDING") return false;
  const full = shift?.fullDayHours && shift.fullDayHours > 0 ? shift.fullDayHours : 8;
  return Number(row.workedHours ?? 0) + 1e-9 >= full;
}

/** An approved, full-day leave with at least one day that could still be adjusted. */
export function adjustableLeave(r: LeaveRequestApi): boolean {
  return r.status === "APPROVED" && !r.halfDay;
}

/**
 * Pick a day of an approved leave and the weekly off to work in its place: any weekly off in that
 * month, or one within a week of the leave day (before or after) across a month end. Past weekly
 * offs are offered only when worked in full; upcoming ones are approved now and applied once worked.
 */
export function AdjustWithSundayDialog({
  userId,
  leaves,
  initialLeaveId,
  adjustments,
  onClose,
  onDone,
}: {
  userId: number;
  /** The member's approved, full-day leaves. */
  leaves: LeaveRequestApi[];
  initialLeaveId?: number;
  /** The member's own adjustments, to skip days already used. */
  adjustments: DayAdjustment[];
  onClose: () => void;
  onDone: (a: DayAdjustment) => void;
}) {
  const { shifts } = useShifts();
  const { holidayPolicies } = useHolidayPolicies();
  const [profile, setProfile] = useState<{ shiftId: number | null; holidayPolicyId: number | null } | null>(null);
  // Attendance for the range around the chosen leave, tagged with the range it was loaded for.
  const [loaded, setLoaded] = useState<{ range: string; rows: AttendanceApiResponse[] } | null>(null);
  const [leaveId, setLeaveId] = useState<number>(initialLeaveId ?? leaves[0]?.id ?? 0);
  const [pickedLeaveDate, setLeaveDate] = useState("");
  const [pickedWorked, setWorked] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const today = todayIST();

  const leave = leaves.find((l) => l.id === leaveId) ?? null;
  const rangeFrom = leave ? addDays(monthStart(leave.fromDate), -CROSS_MONTH_DAYS) : "";
  const rangeTo = leave ? addDays(monthEnd(leave.toDate), CROSS_MONTH_DAYS) : "";
  const range = `${rangeFrom}|${rangeTo}`;
  const rows = loaded?.range === range ? loaded.rows : null;

  useEffect(() => {
    getPayrollProfile(userId)
      .then((p) => setProfile({ shiftId: p.shiftId ?? null, holidayPolicyId: p.holidayPolicyId ?? null }))
      .catch(() => setProfile({ shiftId: null, holidayPolicyId: null }));
  }, [userId]);
  useEffect(() => {
    if (!rangeFrom || !rangeTo) return;
    let live = true;
    getMemberAttendance(userId, rangeFrom, rangeTo)
      .then((r) => { if (live) setLoaded({ range: `${rangeFrom}|${rangeTo}`, rows: r }); })
      .catch(() => { if (live) setLoaded({ range: `${rangeFrom}|${rangeTo}`, rows: [] }); });
    return () => { live = false; };
  }, [userId, rangeFrom, rangeTo]);

  const shift = shifts.find((x) => x.id === profile?.shiftId) ?? null;
  // Holidays of the member's calendar, in every year it covers (a month end may cross into the next).
  const holidays = useMemo(() => {
    const assigned = holidayPolicies.find((p) => p.id === profile?.holidayPolicyId);
    const out = new Set<string>();
    if (!assigned) return out;
    for (const p of holidayPolicies) {
      if (p.name !== assigned.name) continue;
      for (const h of p.holidays) if (h.type !== "OPTIONAL") out.add(h.date);
    }
    return out;
  }, [holidayPolicies, profile?.holidayPolicyId]);
  const byDate = useMemo(() => new Map((rows ?? []).map((r) => [r.date, r])), [rows]);

  // Days of the leave that can be covered: working days, not already adjusted.
  const leaveDays = useMemo(() => {
    if (!leave || !rows) return [];
    const out: string[] = [];
    for (let d = leave.fromDate; d <= leave.toDate; d = addDays(d, 1)) {
      if (isWeeklyOff(shift, d) || holidays.has(d) || adjustmentOn(adjustments, d)) continue;
      const code = byDate.get(d)?.code ?? "NM";
      if (code === "A" || code === "L" || code === "PL" || code === "NM") out.push(d);
    }
    return out;
  }, [leave, rows, shift, holidays, adjustments, byDate]);

  // The picked day while it is still on offer, else the first one.
  const leaveDate = leaveDays.includes(pickedLeaveDate) ? pickedLeaveDate : leaveDays[0] ?? "";

  // Weekly offs that may cover the chosen leave day.
  const sundays = useMemo(() => {
    if (!leaveDate || !rows) return [] as { date: string; label: string }[];
    const from = [monthStart(leaveDate), addDays(leaveDate, -CROSS_MONTH_DAYS)].sort()[0];
    const to = [monthEnd(leaveDate), addDays(leaveDate, CROSS_MONTH_DAYS)].sort()[1];
    const out: { date: string; label: string }[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const sameMonth = d.slice(0, 7) === leaveDate.slice(0, 7);
      if (!sameMonth && daysApart(d, leaveDate) > CROSS_MONTH_DAYS) continue;
      if (!isWeeklyOff(shift, d) || holidays.has(d) || adjustmentOn(adjustments, d)) continue;
      const where = sameMonth ? "" : d < leaveDate ? " · week before" : " · week after";
      if (d < today) {
        const r = byDate.get(d);
        if (!workedInFull(r, shift)) continue;
        out.push({ date: d, label: `${dayLabel(d)} · worked ${r?.inTime}–${r?.outTime}${where}` });
      } else {
        out.push({ date: d, label: `${dayLabel(d)} · ${d === today ? "today" : "upcoming"}${where}` });
      }
    }
    // Nearest to the leave day first.
    return out.sort((a, b) => daysApart(a.date, leaveDate) - daysApart(b.date, leaveDate) || a.date.localeCompare(b.date));
  }, [leaveDate, rows, shift, holidays, adjustments, byDate, today]);

  const worked = sundays.some((x) => x.date === pickedWorked) ? pickedWorked : sundays[0]?.date ?? "";

  async function submit() {
    if (!leave || !leaveDate || !worked) return;
    setBusy(true);
    setError("");
    try {
      const a = await requestAdjustment({ workedDate: worked, leaveDate, reason: reason.trim() || undefined, leaveRequestId: leave.id });
      void refreshAdjustments();
      onDone(a);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to send the request.");
    } finally {
      setBusy(false);
    }
  }

  const leaveCode = byDate.get(leaveDate)?.code ?? "NM";
  const loading = rows === null || profile === null;
  return (
    <Modal onClose={onClose}>
      <div className="space-y-4 p-6">
        <div>
          <h3 className="text-base font-semibold text-gray-800">Adjust leave with a Sunday</h3>
          <p className="mt-0.5 text-xs text-gray-500">
            Work a weekly off instead of a leave day. Any weekly off in the same month, or the week before / after when the
            month ends in between.
          </p>
        </div>
        {leaves.length === 0 ? (
          <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-500">
            You have no approved full-day leave to adjust. Apply for leave first; once it is approved you can cover it with a
            Sunday.
          </p>
        ) : (
          <>
            <label className="block text-xs text-gray-500">
              Leave
              <div className="mt-1">
                <Select
                  value={String(leaveId)}
                  onChange={(v) => setLeaveId(Number(v))}
                  options={leaves.map((l) => ({
                    value: String(l.id),
                    label: `${l.leaveTypeName} · ${l.fromDate === l.toDate ? dayLabel(l.fromDate) : `${dayLabel(l.fromDate)} – ${dayLabel(l.toDate)}`}`,
                  }))}
                />
              </div>
            </label>
            {loading ? (
              <p className="text-sm text-gray-400">Loading…</p>
            ) : !shift ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">
                You have no shift assigned, so there is no weekly off to work. Ask HR to set your shift.
              </p>
            ) : leaveDays.length === 0 ? (
              <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-500">Every working day of this leave is already adjusted.</p>
            ) : (
              <>
                <label className="block text-xs text-gray-500">
                  Leave day to cover
                  <div className="mt-1">
                    <Select
                      value={leaveDate}
                      onChange={setLeaveDate}
                      options={leaveDays.map((d) => ({ value: d, label: `${dayLabel(d)} · ${CODE_NAME[byDate.get(d)?.code ?? "NM"] ?? "Not marked"}` }))}
                    />
                  </div>
                </label>
                {sundays.length === 0 ? (
                  <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-500">
                    No weekly off is free for {dayLabel(leaveDate)}: past ones need a full day punched, and each can cover only one
                    leave day.
                  </p>
                ) : (
                  <label className="block text-xs text-gray-500">
                    Weekly off to work
                    <div className="mt-1">
                      <Select value={worked} onChange={setWorked} options={sundays.map((x) => ({ value: x.date, label: x.label }))} />
                    </div>
                  </label>
                )}
                {worked && (
                  <div className="rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-800">
                    {worked >= today ? (
                      <>Once approved, work a full day on <b>{dayLabel(worked)}</b>; then <b>{dayLabel(leaveDate)}</b> counts as a working day.</>
                    ) : (
                      <>Once approved, <b>{dayLabel(leaveDate)}</b> counts as a working day straight away.</>
                    )}
                    {leaveCode === "PL" && <> The paid leave day goes back to your balance.</>}
                    {leaveCode === "L" && <> It is no longer loss of pay.</>}
                  </div>
                )}
              </>
            )}
            <label className="block text-xs text-gray-500">
              Reason
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={2}
                placeholder="e.g. Will cover the site work on Sunday"
                className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-800 outline-none focus:border-cyan-500"
              />
            </label>
            <p className="text-xs text-gray-500">
              Goes to <b>{leave?.approverName || "your reporting manager"}</b>
              {leave?.approverName ? ", who approved this leave." : "."}
            </p>
          </>
        )}
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
          <button
            onClick={submit}
            disabled={busy || !leaveDate || !worked}
            className="rounded-lg bg-brand-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "Sending…" : "Send request"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
