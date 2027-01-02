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
import type { SelectOption } from "@/components/Select";
import type { AttendanceApiResponse, DayAdjustment, DayAdjustmentStatus, LeaveRequestApi, ShiftResponse } from "@/lib/api";
import { todayIST } from "@/lib/datetime";
import { useHolidayPolicies, useShifts } from "@/lib/usePayrollSetup";

/*
 * Day adjustment (AD): a member on leave works a weekly off (usually a Sunday) in its place — any
 * weekly off, in any week or month. Whoever approved the leave decides it (else the reporting
 * manager, else the payroll preparer). A weekly off still to come is SCHEDULED until it is worked;
 * then the leave day shows AD (covered: no loss of pay, paid leave goes back to the balance).
 *
 * Half-day adjustment: a weekday Half Day joined with half a day worked on a weekly off also
 * becomes AD (a full working day). A weekly off worked in full covers one leave day or two half
 * days; one worked only for the half-day hours covers one half day. The server enforces every rule;
 * these helpers only decide what to offer, so the member isn't shown a button that would be refused.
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

/** Statuses that hold their days (the leave day can't be asked for twice; the weekly off fills up). */
const LIVE: DayAdjustmentStatus[] = ["PENDING", "SCHEDULED", "APPROVED"];
/** How far around a leave day the pickers look for weekly offs (the server allows any). */
const PICK_RANGE_DAYS = 92;

function shiftHours(shift: ShiftResponse | null | undefined): { full: number; half: number } {
  const full = shift?.fullDayHours && shift.fullDayHours > 0 ? shift.fullDayHours : 8;
  const half = shift?.halfDayHours && shift.halfDayHours > 0 ? shift.halfDayHours : full / 2;
  return { full, half };
}

/** How much of a weekly off live adjustments already take: 1 per full one, ½ per half-day one. */
export function weeklyOffUsed(list: DayAdjustment[], iso: string): number {
  return list.filter((a) => LIVE.includes(a.status) && a.workedDate === iso).reduce((s, a) => s + (a.halfDay ? 0.5 : 1), 0);
}

/**
 * What a weekly off already worked can still cover: 1 (worked the full-day hours, unused), ½
 * (worked only the half-day hours, or a full one with one half day taken) or 0.
 */
export function weeklyOffLeft(
  row: AttendanceApiResponse | undefined,
  shift: ShiftResponse | null | undefined,
  list: DayAdjustment[],
  iso: string,
): number {
  if (!row || (row.code !== "P" && row.code !== "HD") || !row.inTime || !row.outTime || row.punchStatus === "PENDING") return 0;
  const { full, half } = shiftHours(shift);
  const h = Number(row.workedHours ?? 0) + 1e-9;
  const cap = row.code === "P" && h >= full ? 1 : h >= half ? 0.5 : 0;
  return Math.max(0, cap - weeklyOffUsed(list, iso));
}

/**
 * Why a weekly off that was worked can't cover a leave day needing {@code need} (½ or 1), in a few
 * words for the picker. Null when it can, or when it simply wasn't worked (nothing to explain).
 */
export function whyNotUsable(
  row: AttendanceApiResponse | undefined,
  shift: ShiftResponse | null | undefined,
  list: DayAdjustment[],
  iso: string,
  need: number,
): string | null {
  if (!row || (row.code !== "P" && row.code !== "HD")) return null;
  if (weeklyOffLeft(row, shift, list, iso) + 1e-9 >= need) return null;
  if (!row.inTime || !row.outTime) return row.inTime ? "punch out missing" : "no punches";
  if (row.punchStatus === "PENDING") return "punch waiting for approval";
  const { full, half } = shiftHours(shift);
  const h = Number(row.workedHours ?? 0);
  if (h + 1e-9 < half) return `only ${h}h worked, needs ${half}h`;
  const used = weeklyOffUsed(list, iso);
  if (used > 0) return need < 1 || used >= 1 ? "already used" : "half already used";
  return h + 1e-9 < full ? `only ${h}h worked, a full day needs ${full}h` : "marked Half Day, a full day is needed";
}

/** 0 = same month as the leave day, 1 = a past month, 2 = a later one. */
export function monthRank(iso: string, leaveDate: string): number {
  const a = iso.slice(0, 7);
  const b = leaveDate.slice(0, 7);
  return a === b ? 0 : a < b ? 1 : 2;
}

