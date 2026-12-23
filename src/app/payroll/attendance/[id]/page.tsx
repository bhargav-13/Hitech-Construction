"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { PayrollShell, PayrollEmpty, StatCard } from "@/components/payroll/PayrollShell";
import { Spinner } from "@/components/Spinner";
import { useMemberAttendance } from "@/lib/usePayrollLive";
import { getMemberAdjustments, getPayrollProfile, getPayrollPeople } from "@/lib/api";
import type { AttendanceApiResponse, DayAdjustment, HolidayResponse, UserResponse } from "@/lib/api";
import { useHolidayPolicies, useShifts } from "@/lib/usePayrollSetup";
import {
  AdjustmentRow,
  RequestAdjustmentDialog,
  adjustmentOn,
  canAdjustFrom,
  dayLabel,
  leaveOptions,
} from "@/components/payroll/DayAdjustments";
import { ATTENDANCE_META } from "@/lib/payrollConfig";
import { DayActions } from "@/components/payroll/AttendanceActions";
import { useLeavePolicies } from "@/lib/usePayrollSetup";
import { inr } from "@/lib/format";
import {
  ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, CircleCheck, CircleX, Clock, PartyPopper, Plane, Users,
} from "lucide-react";
import { DayPunchDetails, punchShots } from "@/components/payroll/PunchPhotos";
import { formatDateIST, todayIST } from "@/lib/datetime";
import { dayBefore, isMonthlySalaried, paidRestDays, restLookBackFrom } from "@/lib/paidRestDays";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const pad = (n: number) => String(n).padStart(2, "0");

interface Stats {
  present: number; absent: number; halfDay: number; paidLeave: number;
  weekOff: number; unmarked: number; overtime: number; payableDays: number;
}

/** A day coded Absent that still has worked hours — paid by the hour, not zero. */
const isShortDay = (r: AttendanceApiResponse) => r.code === "A" && Number(r.workedHours ?? 0) > 0;

/** What a row pays: the server's figure (same as the payroll run), else the plain code value. */
function rowPayable(r: AttendanceApiResponse): number {
  if (r.payableDays != null) return Number(r.payableDays);
  // Weekly offs and holidays: paid per the shift / holiday calendar, which only the server knows.
  // AD (leave covered by a worked weekly off) pays a day; the work moved there isn't paid again on the
  // weekly off (the server's figure keeps any half not used by a half-day adjustment).
  if ((r.code === "P" || r.code === "HD") && r.adjustmentId != null) return 0;
  return ["P", "PL", "OD", "AD"].includes(r.code) ? 1 : r.code === "HD" ? 0.5 : 0;
}

function summarize(rows: AttendanceApiResponse[]): Stats {
  const s: Stats = { present: 0, absent: 0, halfDay: 0, paidLeave: 0, weekOff: 0, unmarked: 0, overtime: 0, payableDays: 0 };
  for (const r of rows) {
    s.overtime += Number(r.overtimeHours ?? 0);
    s.payableDays += rowPayable(r);
    switch (r.code) {
      case "P": case "OD": s.present++; break;
      case "HD": s.halfDay++; break;
      case "PL": s.paidLeave++; break;
      case "WO": s.weekOff++; break;
      case "AD": break; // covered by a worked weekly off; paid as a working day (rowPayable)
      case "A": case "L": s.absent++; break;
      case "NM": s.unmarked++; break;
    }
  }
  s.payableDays = Math.round(s.payableDays * 100) / 100;
  return s;
}

/**
 * One member's attendance for a month — a full calendar (colour-coded by status) plus a small
 * analysis panel. Each date is clickable to mark it; the month can be stepped independently.
 * Admin-only (edits others' attendance). Reached by clicking a member on the Attendance page.
 *
 * The holidays on it are **this person's**, not the firm's. Holiday policies are assigned per member
 * on their payroll profile, and site labour on one policy and office staff on another genuinely have
 * different days off — so marking someone absent on a day their own policy calls a holiday was a
 * mistake nothing on screen prevented.
 */
