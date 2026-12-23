"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PayrollShell, PayrollEmpty, StatCard } from "@/components/payroll/PayrollShell";
import { Spinner } from "@/components/Spinner";
import { useAuthStore } from "@/lib/authStore";
import { useMemberAttendance } from "@/lib/usePayrollLive";
import { ATTENDANCE_META } from "@/lib/payrollConfig";
import { CalendarClock, Camera, ChevronLeft, ChevronRight, CircleCheck, CircleX, Clock, Plane, UserRound } from "lucide-react";
import { DayPunchDetails, punchShots } from "@/components/payroll/PunchPhotos";
import { formatDateIST, todayIST } from "@/lib/datetime";
import { getMyAdjustments, getPayrollProfile } from "@/lib/api";
import type { DayAdjustment, HolidayResponse } from "@/lib/api";
import { useHolidayPolicies, useShifts } from "@/lib/usePayrollSetup";
import {
  AdjustmentRow,
  RequestAdjustmentDialog,
  canAdjustFrom,
  dayLabel,
  leaveOptions,
} from "@/components/payroll/DayAdjustments";
import { bookDate } from "@/lib/format";
import { dayBefore, isMonthlySalaried, paidRestDays, restLookBackFrom } from "@/lib/paidRestDays";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface Summary {
  present: number;
  absent: number;
  halfDay: number;
  paidLeave: number;
  /** Leave days covered by a worked weekly off (AD). */
  adjusted: number;
  weekOff: number;
  unmarked: number;
  overtime: number;
  fine: number;
  payableDays: number;
}

