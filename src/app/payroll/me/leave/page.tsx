"use client";

import { bookDate } from "@/lib/format";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PayrollShell } from "@/components/payroll/PayrollShell";
import { Drawer, DrawerField } from "@/components/Drawer";
import { Spinner } from "@/components/Spinner";
import { Select } from "@/components/Select";
import { DatePicker } from "@/components/DatePicker";
import { useMyLeave } from "@/lib/usePayrollLive";
import { ApiError, getAdjustmentSummary, getMyAdjustments, getTeamAdjustments, leavePaySplit, leaveYearLabel, previewLeaveApproval, withdrawLeaveCancel } from "@/lib/api";
import type { ApprovalPreview, DayAdjustment, DayAdjustmentSummary, LeaveBalanceApi, LeaveRequestApi } from "@/lib/api";
import { useAuthStore } from "@/lib/authStore";
import {
  AdjustWithSundayDialog,
  AdjustmentRow,
  AdjustmentStatusPill,
  adjustableLeave,
  dayLabel,
} from "@/components/payroll/DayAdjustments";
import { todayIST } from "@/lib/datetime";
import { LeaveStatusPill } from "@/components/payroll/LeaveStatusPill";
import { LeaveCancelRequestDialog } from "@/components/payroll/LeaveCancelRequestDialog";
import { CalendarClock, CalendarDays, Plus, X } from "lucide-react";
import { useTableSort } from "@/lib/useTableSort";
import { SortTh } from "@/components/vyapar/SortTh";

/**
 * Leave types offered when the member has no leave policy assigned yet.
 *
 * <p>Applying used to be blocked outright in that case — the button was disabled and the only hint
 * was "HR will set this up", which left a new joiner with no way to request time off at all. The
 * backend takes the type as free text, so a request can be raised now and reconciled against a
 * policy once HR assigns one.
 */
const FALLBACK_LEAVE_TYPES = ["Casual Leave", "Sick Leave", "Earned Leave", "Unpaid Leave"];

const MY_LEAVE_SORT = {
  type: (r: LeaveRequestApi) => r.leaveTypeName,
  from: (r: LeaveRequestApi) => r.fromDate,
  days: (r: LeaveRequestApi) => Number(r.days),
  status: (r: LeaveRequestApi) => r.status,
};

/** Statuses that hold a leave day; rejected / cancelled / reversed ones aren't shown against the leave. */
const SHOWN_ON_LEAVE = new Set(["PENDING", "SCHEDULED", "APPROVED", "LAPSED"]);

/**
 * My Leave — self-service. See balance per type, apply for leave, cancel a pending request, and
 * cover an approved leave day by working a Sunday (day adjustment). People who approve leave also
 * see the adjustment requests waiting for them here.
 */
