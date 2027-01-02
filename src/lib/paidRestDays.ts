import type { AttendanceApiResponse, HolidayResponse, PayrollProfileResponse, ShiftResponse } from "@/lib/api";
import { isWeeklyOff } from "@/components/payroll/DayAdjustments";

/** How far back to look for the working day before a rest day. Mirrors RestDayRules.LOOK_BACK_DAYS. */
export const REST_LOOK_BACK_DAYS = 14;

/**
 * Whether a member is paid for rest days at all: monthly-salaried staff only. Daily, hourly,
 * piece-rate and work-basis members are paid for days worked. Mirrors PayrollRunService.
 */
export function isMonthlySalaried(p: PayrollProfileResponse | null | undefined): boolean {
  if (!p) return false;
  const wt = p.salary?.workType;
  return p.category !== "WORK_BASIS" && wt !== "DAILY" && wt !== "HOURLY" && wt !== "PIECE";
}

/** The first day of the look-back window before `from` (an ISO date), for loading attendance. */
export function restLookBackFrom(from: string): string {
  return addDays(from, -REST_LOOK_BACK_DAYS);
}

/** The day before `iso`. */
export function dayBefore(iso: string): string {
  return addDays(iso, -1);
}

/**
 * A day the member actually worked: punched in or marked Present, On Duty or Half Day, or a short
 * day with hours on it, or a leave day adjusted against a worked weekly off (AD). A punch still
 * waiting for approval doesn't count yet; leave doesn't count. Mirrors RestDayRules.worked.
 */
export function workedDay(r: AttendanceApiResponse | undefined): boolean {
  if (!r || !r.code || r.punchStatus === "PENDING") return false;
  // AD: a leave day covered by a worked weekly off counts as worked (day adjustment).
  if (r.code === "P" || r.code === "OD" || r.code === "HD" || r.code === "AD") return true;
  return r.code === "A" && Number(r.workedHours ?? 0) > 0;
}

/** What a row pays: the server's figure (same as the payroll run), else the plain code value. */
export function rowPayable(r: AttendanceApiResponse): number {
  if (r.payableDays != null) return Number(r.payableDays);
  if (r.punchStatus === "PENDING") return 0;
  // Weekly offs and holidays: paid per the shift / holiday calendar, which only the server knows.
  // AD (leave covered by a worked weekly off) pays a day; the work moved there isn't paid again on the
  // weekly off (the server's figure keeps any half not used by a half-day adjustment).
  if ((r.code === "P" || r.code === "HD") && r.adjustmentId != null) return 0;
  return ["P", "PL", "OD", "AD"].includes(r.code) ? 1 : r.code === "HD" ? 0.5 : 0;
}

/**
 * Weekly offs and festival holidays the payroll run pays from the calendar, for the
 * days of [from, to] up to today. Same rules as the run (RestDayRules):
 *  - weekly offs count when the shift's "Weekly offs are paid" is on; holidays when the holiday
 *    calendar's "Holidays are paid" is on (optional holidays never); a holiday on a weekly off
 *    counts once, as the weekly off;
 *  - only when the member worked, or was on paid leave, the working day before it (usually the Saturday before a Sunday;
 *    rest days in between are skipped, and the look-back reaches into the previous month through
 *    `before`). No day worked, no paid Sunday;
 *  - a rest day marked unpaid leave (L), paid leave (PL — that mark already pays it) or Absent with
 *    no hours worked is not paid;
 *  - a day marked WO / H is left out here because the server's per-day figure already pays it.
 * Each date counts once at most: a paid Sunday that was also worked is one day, not two. `days` is
 * what to add to the sum of the rows' own payable days to get there (rowPayable).
 */
export function paidRestDays(opts: {
  from: string;
  to: string;
  today: string;
  monthly: boolean;
  shift: ShiftResponse | null | undefined;
  /** The member's holidays; may reach before `from` so the look-back can skip them. */
  holidays: HolidayResponse[];
  holidaysPaid: boolean;
  byDate: Map<string, AttendanceApiResponse>;
  /** Attendance for the days just before `from` (see restLookBackFrom). */
  before?: Map<string, AttendanceApiResponse>;
}): { weekOffs: number; holidays: number; days: number } {
  const out = { weekOffs: 0, holidays: 0, days: 0 };
  if (!opts.monthly) return out;
  const offPaid = !!opts.shift && (opts.shift.weeklyOffPaid ?? true);
  const holidayDates = new Set(opts.holidays.filter((h) => h.type !== "OPTIONAL").map((h) => h.date));
  const att = (d: string) => opts.byDate.get(d) ?? opts.before?.get(d);
  const isRest = (d: string) => isWeeklyOff(opts.shift, d) || holidayDates.has(d);
  const last = opts.to < opts.today ? opts.to : opts.today;
  for (let d = opts.from; d <= last; d = addDays(d, 1)) {
    const off = offPaid && isWeeklyOff(opts.shift, d);
    const hol = !off && opts.holidaysPaid && holidayDates.has(d);
    if (!off && !hol) continue;
    const r = opts.byDate.get(d);
    const code = r?.code;
    if (code === "WO" || code === "H") continue;
    if (code === "L" || code === "PL") continue;
    if (code === "A" && !(Number(r?.workedHours ?? 0) > 0)) continue;
    if (!workedDayBefore(d, isRest, att)) continue;
    if (off) out.weekOffs++;
    else out.holidays++;
    out.days += 1 - (r ? Math.min(1, rowPayable(r)) : 0);
  }
  return out;
}

/**
 * Whether the nearest earlier day that is not a rest day was worked or is Paid Leave. A rest day skipped on the way
 * that was itself worked also qualifies. Mirrors RestDayRules.qualifies.
 */
export function workedDayBefore(
  restDay: string,
  isRest: (iso: string) => boolean,
  att: (iso: string) => AttendanceApiResponse | undefined,
): boolean {
  let d = addDays(restDay, -1);
  for (let i = 0; i < REST_LOOK_BACK_DAYS; i++, d = addDays(d, -1)) {
    const r = att(d);
    const worked = workedDay(r) || r?.code === "PL";
    if (!isRest(d)) return worked;
    if (worked) return true;
  }
  return false;
}

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}
