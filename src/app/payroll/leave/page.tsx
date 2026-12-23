"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PayrollShell, PayrollEmpty } from "@/components/payroll/PayrollShell";
import { Spinner } from "@/components/Spinner";
import { LeaveStatusPill } from "@/components/payroll/LeaveStatusPill";
import { ApprovalTrail, ApprovalProgressPill } from "@/components/approval/ApprovalTrail";
import { allLeave, decideLeave, ApiError, leavePaySplit, getAdjustmentApprovals, decideAdjustment } from "@/lib/api";
import type { ApprovalState, DayAdjustment, LeaveRequestApi, LeaveStatus } from "@/lib/api";
import { AdjustmentStatusPill } from "@/components/payroll/DayAdjustments";
import { RevokeLeaveDialog } from "@/components/payroll/RevokeLeaveDialog";
import { LeaveCancelRequestDialog } from "@/components/payroll/LeaveCancelRequestDialog";
import { Select } from "@/components/Select";
import { bookDate } from "@/lib/format";
import { dateKeyIST, formatTimeIST } from "@/lib/datetime";
import { ArrowLeftRight, Ban, CalendarDays, Check, ClipboardList, Search, UserRound, X } from "lucide-react";
import { isBackgroundRefresh, useAutoRefresh } from "@/lib/autoRefresh";

/**
 * Leave — one list, one detail pane.
 *
 * <p>This used to be two tabs: an "Approval Queue" of pending rows and an "All Requests" history.
 * Deciding on a request therefore meant approving it in one tab and going to the other to see
 * whether the person had taken six days last month. They're now the same list — the queue is just a
 * filter over it — and selecting a row opens a sidebar with the full approval ladder and audit
 * trail beside the decision buttons.
 *
 * <p>The list is also a single request now. It previously fetched every payroll member and then one
 * leave history per member, so a 90-person site cost 91 round trips to render one screen.
 */

type Filter = "AWAITING_ME" | "PENDING" | "ALL" | LeaveStatus;

const FILTERS: { key: Filter; label: string }[] = [
  { key: "AWAITING_ME", label: "Needs my approval" },
  { key: "PENDING", label: "Pending" },
  { key: "ALL", label: "All" },
  { key: "APPROVED", label: "Approved" },
  { key: "REJECTED", label: "Rejected" },
  { key: "CANCELLED", label: "Cancelled" },
];

/**
 * One row of the list: a leave request, or a Sunday adjustment request (a leave day covered by
 * working a weekly off). Both go up the same leave approval chain, so both are decided here.
 */
type Item =
  | { kind: "leave"; key: string; r: LeaveRequestApi }
  | { kind: "adj"; key: string; a: DayAdjustment };

/** Which of the filter tabs an item counts under. */
function bucket(it: Item): string {
  // A leave Super Admin cancelled after approval sits under "Cancelled" too.
  if (it.kind === "leave") return it.r.status === "REVOKED" ? "CANCELLED" : it.r.status;
  switch (it.a.status) {
    case "SCHEDULED":
    case "APPROVED":
      return "APPROVED";
    case "LAPSED":
    case "REVERSED":
      return "CANCELLED";
    default:
      return it.a.status;
  }
}
/** An employee's request to cancel an approved leave, waiting for this Super Admin. */
const cancelAsked = (it: Item) => it.kind === "leave" && !!it.r.cancelRequestOpen && !!it.r.canRevoke;
const canAct = (it: Item) => (it.kind === "leave" ? it.r.canActNow || cancelAsked(it) : !!it.a.canActNow);
/** Super Admin deciding a leave that is waiting on another role's level (server: ApprovalService.canOverride). */
const canOverride = (it: Item) => it.kind === "leave" && !it.r.canActNow && !!it.r.approval?.canOverride;
const memberOf = (it: Item) => (it.kind === "leave" ? it.r.memberName : it.a.memberName ?? "Member");
const approvalOf = (it: Item): ApprovalState | null => (it.kind === "leave" ? it.r.approval : it.a.approval ?? null);
const createdOf = (it: Item) => (it.kind === "leave" ? it.r.createdAt : it.a.createdAt) ?? "";
const dayOf = (it: Item) => (it.kind === "leave" ? it.r.fromDate : it.a.leaveDate);