export default function MyLeavePage() {
  const user = useAuthStore((s) => s.user);
  const { requests, balance, loading, error, apply, cancel, refresh } = useMyLeave();
  const { sorted: sortedRequests, sortKey, sortDir, toggle } = useTableSort(requests, MY_LEAVE_SORT, { key: "from", dir: "desc" });
  const [applying, setApplying] = useState(false);
  const [actionError, setActionError] = useState("");
  // The pending request whose "Cancel request" was clicked, waiting for Yes / No.
  const [confirmCancel, setConfirmCancel] = useState<number | null>(null);
  // The approved leave I'm asking Super Admin to cancel.
  const [askCancel, setAskCancel] = useState<LeaveRequestApi | null>(null);

  // Day adjustments: mine, the counts for this month, and the ones I was asked to decide.
  const [mine, setMine] = useState<DayAdjustment[]>([]);
  const [team, setTeam] = useState<DayAdjustment[]>([]);
  const [summary, setSummary] = useState<DayAdjustmentSummary | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const [adjError, setAdjError] = useState("");
  const [teamAll, setTeamAll] = useState(false);
  const month = todayIST().slice(0, 7);
  const loadAdjustments = useCallback(() => {
    getMyAdjustments().then(setMine).catch(() => setMine([]));
    getTeamAdjustments().then(setTeam).catch(() => setTeam([]));
    getAdjustmentSummary(month).then(setSummary).catch(() => setSummary(null));
  }, [month]);
  useEffect(() => { if (user?.id) loadAdjustments(); }, [user?.id, loadAdjustments]);
  const afterAdjustmentChange = () => { loadAdjustments(); void refresh(); };

  const adjustable = useMemo(() => requests.filter(adjustableLeave), [requests]);
  const onLeave = (r: LeaveRequestApi) =>
    mine.filter((a) => SHOWN_ON_LEAVE.has(a.status)
      && (a.leaveRequestId === r.id || (a.leaveRequestId == null && a.leaveDate >= r.fromDate && a.leaveDate <= r.toDate)));
  // Waiting on me: my turn on the leave chain (or, with no chain, I'm named / may decide).
  const teamOpen = team.filter((a) => a.status === "PENDING" && (a.canActNow ?? a.canDecide));
  const teamShown = teamAll ? team : teamOpen;
  const myShown = mine.filter((a) => a.status !== "CANCELLED");

  return (
    <PayrollShell>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-800">My Leave</h2>
            <p className="mt-0.5 text-sm text-gray-500">See your balance and apply for time off.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setAdjusting(true)}
              className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-sm font-semibold text-indigo-700 transition-all duration-150 hover:bg-indigo-100 active:scale-95"
              title="Cover an approved leave day by working a Sunday"
            >
              <CalendarClock size={15} /> Adjust with a Sunday
            </button>
            <button
              onClick={() => setApplying(true)}
              className="flex items-center gap-1.5 rounded-lg bg-brand-accent px-3.5 py-2 text-sm font-semibold text-white transition-all duration-150 hover:opacity-90 active:scale-95"
            >
              <Plus size={15} /> Apply for Leave
            </button>
          </div>
        </div>

        {actionError && <div className="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-600">{actionError}</div>}
        {error && <div className="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-600">{error}</div>}

        {/* Balance cards */}
        {balance.length === 0 ? (
          <div className="rounded-xl border border-dashed border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
            You don&apos;t have a leave policy assigned yet, so there&apos;s no balance to show — HR sets this up in your
            payroll profile. You can still apply; the request goes to your approver as usual.
          </div>
        ) : (
          <>
          {leaveYearLabel(balance[0].periodStart, balance[0].periodEnd) && (
            <p className="text-xs text-gray-500">
              {balance[0].periodStart?.slice(0, 7) === balance[0].periodEnd?.slice(0, 7) ? "This month" : "Your leave year"}:{" "}
              <span className="font-medium text-gray-700">{leaveYearLabel(balance[0].periodStart, balance[0].periodEnd)}</span>
              {balance[0].periodStart?.slice(0, 7) !== balance[0].periodEnd?.slice(0, 7) && " · it starts in the month you joined"}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {balance.map((b) => (
              <div key={b.leaveTypeName} className="rounded-xl border border-gray-200 bg-white p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-cyan-50 text-brand-accent">
                      <CalendarDays size={14} />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-gray-800">{b.leaveTypeName}</div>
                      <div className="text-[11px] text-gray-400">{b.paid ? "Paid leave" : "Unpaid leave"}</div>
                    </div>
                  </div>
                  <span className="text-2xl font-semibold text-brand-accent">{b.remaining}</span>
                </div>
                <div className="mt-2 text-[11px] text-gray-500">
                  {b.taken} taken · {b.entitled ?? b.annualCount} available so far
                  {b.entitled != null && b.entitled !== b.annualCount && <> · {b.annualCount} / year</>}
                  {!!b.earned && <> · {b.earned} earned</>}
                </div>
              </div>
            ))}
          </div>
          </>
        )}

        {/* Day adjustments: how many leave days were covered by a worked Sunday */}
        <div className="rounded-xl border border-indigo-100 bg-white p-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
                <CalendarClock size={14} />
              </div>
              <div>
                <div className="text-sm font-semibold text-gray-800">Day adjustments</div>
                <div className="text-[11px] text-gray-400">Leave days covered by working a Sunday · this month</div>
              </div>
            </div>
            <AdjustCount label="Adjusted" value={summary?.adjusted} className="text-emerald-600" />
            <AdjustCount label="Scheduled" value={summary?.scheduled} className="text-sky-600" />
            <AdjustCount label="Pending" value={summary?.pending} className="text-amber-600" />
            {!!summary?.lapsed && <AdjustCount label="Lapsed" value={summary.lapsed} className="text-orange-600" />}
            <div className="ml-auto text-xs text-gray-500">
              <span className="font-semibold text-gray-800">{summary?.adjustedThisYear ?? 0}</span> day{summary?.adjustedThisYear === 1 ? "" : "s"} adjusted this year
            </div>
          </div>
        </div>

        {/* Requests I was asked to decide (I approved the leave, or I'm the reporting manager) */}
        {team.length > 0 && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40">
            <div className="flex flex-wrap items-center gap-2 border-b border-indigo-100 px-4 py-2 text-sm font-semibold text-indigo-800">
              <CalendarClock size={15} />
              {teamOpen.length > 0
                ? `${teamOpen.length} adjustment request${teamOpen.length === 1 ? "" : "s"} waiting for you`
                : "Adjustment requests from your team"}
              <button onClick={() => setTeamAll((v) => !v)} className="ml-auto text-xs font-medium text-indigo-600 hover:underline">
                {teamAll ? "Show waiting only" : `Show all (${team.length})`}
              </button>
            </div>
            {adjError && <div className="px-4 pt-2 text-xs text-rose-600">{adjError}</div>}
            {teamShown.length === 0 ? (
              <p className="px-4 py-3 text-xs text-gray-500">Nothing waiting for you.</p>
            ) : (
              <div className="divide-y divide-indigo-100">
                {teamShown.map((a) => (
                  <AdjustmentRow key={a.id} a={a} showMember onError={setAdjError} onChanged={afterAdjustmentChange} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Requests list */}
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <div className="border-b border-gray-100 px-4 py-2">
            <h3 className="text-sm font-semibold text-gray-800">My Requests</h3>
          </div>
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-400">
              <Spinner size={16} className="text-brand-accent" /> Loading…
            </div>
          ) : requests.length === 0 ? (
            <div className="py-10 text-center text-sm text-gray-400">No requests yet.</div>
          ) : (
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50 text-left text-gray-500">
                  <SortTh label="Leave Type" sortKey="type" activeKey={sortKey} dir={sortDir} onSort={toggle} />
                  <SortTh label="From – To" sortKey="from" activeKey={sortKey} dir={sortDir} onSort={toggle} />
                  <SortTh label="Days" sortKey="days" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" />
                  <SortTh label="Status" sortKey="status" activeKey={sortKey} dir={sortDir} onSort={toggle} />
                  <th className="px-4 py-2 font-medium">Decision</th>
                  <th className="px-4 py-2 font-medium">Sunday adjustment</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody>
                {sortedRequests.map((r) => (
                  <tr key={r.id} className="border-b border-gray-50 last:border-b-0">
                    <td className="px-4 py-2.5 font-medium text-gray-800">{r.leaveTypeName}</td>
                    <td className="px-4 py-2.5 text-gray-600">
                      {r.halfDay ? <>{bookDate(r.fromDate)} · {r.halfSession === 2 ? "2nd" : "1st"} half</> : <>{bookDate(r.fromDate)} → {bookDate(r.toDate)}</>}
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium">
                      {r.days}
                      {leavePaySplit(r) && <div className="text-[10px] font-normal text-amber-700">{leavePaySplit(r)}</div>}
                    </td>
                    <td className="px-4 py-2.5"><LeaveStatusPill status={r.status} /></td>
                    <td className="px-4 py-2.5 text-xs text-gray-500">
                      {r.approverName ? `${r.approverName}${r.decisionNote ? ` — ${r.decisionNote}` : ""}` : "—"}
                      {r.status === "REVOKED" && (
                        <div className="mt-1 text-orange-700">
                          Cancelled by {r.revokedByName || "Super Admin"}
                          {r.revokeReason ? ` — ${r.revokeReason}` : ""}
                        </div>
                      )}
                      {r.status === "APPROVED" && !r.cancelRequestOpen && r.cancelRefusedAt && (
                        <div className="mt-1 text-rose-600">
                          Cancellation refused by {r.cancelRefusedByName || "Super Admin"}
                          {r.cancelRefuseNote ? ` — ${r.cancelRefuseNote}` : ""}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      <div className="flex flex-col items-start gap-1">
                        {onLeave(r).map((a) => (
                          <span key={a.id} className="inline-flex items-center gap-1.5 text-gray-600">
                            {dayLabel(a.leaveDate)} ↔ {dayLabel(a.workedDate)}
                            <AdjustmentStatusPill status={a.status} />
                          </span>
                        ))}
                        {onLeave(r).length === 0 && <span className="text-gray-300">—</span>}
                        {!!r.adjustedPaidDays && Number(r.adjustedPaidDays) > 0 && (
                          <span className="text-[10px] text-emerald-700">{r.adjustedPaidDays} paid day{Number(r.adjustedPaidDays) === 1 ? "" : "s"} back in balance</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {r.status === "PENDING" && (confirmCancel === r.id ? (
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs">
                          <span className="text-gray-500">Cancel it?</span>
                          <button
                            onClick={async () => {
                              setConfirmCancel(null);
                              try { await cancel(r.id); } catch (err) { setActionError(err instanceof ApiError ? err.message : "Unable to cancel."); }
                            }}
                            className="rounded-md bg-rose-600 px-2 py-1 font-semibold text-white hover:bg-rose-700"
                          >
                            Yes, cancel
                          </button>
                          <button onClick={() => setConfirmCancel(null)} className="rounded-md border border-gray-200 px-2 py-1 text-gray-600 hover:bg-gray-50">
                            No
                          </button>
                        </span>
                      ) : (
                        <button
                          onClick={() => setConfirmCancel(r.id)}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-rose-200 px-2 py-1 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50"
                          title="Withdraw this request before it is decided"
                        >
                          <X size={13} /> Cancel request
                        </button>
                      ))}
                      {/* Approved: only Super Admin can cancel it, so this asks them. */}
                      {r.status === "APPROVED" && (r.cancelRequestOpen ? (
                        <div className="text-xs">
                          <div className="whitespace-nowrap font-medium text-amber-700">Cancellation requested</div>
                          <button
                            onClick={async () => {
                              setActionError("");
                              try { await withdrawLeaveCancel(r.id); await refresh(); }
                              catch (err) { setActionError(err instanceof ApiError ? err.message : "Unable to withdraw the request."); }
                            }}
                            className="whitespace-nowrap text-gray-500 underline hover:text-gray-700"
                            title="Take the request back and keep the leave"
                          >
                            Withdraw
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => { setActionError(""); setAskCancel(r); }}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-rose-200 px-2 py-1 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50"
                          title="Ask Super Admin to cancel this approved leave"
                        >
                          <X size={13} /> Request cancellation
                        </button>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* My adjustment requests, with cancel while pending / scheduled */}
        {myShown.length > 0 && (
          <div className="rounded-xl border border-gray-200 bg-white">
            <h3 className="border-b border-gray-100 px-4 py-2 text-sm font-semibold text-gray-800">My day adjustments</h3>
            {adjError && team.length === 0 && <div className="px-4 pt-2 text-xs text-rose-600">{adjError}</div>}
            <div className="divide-y divide-gray-100">
              {myShown.map((a) => (
                <AdjustmentRow key={a.id} a={a} onError={setAdjError} onChanged={afterAdjustmentChange} />
              ))}
            </div>
          </div>
        )}
      </div>

      {adjusting && user && (
        <AdjustWithSundayDialog
          userId={user.id}
          leaves={adjustable}
          adjustments={mine}
          onClose={() => setAdjusting(false)}
          onDone={() => { setAdjusting(false); afterAdjustmentChange(); }}
        />
      )}

      {askCancel && (
        <LeaveCancelRequestDialog
          mode="ask"
          leave={askCancel}
          onClose={() => setAskCancel(null)}
          onDone={() => { setAskCancel(null); void refresh(); }}
        />
      )}

      {applying && (
        <ApplyLeaveDrawer
          types={balance.length ? balance.map((b) => b.leaveTypeName) : FALLBACK_LEAVE_TYPES}
          balance={balance}
          policyAssigned={balance.length > 0}
          onClose={() => setApplying(false)}
          onApply={async (body) => { try { await apply(body); setApplying(false); } catch (err) { throw err; } }}
        />
      )}
    </PayrollShell>
  );
}

function ApplyLeaveDrawer({
  types,
  balance,
  policyAssigned,
  onClose,
  onApply,
}: {
  types: string[];
  balance: LeaveBalanceApi[];
  /** False when the types are the fallback list rather than the member's own policy. */
  policyAssigned: boolean;
  onClose: () => void;
  onApply: (body: { leaveTypeName: string; fromDate: string; toDate: string; reason?: string; halfDay?: boolean; halfSession?: number }) => Promise<void>;
}) {
  const [type, setType] = useState(types[0] ?? "");
  const [from, setFrom] = useState(todayIST());
  const [to, setTo] = useState(todayIST());
  const [halfDay, setHalfDay] = useState(false);
  const [session, setSession] = useState(1);
  const bal = balance.find((b) => b.leaveTypeName === type);
  const halfAllowed = bal?.halfDayAllowed ?? true;
  // Rough count for the warning (the server skips weekly offs / holidays when sandwich is off).
  const requested = halfDay && halfAllowed ? 0.5 : from && to && to >= from ? daysBetween(from, to) : 0;
  const overBy = bal ? Math.max(0, requested - Number(bal.remaining)) : 0;
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // Who this leave will go to — from the applicant's home office/site and its approval rule.
  const [approvers, setApprovers] = useState<ApprovalPreview | null>(null);
  useEffect(() => {
    previewLeaveApproval().then(setApprovers).catch(() => setApprovers(null));
  }, []);

  async function submit() {
    if (!type) { setError("Pick a leave type."); return; }
    const isHalf = halfDay && halfAllowed;
    const end = isHalf ? from : to;
    if (!from || !end) { setError("Pick start and end dates."); return; }
    if (end < from) { setError("End date must be on or after the start date."); return; }
    setSaving(true);
    setError("");
    try {
      await onApply({
        leaveTypeName: type, fromDate: from, toDate: end, reason: reason.trim() || undefined,
        halfDay: isHalf || undefined, halfSession: isHalf ? session : undefined,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to apply — try again.");
      setSaving(false);
    }
  }

  return (
    <Drawer title="Apply for Leave" onClose={onClose} onSave={submit} saveLabel={saving ? "Submitting…" : "Submit"}>
      <div className="space-y-4">
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}
        {!policyAssigned && (
          <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
            No leave policy is assigned to you yet, so these are the standard types. HR will map your request to the
            right policy when they set one up.
          </div>
        )}
        <DrawerField label="Leave Type" required>
          <Select value={type} onChange={setType} options={types.map((t) => ({ value: t, label: t }))} />
        </DrawerField>
        {bal && (
          <div className="text-xs text-gray-500">
            Balance: <span className="font-semibold text-gray-700">{bal.remaining}</span> day(s)
            {!bal.paid && <> · this leave is unpaid</>}
          </div>
        )}
        {bal?.paid && overBy > 0 && (
          <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {bal.remaining > 0 ? (
              <>
                The first {bal.remaining} day(s) are paid; the remaining {overBy} day(s) go beyond your {type} balance and will be
                counted as <b>unpaid leave</b>.
              </>
            ) : (
              <>
                Your {type} balance is used up for this cycle, so this leave will be counted as <b>unpaid leave</b>.
              </>
            )}
          </div>
        )}
        {halfAllowed && (
          <div className="flex rounded-lg border border-gray-200 p-0.5 text-sm">
            {[false, true].map((h) => (
              <button
                key={String(h)}
                type="button"
                onClick={() => setHalfDay(h)}
                className={`flex-1 rounded-md px-3 py-1.5 font-medium transition-colors ${halfDay === h ? "bg-brand-accent text-white" : "text-gray-600 hover:bg-gray-50"}`}
              >
                {h ? "Half day" : "Full day(s)"}
              </button>
            ))}
          </div>
        )}
        {halfDay && halfAllowed ? (
          <div className="grid grid-cols-2 gap-3">
            <DrawerField label="Date" required>
              <DatePicker value={from} onChange={setFrom} placeholder="Date" />
            </DrawerField>
            <DrawerField label="Session">
              <Select
                value={String(session)}
                onChange={(v) => setSession(Number(v))}
                options={[{ value: "1", label: "First half" }, { value: "2", label: "Second half" }]}
              />
            </DrawerField>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <DrawerField label="From" required>
              <DatePicker value={from} onChange={setFrom} placeholder="From" />
            </DrawerField>
            <DrawerField label="To" required>
              <DatePicker value={to} onChange={setTo} placeholder="To" />
            </DrawerField>
          </div>
        )}
        <DrawerField label="Reason">
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className="input" placeholder="Why do you need this leave? (optional)" />
        </DrawerField>
        {approvers && approvers.steps.some((s) => !s.skipped) && (
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <span className="font-medium text-slate-700">Will be approved by: </span>
            {approvers.steps
              .filter((s) => !s.skipped)
              .map((s) => (s.approvers.length ? `${s.roleNames} (${s.approvers.join(" / ")})` : s.roleNames))
              .join(" → ")}
          </div>
        )}
      </div>
    </Drawer>
  );
}

function AdjustCount({ label, value, className }: { label: string; value?: number; className: string }) {
  return (
    <div className="text-center">
      <div className={`text-xl font-semibold ${className}`}>{value ?? 0}</div>
      <div className="text-[11px] text-gray-500">{label}</div>
    </div>
  );
}

/** Calendar days from `a` to `b` inclusive (YYYY-MM-DD). */
function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.round(ms / 86_400_000) + 1 : 0;
}