/** Weekly offs of the leave day's own month first, then past months, then later ones; nearest first in each. */
export function compareWeeklyOffs(a: string, b: string, leaveDate: string): number {
  return (
    monthRank(a, leaveDate) - monthRank(b, leaveDate) ||
    daysApart(a, leaveDate) - daysApart(b, leaveDate) ||
    a.localeCompare(b)
  );
}

/** Picker rows under "This month" / "Past months" / "Later months" headings. {@code rows} must be sorted. */
function groupByMonth(rows: SelectOption[], leaveDate: string): SelectOption[] {
  const titles = [`This month (${MONTH[Number(leaveDate.slice(5, 7)) - 1]})`, "Past months", "Later months"];
  const out: SelectOption[] = [];
  let last = -1;
  for (const o of rows) {
    const rank = monthRank(o.value, leaveDate);
    if (rank !== last) out.push({ value: `__h${rank}`, label: titles[rank], header: true });
    last = rank;
    out.push(o);
  }
  return out;
}

/** A Half Day whose other half is paid leave already counts as a full day (AttendanceService). */
export function halfDayPaidOtherHalf(row: AttendanceApiResponse | undefined): boolean {
  const l = row?.halfDayLeave ?? "";
  return l.trim() !== "" && !l.toLowerCase().includes("unpaid") && l.toUpperCase() !== "OTHER";
}

/** A weekday Half Day that can still be made whole with half a weekly off. */
export function halfDayAdjustable(row: AttendanceApiResponse | undefined): boolean {
  return row?.code === "HD" && !halfDayPaidOtherHalf(row);
}

/** What the leave day needs from a weekly off: ½ for a Half Day, a whole day otherwise. */
export function adjustNeed(row: AttendanceApiResponse | undefined): number {
  return row?.code === "HD" ? 0.5 : 1;
}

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
 * Can this day be offered as the worked weekly off? A weekly off (not a holiday) that is past and
 * still has at least {@code need} of it to give (½ by default: enough for a Half Day). Requests stay
 * open until the month's payroll is locked; the server refuses after that.
 */
export function canAdjustFrom(
  iso: string,
  row: AttendanceApiResponse | undefined,
  shift: ShiftResponse | null | undefined,
  holidays: Set<string>,
  list: DayAdjustment[],
  _ownRequest: boolean,
  need = 0.5,
): boolean {
  const today = todayIST();
  if (iso > today || !isWeeklyOff(shift, iso) || holidays.has(iso)) return false;
  return weeklyOffLeft(row, shift, list, iso) + 1e-9 >= need;
}

/** The live adjustment asking for this leave day, if any. */
function leaveTaken(list: DayAdjustment[], iso: string): boolean {
  return list.some((a) => LIVE.includes(a.status) && a.leaveDate === iso);
}

/**
 * Weekdays in the month this weekly off can cover: Half Days when at least half of it is left, and
 * leave / Absent / not-marked days when all of it is.
 */
export function leaveOptions(
  workedIso: string,
  byDate: Map<string, AttendanceApiResponse>,
  shift: ShiftResponse | null | undefined,
  holidays: Set<string>,
  list: DayAdjustment[],
): string[] {
  const [y, m] = workedIso.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  const left = weeklyOffLeft(byDate.get(workedIso), shift, list, workedIso);
  const out: string[] = [];
  for (let d = 1; d <= last; d++) {
    const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (isWeeklyOff(shift, iso) || holidays.has(iso) || leaveTaken(list, iso)) continue;
    const row = byDate.get(iso);
    const code = row?.code ?? "NM";
    if (halfDayAdjustable(row) && left >= 0.5) out.push(iso);
    else if ((code === "A" || code === "L" || code === "NM" || code === "PL") && left >= 1) out.push(iso);
  }
  return out;
}

