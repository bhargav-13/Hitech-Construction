import type { AttendanceApiResponse, HolidayResponse, PayrollProfileResponse, ShiftResponse } from "@/lib/api";
import { isWeeklyOff } from "@/components/payroll/DayAdjustments";

/**
 * Whether a member is paid for rest days at all: monthly-salaried staff only. Daily, hourly,
 * piece-rate and work-basis members are paid for days worked. Mirrors PayrollRunService.
 */
export function isMonthlySalaried(p: PayrollProfileResponse | null | undefined): boolean {
  if (!p) return false;
  const wt = p.salary?.workType;
  return p.category !== "WORK_BASIS" && wt !== "DAILY" && wt !== "HOURLY" && wt !== "PIECE";
}

/**
 * Weekly offs and festival holidays the payroll run pays on top of the attendance marks, for the
 * days of [from, to] up to today. Same rules as the run:
 *  - weekly offs count when the shift's "Weekly offs are paid" is on; holidays when the holiday
 *    calendar's "Holidays are paid" is on (optional holidays never); a holiday on a weekly off
 *    counts once, as the weekly off;
 *  - a rest day marked unpaid leave (L), paid leave (PL — that mark already pays it) or Absent with
 *    no hours worked is not paid;
 *  - a day marked WO / H is left out here because the server's per-day figure already pays it.
 * A rest day that was worked keeps its Present as well, so it pays twice (an extra day's pay).
 */
export function paidRestDays(opts: {
  from: string;
  to: string;
  today: string;
  monthly: boolean;
  shift: ShiftResponse | null | undefined;
  holidays: HolidayResponse[];
  holidaysPaid: boolean;
  byDate: Map<string, AttendanceApiResponse>;
}): { weekOffs: number; holidays: number } {
  const out = { weekOffs: 0, holidays: 0 };
  if (!opts.monthly) return out;
  const offPaid = !!opts.shift && (opts.shift.weeklyOffPaid ?? true);
  const paidHolidays = new Set(
    opts.holidaysPaid ? opts.holidays.filter((h) => h.type !== "OPTIONAL").map((h) => h.date) : [],
  );
  const last = opts.to < opts.today ? opts.to : opts.today;
  for (let d = opts.from; d <= last; d = nextDay(d)) {
    const off = offPaid && isWeeklyOff(opts.shift, d);
    const hol = !off && paidHolidays.has(d);
    if (!off && !hol) continue;
    const r = opts.byDate.get(d);
    const code = r?.code;
    if (code === "WO" || code === "H") continue;
    if (code === "L" || code === "PL") continue;
    if (code === "A" && !(Number(r?.workedHours ?? 0) > 0)) continue;
    if (off) out.weekOffs++;
    else out.holidays++;
  }
  return out;
}

function nextDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return dt.toISOString().slice(0, 10);
}