const ADJ = "__adj";
const LEAVE_ONLY = "__leave";

export default function LeavePage() {
  const [rows, setRows] = useState<LeaveRequestApi[]>([]);
  const [adjs, setAdjs] = useState<DayAdjustment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("AWAITING_ME");
  const [q, setQ] = useState("");
  const [type, setType] = useState("all");
  const [order, setOrder] = useState("newest");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const asideRef = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  // Super Admin cancelling an approved leave, and what the last cancel did.
  const [revoking, setRevoking] = useState<LeaveRequestApi | null>(null);
  const [refusing, setRefusing] = useState<LeaveRequestApi | null>(null);
  const [revokeNote, setRevokeNote] = useState<{ id: number; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!isBackgroundRefresh()) setLoading(true);
    try {
      // A role may hold only one of the two (Team Leave, or Sunday Adjustments): show what it can see.
      const [leave, adj] = await Promise.allSettled([allLeave(), getAdjustmentApprovals()]);
      setRows(leave.status === "fulfilled" ? leave.value : []);
      setAdjs(adj.status === "fulfilled" ? adj.value : []);
      if (leave.status === "rejected" && adj.status === "rejected") throw leave.reason;
      setError("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to load leave requests.");
    } finally {
      setLoading(false);
    }
  }, []);
  useAutoRefresh(load);

  useEffect(() => {
    void load();
  }, [load]);

  const items = useMemo<Item[]>(
    () => [
      ...rows.map((r) => ({ kind: "leave" as const, key: `L${r.id}`, r })),
      ...adjs.map((a) => ({ kind: "adj" as const, key: `A${a.id}`, a })),
    ],
    [rows, adjs]
  );
  const awaitingMe = useMemo(() => items.filter(canAct).length, [items]);

  const types = useMemo(() => [...new Set(rows.map((r) => r.leaveTypeName))].sort(), [rows]);
  const visible = useMemo(() => {
    const query = q.trim().toLowerCase();
    const by: Record<string, (a: Item, b: Item) => number> = {
      newest: (a, b) => createdOf(b).localeCompare(createdOf(a)),
      oldest: (a, b) => createdOf(a).localeCompare(createdOf(b)),
      from: (a, b) => dayOf(a).localeCompare(dayOf(b)),
      days: (a, b) => (b.kind === "leave" ? Number(b.r.days) : 1) - (a.kind === "leave" ? Number(a.r.days) : 1),
      member: (a, b) => memberOf(a).localeCompare(memberOf(b)),
    };
    return items.filter((it) => {
      if (type === ADJ && it.kind !== "adj") return false;
      if (type === LEAVE_ONLY && it.kind !== "leave") return false;
      if (type !== "all" && type !== ADJ && type !== LEAVE_ONLY && (it.kind !== "leave" || it.r.leaveTypeName !== type)) return false;
      if (filter === "AWAITING_ME" && !canAct(it)) return false;
      if (filter !== "AWAITING_ME" && filter !== "ALL" && bucket(it) !== filter) return false;
      if (!query) return true;
      const text = it.kind === "leave"
        ? `${it.r.memberName} ${it.r.leaveTypeName} ${it.r.reason ?? ""}`
        : `${it.a.memberName ?? ""} sunday adjustment ${it.a.reason ?? ""}`;
      return text.toLowerCase().includes(query);
    }).sort(by[order]);
  }, [items, filter, q, type, order]);

  // Keep a selection alive across refreshes, and fall back to the first visible row.
  const selected = useMemo(
    () => visible.find((it) => it.key === selectedId) ?? visible[0] ?? null,
    [visible, selectedId]
  );

  async function act(action: "APPROVE" | "REJECT") {
    if (!selected) return;
    setBusy(true);
    setActionError("");
    try {
      if (selected.kind === "adj") await decideAdjustment(selected.a.id, action === "APPROVE", note.trim() || undefined);
      else await decideLeave(selected.r.id, { action, note: note.trim() || undefined });
      setNote("");
      await load();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : `Unable to ${action.toLowerCase()} — try again.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PayrollShell requireAdmin requireApprove>
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-800">Leave</h2>
            <p className="mt-0.5 text-sm text-gray-500">
              {rows.length} leave request{rows.length === 1 ? "" : "s"}
              {adjs.length > 0 && <> · {adjs.length} Sunday adjustment{adjs.length === 1 ? "" : "s"}</>}
              {awaitingMe > 0 && <span className="text-amber-600"> · {awaitingMe} waiting on you</span>}
            </p>
          </div>
          <div className="flex min-w-[240px] flex-1 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 focus-within:border-cyan-500 sm:max-w-xs">
            <Search size={15} className="text-gray-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, type or reason…"
              className="w-full bg-transparent text-sm outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="order-last ml-auto flex flex-wrap gap-2">
            <div className="w-40"><Select value={type} onChange={setType} options={[{ value: "all", label: "All requests" }, { value: LEAVE_ONLY, label: "Leave only" }, { value: ADJ, label: "Sunday adjustments" }, ...types.map((t) => ({ value: t, label: t }))]} /></div>
            <div className="w-44"><Select value={order} onChange={setOrder} options={[{ value: "newest", label: "Sort: Newest first" }, { value: "oldest", label: "Sort: Oldest first" }, { value: "from", label: "Sort: Leave date" }, { value: "days", label: "Sort: Most days" }, { value: "member", label: "Sort: Member A–Z" }]} /></div>
          </div>
          {FILTERS.map((f) => {
            const count =
              f.key === "AWAITING_ME"
                ? awaitingMe
                : f.key === "ALL"
                  ? items.length
                  : items.filter((it) => bucket(it) === f.key).length;
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
                  active
                    ? "bg-navy text-white shadow-sm"
                    : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                }`}
              >
                {f.label}
                <span className={`ml-1.5 text-xs ${active ? "text-white/70" : "text-slate-400"}`}>{count}</span>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50/60 px-3 py-2 text-sm text-rose-700">{error}</div>
        )}

        {loading ? (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        ) : items.length === 0 ? (
          <PayrollEmpty icon={ClipboardList} title="No leave requests yet" hint="Applications appear here as members submit them." />
        ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
            {/* ---- the one list ---- */}
            <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
              {visible.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-400">Nothing matches this filter.</div>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {visible.map((it) => {
                    const active = selected?.key === it.key;
                    return (
                      <li key={it.key}>
                        <button
                          onClick={() => {
                            setSelectedId(it.key);
                            setNote("");
                            setActionError("");
                            // One column on a phone: the panel is below the whole list — bring it up.
                            if (!window.matchMedia("(min-width: 1024px)").matches) {
                              setTimeout(() => asideRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
                            }
                          }}
                          className={`flex w-full items-start gap-3 px-4 py-3 text-left transition ${
                            active ? "bg-cyan-50/60 ring-1 ring-inset ring-cyan-500/20" : "hover:bg-slate-50"
                          }`}
                        >
                          <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${it.kind === "adj" ? "bg-sky-50 text-sky-500" : "bg-slate-100 text-slate-400"}`}>
                            {it.kind === "adj" ? <ArrowLeftRight size={15} /> : <UserRound size={15} />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="text-sm font-medium text-slate-800">{memberOf(it)}</span>
                              {it.kind === "leave" ? <LeaveStatusPill status={it.r.status} /> : <AdjustmentStatusPill status={it.a.status} />}
                              {it.kind === "adj" && (
                                <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">SUNDAY ADJUSTMENT</span>
                              )}
                              {it.kind === "leave" && it.r.cancelRequestOpen && (
                                <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">CANCELLATION REQUESTED</span>
                              )}
                              {canAct(it) && (
                                <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                  YOUR TURN
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                              {it.kind === "leave" ? (
                                <>
                                  <span>{it.r.leaveTypeName}</span>
                                  <span className="text-slate-300">·</span>
                                  <span className="inline-flex items-center gap-1">
                                    <CalendarDays size={11} className="text-slate-400" />
                                    {bookDate(it.r.fromDate)} → {bookDate(it.r.toDate)}
                                  </span>
                                  <span className="text-slate-300">·</span>
                                  <span>{it.r.days}d</span>
                                  {leavePaySplit(it.r) && (
                                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">{leavePaySplit(it.r)}</span>
                                  )}
                                </>
                              ) : (
                                <span className="inline-flex items-center gap-1">
                                  <CalendarDays size={11} className="text-slate-400" />
                                  {weekday(it.a.leaveDate)} leave ↔ work {weekday(it.a.workedDate)}
                                </span>
                              )}
                            </div>
                            <div className="mt-1">
                              <ApprovalProgressPill approval={approvalOf(it)} />
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* ---- detail sidebar: request + ladder + trail + actions ---- */}
            {/* KAN-72: the panel used to stretch to the list's height, so Approve / Reject sat beside
                the last request. It now stays in view (sticky) and scrolls inside itself. */}
            <aside
              ref={asideRef}
              className="scroll-mt-4 rounded-xl border border-gray-200 bg-white lg:sticky lg:top-0 lg:flex lg:max-h-[calc(100dvh-8rem)] lg:flex-col lg:self-start lg:overflow-hidden"
            >
              {!selected ? (
                <div className="p-6 text-center text-sm text-slate-400">Select a request to see its history.</div>
              ) : (
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="border-b border-gray-100 p-4">
                    {selected.kind === "leave" ? (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold text-slate-900">{selected.r.memberName}</div>
                            <div className="text-xs text-slate-500">{selected.r.leaveTypeName}</div>
                          </div>
                          <LeaveStatusPill status={selected.r.status} />
                        </div>
                        <dl className="mt-3 space-y-1.5 text-xs">
                          <Row label="Dates" value={`${bookDate(selected.r.fromDate)} → ${bookDate(selected.r.toDate)}`} />
                          <Row label="Days" value={String(selected.r.days)} />
                          <Row label="Pay" value={leavePaySplit(selected.r) ?? "Paid"} />
                          {Number(selected.r.adjustedPaidDays ?? 0) > 0 && (
                            <Row label="Covered by Sundays" value={`${selected.r.adjustedPaidDays} day(s) back in balance`} />
                          )}
                          <Row label="Applied" value={selected.r.createdAt ? formatWhen(selected.r.createdAt) : "—"} />
                        </dl>
                        {selected.r.reason && (
                          <p className="mt-3 rounded-md bg-slate-50 px-2.5 py-2 text-xs text-slate-600">{selected.r.reason}</p>
                        )}
                        {selected.r.cancelRequestOpen && (
                          <div className="mt-3 rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-800">
                            <div className="font-semibold">
                              {selected.r.memberName} asked to cancel this leave
                              {selected.r.cancelRequestedAt ? ` · ${formatWhen(selected.r.cancelRequestedAt)}` : ""}
                            </div>
                            {selected.r.cancelRequestReason && <div className="mt-0.5">{selected.r.cancelRequestReason}</div>}
                            {!selected.r.canRevoke && <div className="mt-0.5 text-amber-700">Waiting for Super Admin.</div>}
                          </div>
                        )}
                        {selected.r.status === "APPROVED" && !selected.r.cancelRequestOpen && selected.r.cancelRefusedAt && (
                          <div className="mt-3 rounded-md bg-slate-50 px-2.5 py-2 text-xs text-slate-600">
                            <div className="font-semibold">
                              Cancellation refused by {selected.r.cancelRefusedByName || "Super Admin"} · {formatWhen(selected.r.cancelRefusedAt)}
                            </div>
                            {selected.r.cancelRefuseNote && <div className="mt-0.5">{selected.r.cancelRefuseNote}</div>}
                          </div>
                        )}
                        {selected.r.status === "REVOKED" && (
                          <div className="mt-3 rounded-md bg-orange-50 px-2.5 py-2 text-xs text-orange-800">
                            <div className="font-semibold">
                              Cancelled by {selected.r.revokedByName || "Super Admin"}
                              {selected.r.revokedAt ? ` · ${formatWhen(selected.r.revokedAt)}` : ""}
                            </div>
                            {selected.r.revokeReason && <div className="mt-0.5">{selected.r.revokeReason}</div>}
                          </div>
                        )}
                        {revokeNote?.id === selected.r.id && (
                          <p className="mt-2 rounded-md bg-emerald-50 px-2.5 py-2 text-xs text-emerald-800">{revokeNote.text}</p>
                        )}
                      </>
                    ) : (
                      <AdjustmentDetail a={selected.a} leave={rows.find((r) => r.id === selected.a.leaveRequestId) ?? null} />
                    )}
                  </div>

                  <div className="flex-1 overflow-y-auto p-4">
                    <ApprovalTrail approval={approvalOf(selected)} />
                  </div>

                  {/* Actions live beside the history, not on a separate screen. */}
                  {bucket(selected) === "PENDING" && (
                    <div className="border-t border-gray-100 p-4">
                      {canAct(selected) || canOverride(selected) ? (
                        <>
                          {canOverride(selected) && (
                            <p className="mb-2 rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-800">
                              Waiting on {approvalOf(selected)?.awaitingRoleNames ?? "another level"}. As Super Admin you can
                              decide it now — approving passes every remaining level.
                            </p>
                          )}
                          <textarea
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            rows={2}
                            placeholder="Add a note (optional)"
                            className="w-full resize-none rounded-lg border border-slate-200 px-2.5 py-2 text-sm outline-none focus:border-cyan-500"
                          />
                          {actionError && <p className="mt-1.5 text-xs text-rose-600">{actionError}</p>}
                          <div className="mt-2 flex gap-2">
                            <button
                              disabled={busy}
                              onClick={() => act("APPROVE")}
                              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <Check size={15} /> {canOverride(selected) ? "Approve now" : "Approve"}
                            </button>
                            <button
                              disabled={busy}
                              onClick={() => act("REJECT")}
                              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
                            >
                              <X size={15} /> Reject
                            </button>
                          </div>
                        </>
                      ) : (
                        <p className="text-xs text-slate-400">
                          {approvalOf(selected)?.awaitingRoleNames
                            ? `Waiting on ${approvalOf(selected)!.awaitingRoleNames}. You can't act at this level.`
                            : selected.kind === "adj" && selected.a.assignedApproverName
                              ? `Waiting for ${selected.a.assignedApproverName}.`
                              : "You can't act on this request."}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Super Admin only: take back an approved leave (for example a test request approved by mistake). */}
                  {selected.kind === "leave" && selected.r.status === "APPROVED" && selected.r.canRevoke && (
                    <div className="border-t border-gray-100 p-4">
                      {selected.r.cancelRequestOpen ? (
                        <div className="flex gap-2">
                          <button
                            onClick={() => setRevoking(selected.r)}
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-rose-700"
                          >
                            <Ban size={15} /> Accept &amp; cancel
                          </button>
                          <button
                            onClick={() => setRefusing(selected.r)}
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-600 transition hover:bg-gray-50"
                          >
                            <X size={15} /> Refuse
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setRevoking(selected.r)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm font-semibold text-rose-600 transition hover:bg-rose-50"
                        >
                          <Ban size={15} /> Cancel leave
                        </button>
                      )}
                      <p className="mt-1.5 text-center text-[11px] text-slate-400">Super Admin only · days go back to the balance</p>
                    </div>
                  )}
                </div>
              )}
            </aside>
          </div>
        )}
      </div>
      {refusing && (
        <LeaveCancelRequestDialog
          mode="refuse"
          leave={refusing}
          onClose={() => setRefusing(null)}
          onDone={async () => { setRefusing(null); await load(); }}
        />
      )}
      {revoking && (
        <RevokeLeaveDialog
          leave={revoking}
          onClose={() => setRevoking(null)}
          onDone={async (res) => {
            setRevoking(null);
            const parts = [
              res.paidDaysRestored > 0 ? `${res.paidDaysRestored} paid day(s) back in the balance` : "No paid days to give back",
              `${res.restoredDates.length} day(s) cleared on the calendar`,
            ];
            if (res.keptDays.length) parts.push(`kept as changed after approval: ${res.keptDays.join(", ")}`);
            setRevokeNote({ id: res.leave.id, text: `Leave cancelled. ${parts.join(" · ")}.` });
            // Follow it to the Cancelled tab so the result stays on screen.
            setFilter("CANCELLED");
            setSelectedId(`L${res.leave.id}`);
            await load();
          }}
        />
      )}
    </PayrollShell>
  );
}