const CODE_NAME: Record<string, string> = { A: "Absent", L: "Unpaid Leave", PL: "Paid Leave", NM: "Not marked", HD: "Half Day · other half" };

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
            {memberName ? `${memberName} · ` : ""}The weekly off worked covers one leave day, or makes a Half Day a full day.
          </p>
        </div>
        <div className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Worked on <b>{dayLabel(workedDate)}</b>
          {workedRow?.inTime && workedRow.outTime ? ` (${workedRow.inTime}–${workedRow.outTime})` : ""}
        </div>
        {options.length === 0 ? (
          <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-500">
            There is no leave day (Paid / Unpaid Leave, Absent, not marked) or Half Day in this month that what&apos;s left of this
            weekly off can cover.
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
 * Started from the leave day (the AD button in a day's actions): pick the weekly off worked that
 * covers it. The leave day's own month comes first and is the only one picked by default; past months
 * are listed after it. A weekly off of this month that was worked but can't be used is shown with the
 * reason. A Half Day needs half a weekly off, any other leave day a whole one. "Approve now" lets the payroll preparer confirm it in the
 * same step.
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
  const [picked, setPicked] = useState("");
  const [reason, setReason] = useState("");
  const [approveNow, setApproveNow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const today = todayIST();
  // Weekly offs already worked, a few months either side of the leave day (the server allows any).
  const from = addDays(monthStart(leaveDate), -PICK_RANGE_DAYS);
  const to = [monthEnd(leaveDate), today].sort()[1];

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
  const leaveRow = (rows ?? []).find((r) => r.date === leaveDate);
  const need = adjustNeed(leaveRow);
  const options = useMemo(() => {
    const byDate = new Map((rows ?? []).map((r) => [r.date, r]));
    const out: string[] = [];
    for (const r of rows ?? []) {
      if (canAdjustFrom(r.date, byDate.get(r.date), shift, new Set(), mine, false, need)) out.push(r.date);
    }
    return out.sort((a, b) => compareWeeklyOffs(a, b, leaveDate));
  }, [rows, shift, mine, need, leaveDate]);
  // This month's weekly offs that were worked but can't be used, with the reason.
  const blocked = useMemo(() => {
    const out: { date: string; why: string }[] = [];
    for (const r of rows ?? []) {
      if (r.date > today || monthRank(r.date, leaveDate) !== 0 || !isWeeklyOff(shift, r.date)) continue;
      const why = whyNotUsable(r, shift, mine, r.date, need);
      if (why) out.push({ date: r.date, why });
    }
    return out;
  }, [rows, shift, mine, need, leaveDate, today]);

  // Only this month's weekly off is picked by itself; one from another month is the user's own choice.
  const worked = picked || (options[0] && monthRank(options[0], leaveDate) === 0 ? options[0] : "");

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

  const half = need < 1;
  return (
    <Modal onClose={onClose}>
      <div className="space-y-4 p-6">
        <div>
          <h3 className="text-base font-semibold text-gray-800">{half ? "Complete half day (AD)" : "Adjust leave (AD)"}</h3>
          <p className="mt-0.5 text-xs text-gray-500">
            {name} ·{" "}
            {half ? (
              <>
                <b>{dayLabel(leaveDate)}</b> is a Half Day. Half a day worked on a weekly off makes it a full working day if
                there is a punch on it too; with no punch that day it counts as ½.
              </>
            ) : (
              <>
                covers <b>{dayLabel(leaveDate)}</b> with a weekly off worked in full.
              </>
            )}{" "}
            This month&apos;s weekly offs come first, then past months.
          </p>
        </div>
        {rows === null ? (
          <p className="text-sm text-gray-400">Loading…</p>
        ) : options.length === 0 && blocked.length === 0 ? (
          <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-500">
            No weekly off in the last few months has {half ? "half a day" : "a full day"} of work left that isn&apos;t already
            adjusted, so there is nothing to {half ? "complete this half day" : "adjust this leave"} with.
          </p>
        ) : (
          <label className="block text-xs text-gray-500">
            Weekly off worked
            <div className="mt-1">
              <Select
                value={worked}
                onChange={setPicked}
                placeholder="Choose a weekly off"
                options={groupByMonth(
                  [
                    ...options.map((d) => {
                      const r = (rows ?? []).find((x) => x.date === d);
                      const left = weeklyOffLeft(r, shift, mine, d);
                      return {
                        value: d,
                        label: `${dayLabel(d)} · ${r?.inTime ?? ""}–${r?.outTime ?? ""} · ${left >= 1 ? "full day free" : "half day free"}`,
                      };
                    }),
                    ...blocked.map((b) => ({ value: b.date, label: `${dayLabel(b.date)} · ${b.why}`, disabled: true })),
                  ].sort((a, b) => compareWeeklyOffs(a.value, b.value, leaveDate)),
                  leaveDate,
                )}
              />
            </div>
          </label>
        )}
        {blocked.length > 0 && (
          <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {blocked.map((b) => (
              <p key={b.date}>
                <b>{dayLabel(b.date)}</b> can&apos;t be used: {b.why}.
              </p>
            ))}
          </div>
        )}
        {worked && monthRank(worked, leaveDate) === 1 && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <b>{dayLabel(worked)}</b> is in a past month. If that month&apos;s payroll is already done, its work has been paid
            there and would be paid again here.
          </p>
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
          {a.halfDay ? (
            <>
              {a.memberName}&apos;s half day on <b>{dayLabel(a.leaveDate)}</b> is completed with half a day worked on <b>{dayLabel(a.workedDate)}</b> (weekly off).
            </>
          ) : (
            <>
              {a.memberName} worked <b>{dayLabel(a.workedDate)}</b> (weekly off) to cover <b>{dayLabel(a.leaveDate)}</b>.
            </>
          )}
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
        {a.halfDay && (
          <span title="Half-day adjustment: half of the weekly off completes this Half Day" className="ml-2 rounded bg-amber-50 px-1.5 text-xs font-semibold text-amber-700">
            ½ + ½
          </span>
        )}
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
            Approved{a.approverName ? ` by ${a.approverName}` : ""} · work {a.halfDay ? "at least half a day" : "a full day"} on {dayLabel(a.workedDate)} and {dayLabel(a.leaveDate)} counts as a {a.halfDay ? "full working day (½ if it has no punch of its own)" : "full working day"}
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


/** An approved, full-day leave with at least one day that could still be adjusted. */
export function adjustableLeave(r: LeaveRequestApi): boolean {
  return r.status === "APPROVED" && !r.halfDay;
}

/**
 * Pick a day of an approved leave and the weekly off to work in its place: the leave day's own month
 * first (the only one picked by default), then past months, then later ones. Past weekly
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
  const rangeFrom = leave ? addDays(monthStart(leave.fromDate), -PICK_RANGE_DAYS) : "";
  const rangeTo = leave ? addDays(monthEnd(leave.toDate), PICK_RANGE_DAYS) : "";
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
      if (isWeeklyOff(shift, d) || holidays.has(d) || leaveTaken(adjustments, d)) continue;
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
    const out: { date: string; label: string }[] = [];
    for (let d = rangeFrom; d <= rangeTo; d = addDays(d, 1)) {
      if (!isWeeklyOff(shift, d) || holidays.has(d)) continue;
      const where = d.slice(0, 7) === leaveDate.slice(0, 7) ? "" : ` · ${MONTH[Number(d.slice(5, 7)) - 1]}`;
      if (d < today) {
        const r = byDate.get(d);
        // A full leave day needs a whole weekly off still free (not half of it taken by a Half Day).
        if (weeklyOffLeft(r, shift, adjustments, d) < 1) continue;
        out.push({ date: d, label: `${dayLabel(d)} · worked ${r?.inTime}–${r?.outTime}${where}` });
      } else {
        if (weeklyOffUsed(adjustments, d) > 0) continue;
        out.push({ date: d, label: `${dayLabel(d)} · ${d === today ? "today" : "upcoming"}${where}` });
      }
    }
    return out.sort((a, b) => compareWeeklyOffs(a.date, b.date, leaveDate));
  }, [leaveDate, rows, shift, holidays, adjustments, byDate, today, rangeFrom, rangeTo]);

  const worked = sundays.some((x) => x.date === pickedWorked) ? pickedWorked
    : sundays[0] && monthRank(sundays[0].date, leaveDate) === 0 ? sundays[0].date : "";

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
            Work a weekly off instead of a leave day. This month&apos;s weekly offs come first, then other months.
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
                      <Select
                        value={worked}
                        onChange={setWorked}
                        placeholder="Choose a weekly off"
                        options={groupByMonth(sundays.map((x) => ({ value: x.date, label: x.label })), leaveDate)}
                      />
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