export default function MemberAttendancePage() {
  const params = useParams();
  const userId = Number(params.id);

  const [member, setMember] = useState<UserResponse | null>(null);
  const [memberLoading, setMemberLoading] = useState(true);
  const [holidayPolicyId, setHolidayPolicyId] = useState<number | null>(null);
  const [leavePolicyId, setLeavePolicyId] = useState<number | null>(null);
  const [shiftId, setShiftId] = useState<number | null>(null);
  const [monthly, setMonthly] = useState(false);
  const { shifts } = useShifts();
  const shift = shifts.find((s) => s.id === shiftId) ?? null;
  const [adjustments, setAdjustments] = useState<DayAdjustment[]>([]);
  const [adjustFor, setAdjustFor] = useState<string | null>(null);
  const { leavePolicies } = useLeavePolicies();
  const { holidayPolicies } = useHolidayPolicies();
  const [year, setYear] = useState(new Date().getFullYear());
  const [monthIdx, setMonthIdx] = useState(new Date().getMonth());
  // Open on today, so the day's punch times and photos show without a click.
  const [selected, setSelected] = useState<string | null>(todayIST());
  const [error, setError] = useState("");

  useEffect(() => {
    getPayrollPeople()
      .then((r) => setMember(r.content.find((u) => u.id === userId) ?? null))
      .catch(() => setMember(null))
      .finally(() => setMemberLoading(false));
  }, [userId]);

  useEffect(() => {
    // Nobody has a payroll profile until one is filled in; no profile simply means no holidays to
    // show, which is the truth rather than an error worth surfacing on an attendance screen.
    getPayrollProfile(userId)
      .then((p) => { setHolidayPolicyId(p.holidayPolicyId); setLeavePolicyId(p.leavePolicyId); setShiftId(p.shiftId ?? null); setMonthly(isMonthlySalaried(p)); })
      .catch(() => setHolidayPolicyId(null));
  }, [userId]);

  const lastDay = new Date(year, monthIdx + 1, 0).getDate();
  const from = `${year}-${pad(monthIdx + 1)}-01`;
  const to = `${year}-${pad(monthIdx + 1)}-${pad(lastDay)}`;
  // Just this person's month — it used to load everyone's month (and every selfie) to show one person.
  const { rows, loading, refresh } = useMemberAttendance(userId, from, to);
  // The days just before the 1st: a Sunday early in the month pays only if last month's working day before it was worked.
  const { rows: beforeRows } = useMemberAttendance(userId, restLookBackFrom(from), dayBefore(from));
  const before = useMemo(() => new Map(beforeRows.filter((r) => r.userId === userId).map((r) => [r.date, r])), [beforeRows, userId]);
  const loadAdjustments = useCallback(() => {
    getMemberAdjustments(userId).then(setAdjustments).catch(() => setAdjustments([]));
  }, [userId]);
  useEffect(loadAdjustments, [loadAdjustments, rows]);

  const byDate = useMemo(() => {
    const m = new Map<string, AttendanceApiResponse>();
    for (const r of rows) if (r.userId === userId) m.set(r.date, r);
    return m;
  }, [rows, userId]);

  /**
   * The policy whose holidays apply to the month on screen.
   *
   * A policy covers one year, so stepping from December into January leaves the assigned one behind.
   * When that happens we look for the successor by name ("India Public Holidays 2026" →
   * "…2027") rather than showing last year's dates or nothing at all.
   */
  const policy = useMemo(() => {
    const assigned = holidayPolicies.find((p) => p.id === holidayPolicyId);
    if (!assigned) return null;
    if (assigned.year === year) return assigned;
    return holidayPolicies.find((p) => p.year === year && p.name === assigned.name) ?? null;
  }, [holidayPolicies, holidayPolicyId, year]);

  /** This month's holidays, by date, so a calendar cell can be labelled in one lookup. */
  const holidayByDate = useMemo(() => {
    const m = new Map<string, HolidayResponse>();
    const prefix = `${year}-${pad(monthIdx + 1)}-`;
    for (const h of policy?.holidays ?? []) if (h.date.startsWith(prefix)) m.set(h.date, h);
    return m;
  }, [policy, year, monthIdx]);

  const holidaySet = useMemo(() => new Set(holidayByDate.keys()), [holidayByDate]);
  const monthAdjustments = useMemo(() => {
    const ym = `${year}-${pad(monthIdx + 1)}`;
    return adjustments.filter((a) => a.workedDate.startsWith(ym) || a.leaveDate.startsWith(ym));
  }, [adjustments, year, monthIdx]);

  const monthHolidays = useMemo(
    () => [...holidayByDate.values()].sort((a, b) => a.date.localeCompare(b.date)),
    [holidayByDate],
  );

  const stats = useMemo(() => summarize([...byDate.values()]), [byDate]);
  // Sundays / weekly offs and festival holidays the payroll run pays: only after a worked working day.
  const rest = useMemo(
    () => paidRestDays({
      from, to, today: todayIST(), monthly, shift,
      holidays: policy?.holidays ?? [], holidaysPaid: policy?.holidaysPaid ?? true, byDate, before,
    }),
    [from, to, monthly, shift, policy, byDate, before],
  );
  const payableDays = stats.payableDays + rest.weekOffs + rest.holidays;
  const restHint = rest.weekOffs + rest.holidays > 0
    ? `incl. ${[rest.weekOffs ? `${rest.weekOffs} week off${rest.weekOffs === 1 ? "" : "s"}` : "", rest.holidays ? `${rest.holidays} holiday${rest.holidays === 1 ? "" : "s"}` : ""].filter(Boolean).join(" + ")}`
    : undefined;
  const workingDays = stats.present + stats.absent + stats.halfDay + stats.paidLeave;
  const rate = workingDays > 0 ? Math.round(((stats.present + stats.halfDay * 0.5 + stats.paidLeave) / workingDays) * 100) : 0;

  const firstWeekday = new Date(year, monthIdx, 1).getDay();
  const cells: (number | null)[] = [
    ...Array<null>(firstWeekday).fill(null),
    ...Array.from({ length: lastDay }, (_, i) => i + 1),
  ];

  const step = (dir: 1 | -1) => {
    let m = monthIdx + dir;
    let y = year;
    if (m < 0) { m = 11; y--; }
    if (m > 11) { m = 0; y++; }
    setMonthIdx(m);
    setYear(y);
    setSelected(null);
  };

  const leaveTypes = useMemo(() => {
    const lp = leavePolicies.find((x) => x.id === leavePolicyId) ?? leavePolicies[0];
    return (lp?.types ?? []).filter((t) => t.paid).map((t) => ({ value: t.name, label: t.name }));
  }, [leavePolicies, leavePolicyId]);
  const monthMoney = useMemo(() => {
    let ot = 0, fine = 0;
    for (const r of byDate.values()) { ot += Number(r.otAmount ?? 0); fine += Number(r.fineAmount ?? 0); }
    return { ot, fine };
  }, [byDate]);

  if (memberLoading) {
    return (
      <PayrollShell requireAdmin>
        <div className="flex items-center justify-center gap-2 py-20 text-sm text-gray-400">
          <Spinner size={16} className="text-brand-accent" /> Loading…
        </div>
      </PayrollShell>
    );
  }

  if (!member) {
    return (
      <PayrollShell requireAdmin>
        <PayrollEmpty icon={Users} title="Member not found" hint="They may have been removed or taken off payroll." />
        <div className="mt-4">
          <Link href="/payroll/attendance" className="text-sm font-medium text-brand-accent hover:underline">Back to Attendance</Link>
        </div>
      </PayrollShell>
    );
  }

  const initials = member.fullName.split(" ").map((w) => w[0]).join("").slice(0, 2);

  return (
    <PayrollShell requireAdmin>
      <div className="space-y-5">
        <Link href="/payroll/attendance" className="inline-flex items-center gap-1 text-sm text-gray-500 transition-colors hover:text-brand-accent">
          <ArrowLeft size={15} /> Back to Attendance
        </Link>

        {/* Member header + month switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-cyan-50 text-base font-semibold text-brand-accent">{initials}</div>
            <div>
              <h2 className="text-lg font-semibold text-gray-800">{member.fullName}</h2>
              <p className="text-sm text-gray-500">{member.departmentName ?? "—"} · Attendance</p>
            </div>
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white p-1">
            <button onClick={() => step(-1)} className="rounded p-1.5 text-gray-500 hover:bg-gray-50"><ChevronLeft size={16} /></button>
            <span className="min-w-[140px] px-2 text-center text-sm font-semibold text-gray-700">{MONTHS[monthIdx]} {year}</span>
            <button onClick={() => step(1)} className="rounded p-1.5 text-gray-500 hover:bg-gray-50"><ChevronRight size={16} /></button>
          </div>
        </div>

        {error && <div className="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-600">{error}</div>}

        {/* Analysis */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          <StatCard label="Attendance" value={`${rate}%`} accent="cyan" icon={CalendarDays} />
          <StatCard label="Present" value={stats.present} accent="green" icon={CircleCheck} />
          <StatCard label="Absent" value={stats.absent} accent="rose" icon={CircleX} />
          <StatCard label="Half Day" value={stats.halfDay} accent="amber" icon={Clock} />
          <StatCard label="Paid Leave" value={stats.paidLeave} accent="blue" icon={Plane} />
          <StatCard label="Payable Days" value={payableDays} accent="green" hint={restHint} />
          <StatCard label="Overtime ₹" value={inr(monthMoney.ot)} accent="green" />
          <StatCard label="Fine ₹" value={inr(monthMoney.fine)} accent="rose" />
        </div>

        <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
          {/* Calendar */}
          <div className="rounded-2xl border border-gray-200 bg-white p-4">
            <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-gray-400">
              {WEEKDAYS.map((w) => <div key={w} className="py-1">{w}</div>)}
            </div>
            <div className={`mt-1.5 grid grid-cols-7 gap-1.5 ${loading ? "opacity-50" : ""}`}>
              {cells.map((day, i) => {
                if (day === null) return <div key={`b${i}`} />;
                const dateIso = `${year}-${pad(monthIdx + 1)}-${pad(day)}`;
                const att = byDate.get(dateIso);
                const meta = ATTENDANCE_META[att?.code ?? "NM"];
                const isSel = selected === dateIso;
                const holiday = holidayByDate.get(dateIso);
                const adj = adjustmentOn(adjustments, dateIso);
                // A holiday tints only an unmarked day. Once attendance is recorded that is the
                // fact — someone did work the holiday, and hiding it behind a violet cell would be
                // the calendar arguing with the muster.
                const holidayTint = holiday && !att ? "bg-violet-50 text-violet-700 ring-1 ring-violet-200" : "";
                return (
                  <button
                    key={dateIso}
                    onClick={() => setSelected(dateIso)}
                    title={[holiday ? `${holiday.name}${holiday.type === "OPTIONAL" ? " (optional)" : ""}` : null, att ? meta.label : "Not marked"]
                      .filter(Boolean)
                      .join(" · ")}
                    className={`flex min-h-[58px] flex-col items-start justify-between gap-0.5 rounded-xl p-2 text-left transition-all hover:ring-2 hover:ring-brand-accent/40 ${isSel ? "ring-2 ring-brand-accent ring-offset-1" : ""} ${att ? meta.className : holidayTint || "bg-gray-50 text-gray-500"}`}
                  >
                    <span className="flex w-full items-start justify-between gap-1 text-sm leading-none font-semibold">
                      {day}
                      {holiday && <PartyPopper size={11} className="mt-0.5 shrink-0 text-violet-500" />}
                    </span>
                    {att && (
                      <span className="text-[10px] leading-none font-medium">
                        {isShortDay(att) ? `Short day · ${Number(att.workedHours)}h` : meta.label}
                      </span>
                    )}
                    {adj && (
                      <span className="text-[9px] leading-tight font-semibold text-indigo-600">
                        {adj.leaveDate === dateIso ? `← ${dayLabel(adj.workedDate)}` : `→ AD ${dayLabel(adj.leaveDate)}`}
                        {adj.status === "PENDING" ? " (pending)" : ""}
                      </span>
                    )}
                    {att && (Number(att.otAmount ?? 0) > 0 || Number(att.overtimeHours ?? 0) > 0 || Number(att.fineAmount ?? 0) > 0) && (
                      <span className="text-[9px] leading-none font-semibold">
                        {Number(att.overtimeHours ?? 0) > 0 ? "OT " : ""}{Number(att.fineAmount ?? 0) > 0 ? "F" : ""}
                      </span>
                    )}
                    {holiday && (
                      <span className="line-clamp-2 text-[10px] leading-tight font-medium text-violet-600">
                        {holiday.name}
                      </span>
                    )}
                    {punchShots(att).length > 0 && (
                      <span className="flex -space-x-1.5" title="Punch photos — click the day to view">
                        {punchShots(att).filter((p) => p.src).slice(0, 4).map((p) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img key={p.key} src={p.src!} alt={p.label} className="h-5 w-5 rounded-full object-cover ring-2 ring-white" />
                        ))}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Legend + mark panel */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-gray-200 bg-white p-4">
              <h3 className="mb-3 text-sm font-semibold text-gray-800">Legend</h3>
              <div className="grid grid-cols-2 gap-2">
                {(["P", "OD", "A", "HD", "PL", "L", "WO", "H", "OH", "AD", "NM"] as const).map((c) => (
                  <div key={c} className="flex items-center gap-2 text-xs text-gray-600">
                    <span className={`inline-block h-4 w-4 rounded ${ATTENDANCE_META[c].className}`} />
                    {ATTENDANCE_META[c].label}
                  </div>
                ))}
                <div className="flex items-center gap-2 text-xs text-gray-600">
                  <span className="inline-block h-4 w-4 rounded bg-violet-50 ring-1 ring-violet-200" />
                  Holiday
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-4">
              <h3 className="text-sm font-semibold text-gray-800">Holidays</h3>
              <p className="mt-0.5 mb-3 text-xs text-gray-400">
                {policy ? policy.name : holidayPolicyId ? "No policy covers this year" : "No holiday policy assigned"}
              </p>
              {monthHolidays.length === 0 ? (
                <p className="text-xs text-gray-400">None in {MONTHS[monthIdx]}.</p>
              ) : (
                <ul className="space-y-2">
                  {monthHolidays.map((h) => (
                    <li key={h.date} className="flex items-start gap-2">
                      <span className="mt-0.5 flex h-5 w-8 shrink-0 items-center justify-center rounded bg-violet-50 text-[10px] font-semibold text-violet-700">
                        {Number(h.date.slice(8, 10))}
                      </span>
                      <span className="min-w-0 text-xs text-gray-700">
                        {h.name}
                        {h.type === "OPTIONAL" && <span className="ml-1 text-gray-400">(optional)</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-4">
              <h3 className="mb-1 text-sm font-semibold text-gray-800">Day details</h3>
              {selected ? (
                <>
                  <p className="mb-3 text-xs text-gray-500">{formatDateIST(selected)}</p>
                  <DayPunchDetails row={byDate.get(selected)} name={member.fullName} />
                  <DayActions
                    target={{ userId, name: member.fullName, date: selected, row: byDate.get(selected) }}
                    leaveTypes={leaveTypes}
                    onSaved={refresh}
                    onError={setError}
                  />
                  {byDate.get(selected)?.note && <p className="mt-2 text-xs text-gray-500">📝 {byDate.get(selected)!.note}</p>}
                  {canAdjustFrom(selected, byDate.get(selected), shift, holidaySet, adjustments, false) && (
                    <button
                      onClick={() => setAdjustFor(selected)}
                      className="mt-3 w-full rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      Raise adjustment for a weekday leave or half day
                    </button>
                  )}
                </>
              ) : (
                <p className="text-xs text-gray-400">Click a date on the calendar to see and mark it.</p>
              )}
            </div>

            {monthAdjustments.length > 0 && (
              <div className="rounded-2xl border border-gray-200 bg-white">
                <h3 className="border-b border-gray-100 px-4 py-2.5 text-sm font-semibold text-gray-800">Day adjustments</h3>
                <div className="divide-y divide-gray-100">
                  {monthAdjustments.map((a) => (
                    <AdjustmentRow
                      key={a.id}
                      a={a}
                      onError={setError}
                      onChanged={() => { loadAdjustments(); refresh(); }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {adjustFor && (
        <RequestAdjustmentDialog
          userId={userId}
          memberName={member.fullName}
          workedDate={adjustFor}
          workedRow={byDate.get(adjustFor)}
          options={leaveOptions(adjustFor, byDate, shift, holidaySet, adjustments)}
          byDate={byDate}
          onClose={() => setAdjustFor(null)}
          onDone={() => { setAdjustFor(null); loadAdjustments(); }}
        />
      )}
    </PayrollShell>
  );
}