/** "Thu 17 Dec" */
function weekday(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

/** The request side of a Sunday adjustment: which leave day, which Sunday, and what approval does. */
function AdjustmentDetail({ a, leave }: { a: DayAdjustment; leave: LeaveRequestApi | null }) {
  const prev = a.leavePrevCode === "PL" ? "Paid leave" : a.leavePrevCode === "L" ? "Unpaid leave" : a.leavePrevCode === "A" ? "Absent" : a.leavePrevCode ?? leave?.leaveTypeName ?? "—";
  const sundayState =
    a.status === "APPROVED" ? "Worked — leave day now Adjusted (AD)"
      : a.status === "LAPSED" ? "Not worked — request lapsed"
        : a.workedDate < todayIso() ? "Already passed" : "Still ahead";
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-semibold text-slate-900">{a.memberName}</div>
          <div className="text-xs text-sky-700">Sunday adjustment</div>
        </div>
        <AdjustmentStatusPill status={a.status} />
      </div>
      <dl className="mt-3 space-y-1.5 text-xs">
        <Row label="Leave day" value={`${weekday(a.leaveDate)} · ${prev}`} />
        <Row label="Works instead" value={`${weekday(a.workedDate)} · ${sundayState}`} />
        {leave && <Row label="Leave" value={`${leave.leaveTypeName} · ${bookDate(leave.fromDate)} → ${bookDate(leave.toDate)}`} />}
        <Row label="Requested by" value={a.requestedByName ?? a.memberName ?? "—"} />
        <Row label="Applied" value={a.createdAt ? formatWhen(a.createdAt) : "—"} />
      </dl>
      {a.reason && <p className="mt-3 rounded-md bg-slate-50 px-2.5 py-2 text-xs text-slate-600">{a.reason}</p>}
      <p className="mt-3 rounded-md bg-sky-50 px-2.5 py-2 text-[11px] leading-relaxed text-sky-800">
        Once approved and the Sunday is worked, {weekday(a.leaveDate)} counts as an Adjusted day and is paid as a
        working day{a.leavePrevCode === "PL" ? "; the paid leave goes back to the balance" : ""}. The Sunday is then
        paid as a normal weekly off.
      </p>
    </>
  );
}

function todayIso(): string {
  return dateKeyIST();
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-slate-400">{label}</dt>
      <dd className="font-medium text-slate-700">{value}</dd>
    </div>
  );
}

function formatWhen(iso: string): string {
  // DD/MM/YYYY, HH:MM in IST (KAN-101).
  const key = dateKeyIST(iso);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? `${bookDate(key)}, ${formatTimeIST(iso)}` : iso;
}