/** My Attendance — self-service calendar view, reads real backend rows for the signed-in member. */
export default function MyAttendancePage() {
  const user = useAuthStore((s) => s.user);
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());

  const pad = (n: number) => String(n).padStart(2, "0");
  const from = `${year}-${pad(month + 1)}-01`;
  const last = new Date(year, month + 1, 0).getDate();
  const to = `${year}-${pad(month + 1)}-${pad(last)}`;

  const { rows, loading, error, refresh } = useMemberAttendance(user?.id ?? null, from, to);
  // The days just before the 1st: a Sunday early in the month pays only if last month's working day before it was worked.
  const { rows: beforeRows } = useMemberAttendance(user?.id ?? null, restLookBackFrom(from), dayBefore(from));
  const before = useMemo(() => new Map(beforeRows.map((r) => [r.date, r])), [beforeRows]);

  // KAN-120: the member's own holidays — their assigned holiday policy, as HR sees it on their
  // attendance. No payroll profile simply means no holidays to show.
  const [holidayPolicyId, setHolidayPolicyId] = useState<number | null>(null);
  const [shiftId, setShiftId] = useState<number | null>(null);
  const [monthly, setMonthly] = useState(false);
  const { holidayPolicies } = useHolidayPolicies();
  const { shifts } = useShifts();
  const shift = shifts.find((s) => s.id === shiftId) ?? null;
  useEffect(() => {
    if (!user?.id) return;
    getPayrollProfile(user.id)
      .then((p) => { setHolidayPolicyId(p.holidayPolicyId); setShiftId(p.shiftId ?? null); setMonthly(isMonthlySalaried(p)); })
      .catch(() => setHolidayPolicyId(null));
  }, [user?.id]);

  // Day adjustments: a worked weekly off covering a weekday leave in the same month (shown as AD).
  const [adjustments, setAdjustments] = useState<DayAdjustment[]>([]);
  const [adjustFor, setAdjustFor] = useState<string | null>(null);
  const loadAdjustments = useCallback(() => {
    getMyAdjustments().then(setAdjustments).catch(() => setAdjustments([]));
  }, []);
  useEffect(() => { if (user?.id) loadAdjustments(); }, [user?.id, loadAdjustments]);
  const [adjError, setAdjError] = useState("");
  const holidayByDate = useMemo(() => {
    const m = new Map<string, HolidayResponse>();
    const assigned = holidayPolicies.find((p) => p.id === holidayPolicyId);
    // A policy covers one year: in another year, use its successor by name.
    const policy = !assigned ? null : assigned.year === year ? assigned : holidayPolicies.find((p) => p.year === year && p.name === assigned.name) ?? null;
    const prefix = `${year}-${pad(month + 1)}-`;
    for (const h of policy?.holidays ?? []) if (h.date.startsWith(prefix)) m.set(h.date, h);
    return m;
  }, [holidayPolicies, holidayPolicyId, year, month]);
  const monthHolidays = [...holidayByDate.values()].sort((a, b) => a.date.localeCompare(b.date));

  const step = (dir: 1 | -1) => {
    let m = month + dir, y = year;
    if (m < 0) { m = 11; y--; }
    if (m > 11) { m = 0; y++; }
    setMonth(m); setYear(y);
  };

  const [picked, setPicked] = useState<string | null>(null);
  const byDate = useMemo(() => {
    const m = new Map<string, typeof rows[number]>();
    for (const r of rows) m.set(r.date, r);
    return m;
  }, [rows]);

  const dates = useMemo(() => Array.from({ length: last }, (_, i) => `${year}-${pad(month + 1)}-${pad(i + 1)}`), [year, month, last]);

  const summary: Summary = useMemo(() => {
    const s: Summary = { present: 0, absent: 0, halfDay: 0, paidLeave: 0, adjusted: 0, weekOff: 0, unmarked: 0, overtime: 0, fine: 0, payableDays: 0 };
    for (const d of dates) {
      const r = byDate.get(d);
      s.overtime += Number(r?.overtimeHours ?? 0);
      s.fine += Number(r?.fineHours ?? 0);
      const code = r?.code ?? "NM";
      switch (code) {
        // A weekly off worked for a day adjustment: the work moved to the AD day isn't paid again here;
        // the server's figure keeps any half a half-day adjustment didn't use.
        case "P": s.present++; s.payableDays += r?.adjustmentId != null ? Number(r?.payableDays ?? 0) : 1; break;
        case "HD": s.halfDay++; s.payableDays += r?.adjustmentId != null ? Number(r?.payableDays ?? 0) : 0.5; break;
        case "PL": s.paidLeave++; s.payableDays += 1; break;
        case "A": s.absent++; break;
        // Paid or not per the shift / holiday calendar — the server's figure, as the run.
        case "WO": s.weekOff++; s.payableDays += Number(r?.payableDays ?? 0); break;
        case "H": s.payableDays += Number(r?.payableDays ?? 0); break;
        case "AD": s.adjusted++; s.payableDays += 1; break; // leave covered by a worked weekly off: paid
        case "NM": s.unmarked++; break;
      }
    }
    return s;
  }, [dates, byDate]);
  // Sundays / weekly offs and festival holidays the payroll run pays: only after a worked working day.
  const restDays = useMemo(() => {
    const assigned = holidayPolicies.find((x) => x.id === holidayPolicyId);
    const policy = !assigned ? null : assigned.year === year ? assigned : holidayPolicies.find((p) => p.year === year && p.name === assigned.name) ?? null;
    const r = paidRestDays({
      from, to, today: todayIST(), monthly, shift,
      holidays: policy?.holidays ?? [], holidaysPaid: assigned?.holidaysPaid ?? true, byDate, before,
    });
    return r.weekOffs + r.holidays;
  }, [from, to, year, monthly, shift, holidayPolicies, holidayPolicyId, byDate, before]);
  const payableDays = summary.payableDays + restDays;

  const holidaySet = useMemo(() => new Set(holidayByDate.keys()), [holidayByDate]);
  const monthAdjustments = useMemo(
    () => adjustments.filter((a) => a.workedDate.startsWith(from.slice(0, 7)) || a.leaveDate.startsWith(from.slice(0, 7))),
    [adjustments, from],
  );

  // Weekly offs approved to be worked this month (a leave day turns AD once they are worked).
  const planned = useMemo(
    () => new Set(adjustments.filter((a) => a.status === "SCHEDULED").map((a) => a.workedDate)),
    [adjustments],
  );
  const scheduledCount = [...planned].filter((d) => d.startsWith(from.slice(0, 7))).length;

  const firstDow = new Date(year, month, 1).getDay();
  const leadingBlanks = Array.from({ length: firstDow });

  if (!user) {
    return <PayrollShell><PayrollEmpty icon={UserRound} title="Please sign in" hint="Log in to see your attendance." /></PayrollShell>;
  }

  // The day shown under the calendar: the one clicked, else today when it is in this month.
  const day0 = picked && dates.includes(picked) ? picked : dates.includes(todayIST()) ? todayIST() : dates[0];

  return (
    <PayrollShell>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-800">My Attendance</h2>
            <p className="mt-0.5 text-sm text-gray-500">{user.fullName}</p>
          </div>
          <div className="flex items-center rounded-lg border border-gray-200 bg-white">
            <button onClick={() => step(-1)} className="p-2 text-gray-500 hover:text-brand-accent"><ChevronLeft size={16} /></button>
            <span className="min-w-[96px] px-2 text-center text-sm font-medium text-gray-700">{MONTHS[month]} {year}</span>
            <button onClick={() => step(1)} className="p-2 text-gray-500 hover:text-brand-accent"><ChevronRight size={16} /></button>
          </div>
        </div>

        {error && <div className="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-600">{error}</div>}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <StatCard label="Present" value={summary.present} accent="green" icon={CircleCheck} />
          <StatCard label="Absent" value={summary.absent} accent="rose" icon={CircleX} />
          <StatCard label="Half Day" value={summary.halfDay} accent="amber" icon={Clock} />
          <StatCard label="Paid Leave" value={summary.paidLeave} accent="blue" icon={Plane} />
          <StatCard
            label="Adjusted (AD)"
            value={summary.adjusted}
            accent="cyan"
            icon={CalendarClock}
            hint={scheduledCount > 0 ? `${scheduledCount} Sunday${scheduledCount === 1 ? "" : "s"} planned` : "Leave covered by a Sunday"}
            href="/payroll/me/leave"
          />
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white py-16 text-sm text-gray-400">
            <Spinner size={16} className="text-brand-accent" /> Loading…
          </div>
        ) : (
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="mb-2 grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-gray-400">
              {DOW.map((d) => <div key={d}>{d}</div>)}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {leadingBlanks.map((_, i) => <div key={`b${i}`} />)}
              {dates.map((d) => {
                const day = Number(d.slice(8));
                const r = byDate.get(d);
                const holiday = holidayByDate.get(d);
                // An unmarked day that is one of my holidays reads as a holiday, not "not marked".
                const code = r?.code ?? (holiday ? "H" : "NM");
                const m = ATTENDANCE_META[code as keyof typeof ATTENDANCE_META] ?? ATTENDANCE_META.NM;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setPicked(d)}
                    className={`flex flex-col items-center rounded-lg border p-1.5 transition-all hover:ring-2 hover:ring-brand-accent/40 ${m.className} ${day0 === d ? "border-brand-accent ring-2 ring-brand-accent" : "border-gray-100"}`}
                  >
                    <span className="text-[11px] font-semibold opacity-80">{day}</span>
                    <span className="text-[10px] font-bold">{m.short}</span>
                    {holiday && <span className="max-w-full truncate text-[8px] font-medium opacity-80" title={holiday.name}>{holiday.name}</span>}
                    {/* KAN-10: hours worked, not the punch-in time. Still punched in → "since 09:15". */}
                    {r && (hoursOf(r) != null ? (
                      <span className="text-[9px] font-semibold opacity-80">{fmtHours(hoursOf(r)!)}</span>
                    ) : r.inTime ? (
                      <span className="text-[8px] opacity-70">{d === todayIST() ? `since ${r.inTime}` : "no punch out"}</span>
                    ) : null)}
                    {punchShots(r).length > 0 && <Camera size={9} className="mt-0.5 opacity-60" />}
                    {planned.has(d) && <span className="text-[8px] font-semibold text-sky-700" title="Approved to work this weekly off for a leave day">planned</span>}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap gap-2 border-t border-gray-100 pt-3 text-[11px]">
              {(Object.keys(ATTENDANCE_META) as (keyof typeof ATTENDANCE_META)[]).map((k) => (
                <span key={k} className={`rounded px-1.5 py-0.5 font-medium ${ATTENDANCE_META[k].className}`}>{ATTENDANCE_META[k].short} · {ATTENDANCE_META[k].label}</span>
              ))}
            </div>
          </div>
        )}

        {monthHolidays.length > 0 && (
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-800">Holidays this month</h3>
            <ul className="space-y-1 text-sm">
              {monthHolidays.map((h) => (
                <li key={h.date} className="flex items-center justify-between gap-3">
                  <span className="text-gray-700">{h.name}</span>
                  <span className="text-xs text-gray-500">{bookDate(h.date)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {!loading && (
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <h3 className="text-sm font-semibold text-gray-800">Day details</h3>
            <p className="mb-3 text-xs text-gray-500">{formatDateIST(day0)}</p>
            <DayPunchDetails row={byDate.get(day0)} />
            {(() => {
              // Every live adjustment on this day (a full weekly off may cover two half days).
              const linkedAll = adjustments.filter(
                (a) => ["PENDING", "SCHEDULED", "APPROVED"].includes(a.status) && (a.workedDate === day0 || a.leaveDate === day0),
              );
              const canRaise = canAdjustFrom(day0, byDate.get(day0), shift, holidaySet, adjustments, true);
              if (!linkedAll.length && !canRaise) return null;
              return (
                <>
                  {linkedAll.map((linked) => (
                    <p key={linked.id} className="mt-3 rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-700">
                      {linked.workedDate === day0
                        ? `Weekly off worked: ${linked.halfDay ? "half of it completes the half day on" : "adjusted for"} ${dayLabel(linked.leaveDate)}`
                        : linked.halfDay
                          ? `Half day completed with half of ${dayLabel(linked.workedDate)}`
                          : `Leave covered by working ${dayLabel(linked.workedDate)}`}{" "}
                      · {linked.status === "PENDING"
                        ? `waiting for ${linked.assignedApproverName ?? "approval"}`
                        : linked.status === "SCHEDULED"
                          ? "approved, applies once the weekly off is worked"
                          : "approved"}
                    </p>
                  ))}
                  {canRaise && (
                    <button
                      onClick={() => setAdjustFor(day0)}
                      className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      Request adjustment: use this weekly off for a weekday leave or half day
                    </button>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {monthAdjustments.length > 0 && (
          <div className="rounded-xl border border-gray-200 bg-white">
            <h3 className="border-b border-gray-100 px-4 py-2.5 text-sm font-semibold text-gray-800">My adjustments</h3>
            {adjError && <div className="px-4 pt-2 text-xs text-rose-600">{adjError}</div>}
            <div className="divide-y divide-gray-100">
              {monthAdjustments.map((a) => (
                <AdjustmentRow
                  key={a.id}
                  a={a}
                  onError={setAdjError}
                  onChanged={() => { loadAdjustments(); refresh(); }}
                />
              ))}
            </div>
          </div>
        )}

        {adjustFor && (
          <RequestAdjustmentDialog
            workedDate={adjustFor}
            workedRow={byDate.get(adjustFor)}
            options={leaveOptions(adjustFor, byDate, shift, holidaySet, adjustments)}
            byDate={byDate}
            onClose={() => setAdjustFor(null)}
            onDone={() => { setAdjustFor(null); loadAdjustments(); }}
          />
        )}

        <div className="rounded-lg bg-gray-50/70 px-4 py-2.5 text-sm text-gray-500">
          Payable days this month: <span className="font-semibold text-gray-800">{payableDays}</span>
          {restDays > 0 && <span className="text-gray-400"> (incl. {restDays} paid Sunday{restDays === 1 ? "" : "s"} / holiday{restDays === 1 ? "" : "s"})</span>} · Overtime{" "}
          <span className="font-medium text-emerald-600">{summary.overtime.toFixed(1)} hrs</span> · Fine{" "}
          <span className="font-medium text-rose-600">{summary.fine.toFixed(1)} hrs</span>
        </div>
      </div>
    </PayrollShell>
  );
}

/** Hours on the day: the server's worked hours, else out − in; null while still punched in. */
function hoursOf(r: { workedHours?: number | null; inTime?: string | null; outTime?: string | null }): number | null {
  if (r.workedHours != null && r.workedHours > 0) return r.workedHours;
  if (!r.inTime || !r.outTime) return null;
  const [ih, im] = r.inTime.split(":").map(Number);
  const [oh, om] = r.outTime.split(":").map(Number);
  const mins = oh * 60 + om - (ih * 60 + im);
  return mins > 0 ? mins / 60 : null;
}

/** 8.5 → "8h 30m", 2 → "2h", 0.75 → "45m". */
function fmtHours(h: number): string {
  const total = Math.round(h * 60);
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  return hh && mm ? `${hh}h ${mm}m` : hh ? `${hh}h` : `${mm}m`;
}
