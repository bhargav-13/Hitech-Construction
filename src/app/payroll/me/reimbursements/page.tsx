"use client";

import { useState } from "react";
import { PayrollShell, PayrollEmpty, StatCard } from "@/components/payroll/PayrollShell";
import { Spinner } from "@/components/Spinner";
import { Drawer } from "@/components/Drawer";
import { Select } from "@/components/Select";
import { DatePicker } from "@/components/DatePicker";
import { useMyReimbursements } from "@/lib/usePayrollLive";
import { ApiError } from "@/lib/api";
import type { ReimbStatus } from "@/lib/api";
import { claimApproverText } from "@/lib/claims";
import { inr } from "@/lib/format";
import { CircleCheck, Clock, Plus, Receipt, Wallet } from "lucide-react";
import { useTableSort } from "@/lib/useTableSort";
import { SortTh } from "@/components/vyapar/SortTh";
import type { ReimbursementApi } from "@/lib/api";
import { todayIST } from "@/lib/datetime";
import { ModuleAttachments, PendingAttachmentList, usePendingAttachments } from "@/components/files/ModuleAttachments";

const STATUS_STYLE: Record<ReimbStatus, string> = {
  PENDING: "bg-amber-50 text-amber-700",
  APPROVED: "bg-blue-50 text-blue-700",
  REJECTED: "bg-rose-50 text-rose-700",
  PAID: "bg-emerald-50 text-emerald-700",
};
const EXPENSE_TYPES = ["Travel", "Fuel", "Site Supplies", "Food & Lodging", "Tools", "Medical", "Other"];

/** My Reimbursements — self-service, backed by the real reimbursements API. */
const MY_CLAIM_SORT = {
  type: (r: ReimbursementApi) => r.expenseType,
  date: (r: ReimbursementApi) => r.expenseDate,
  requested: (r: ReimbursementApi) => Number(r.requestedAmount),
  approved: (r: ReimbursementApi) => (r.approvedAmount == null ? null : Number(r.approvedAmount)),
  status: (r: ReimbursementApi) => r.status,
};

export default function MyReimbursementsPage() {
  const { rows, loading, error, create } = useMyReimbursements();
  const { sorted: sortedRows, sortKey, sortDir, toggle } = useTableSort(rows, MY_CLAIM_SORT, { key: "date", dir: "desc" });
  const [applying, setApplying] = useState(false);
  const [open, setOpen] = useState<ReimbursementApi | null>(null);
  const [actionError, setActionError] = useState("");

  const totals = {
    paid: rows.filter((r) => r.status === "PAID").reduce((a, r) => a + Number(r.approvedAmount ?? 0), 0),
    approved: rows.filter((r) => r.status === "APPROVED").reduce((a, r) => a + Number(r.approvedAmount ?? 0), 0),
    pending: rows.filter((r) => r.status === "PENDING").length,
  };

  return (
    <PayrollShell>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-800">My Reimbursements</h2>
            <p className="mt-0.5 text-sm text-gray-500">Raise expense claims and track their approval.</p>
          </div>
          <button onClick={() => setApplying(true)} className="flex items-center gap-1.5 rounded-lg bg-brand-accent px-3.5 py-2 text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-95">
            <Plus size={15} /> New Claim
          </button>
        </div>

        {actionError && <div className="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-600">{actionError}</div>}
        {error && <div className="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-600">{error}</div>}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatCard label="Paid to me" value={inr(totals.paid)} accent="green" icon={CircleCheck} />
          <StatCard label="Approved (awaiting)" value={inr(totals.approved)} accent="blue" icon={Wallet} />
          <StatCard label="Pending review" value={totals.pending} accent="amber" icon={Clock} />
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white py-16 text-sm text-gray-400">
            <Spinner size={16} className="text-brand-accent" /> Loading…
          </div>
        ) : rows.length === 0 ? (
          <PayrollEmpty icon={Receipt} title="No claims yet" hint="Raise your first reimbursement claim — travel, fuel, tools and more." action={<button onClick={() => setApplying(true)} className="rounded-lg bg-brand-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90">+ New Claim</button>} />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50 text-left text-gray-500">
                  <SortTh label="Claim" sortKey="type" activeKey={sortKey} dir={sortDir} onSort={toggle} />
                  <SortTh label="Expense Date" sortKey="date" activeKey={sortKey} dir={sortDir} onSort={toggle} />
                  <SortTh label="Requested" sortKey="requested" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" />
                  <SortTh label="Approved" sortKey="approved" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" />
                  <SortTh label="Status" sortKey="status" activeKey={sortKey} dir={sortDir} onSort={toggle} />
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((r) => (
                  <tr key={r.id} onClick={() => setOpen(r)} className="cursor-pointer border-b border-gray-50 last:border-b-0 even:bg-gray-50/40 hover:bg-cyan-50/30">
                    <td className="max-w-[260px] px-4 py-2.5">
                      <div className="font-medium text-gray-800">{r.expenseType}</div>
                      {r.description && <div className="truncate text-xs text-gray-500" title={r.description}>{r.description}</div>}
                      <div className="font-mono text-xs text-gray-400">{r.claimId}</div>
                    </td>
                    <td className="px-4 py-2.5 text-gray-600">{r.expenseDate}</td>
                    <td className="px-4 py-2.5 text-right text-gray-700">{inr(r.requestedAmount)}</td>
                    <td className="px-4 py-2.5 text-right font-medium text-gray-800">{r.approvedAmount != null ? inr(r.approvedAmount) : "—"}</td>
                    <td className="px-4 py-2.5"><span className={`rounded-md px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[r.status]}`}>{r.status}</span>
                      {r.status === "PENDING" && <div className="mt-0.5 max-w-[220px] truncate text-[11px] text-gray-500" title={claimApproverText(r)}>Waiting for {claimApproverText(r)}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {applying && (
        <ClaimDialog
          onClose={() => setApplying(false)}
          onCreate={create}
          onDone={(problem) => {
            setApplying(false);
            if (problem) setActionError(problem);
          }}
        />
      )}

      {open && (
        <Drawer title={`Claim ${open.claimId}`} onClose={() => setOpen(null)} width="max-w-lg" guardOnClose={false}>
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50/60 p-4">
              <div>
                <div className="text-base font-semibold text-gray-900">{open.expenseType}</div>
                <div className="mt-0.5 text-sm text-gray-500">
                  {open.expenseDate} · {inr(open.requestedAmount)}
                  {open.approvedAmount != null && <> · approved {inr(open.approvedAmount)}</>}
                </div>
              </div>
              <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[open.status]}`}>{open.status}</span>
            </div>
            {open.status === "PENDING" ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                Waiting for approval from <b>{claimApproverText(open)}</b>{(open.waitingFor?.length ?? 0) > 1 ? " — any one of them." : "."}
              </div>
            ) : (
              <div>
                <div className="text-[11px] tracking-wide text-gray-400 uppercase">{open.status === "REJECTED" ? "Rejected by" : "Approved by"}</div>
                <p className="mt-0.5 text-sm text-gray-800">{claimApproverText(open)}</p>
              </div>
            )}
            <div>
              <div className="text-[11px] tracking-wide text-gray-400 uppercase">Description</div>
              <p className="mt-0.5 text-sm whitespace-pre-wrap text-gray-800">{open.description?.trim() || "—"}</p>
            </div>
            {/* The claimant may add or remove files until somebody has decided on the claim. */}
            <ModuleAttachments
              module="PAYROLL_CLAIM"
              type="CLAIM"
              sourceId={open.id}
              projectId={null}
              label={`Claim ${open.claimId}`}
              party={open.memberName}
              canEdit={open.status === "PENDING" || (open.status === "APPROVED" && !!open.autoApproved)}
            />
          </div>
        </Drawer>
      )}
    </PayrollShell>
  );
}

function ClaimDialog({
  onClose,
  onCreate,
  onDone,
}: {
  onClose: () => void;
  onCreate: (body: { expenseType: string; expenseDate: string; requestedAmount: number; description: string }) => Promise<ReimbursementApi>;
  /** Called once the claim is saved; `problem` is set when its files could not all be uploaded. */
  onDone: (problem?: string) => void;
}) {
  const [description, setDescription] = useState("");
  const pending = usePendingAttachments("PAYROLL_CLAIM", { type: "CLAIM", label: "Reimbursement claim" });
  const [expenseType, setExpenseType] = useState(EXPENSE_TYPES[0]);
  const [expenseDate, setExpenseDate] = useState(todayIST());
  const [amount, setAmount] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!amount) { setError("Enter the claim amount."); return; }
    if (!description.trim()) { setError("Describe what the expense was for."); return; }
    setSaving(true);
    setError("");
    let created: ReimbursementApi;
    try {
      created = await onCreate({ expenseType, expenseDate, requestedAmount: amount, description: description.trim() });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to submit this claim.");
      setSaving(false);
      return;
    }
    try {
      await pending.flush(created.id, null);
      onDone();
    } catch (err) {
      onDone(`Claim ${created.claimId} saved, but its files didn't upload: ${err instanceof Error ? err.message : "open the claim and add them again"}.`);
    }
  }

  return (
    <Drawer title="New Reimbursement Claim" onClose={onClose} onSave={save} saveLabel={saving ? "Submitting…" : "Submit Claim"} width="max-w-md">
      <div className="space-y-4">
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium tracking-wide text-gray-400 uppercase">Expense Type</span>
          <Select value={expenseType} onChange={setExpenseType} options={EXPENSE_TYPES.map((t) => ({ value: t, label: t }))} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium tracking-wide text-gray-400 uppercase">Expense Date</span>
            <DatePicker value={expenseDate} onChange={setExpenseDate} placeholder="Date" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium tracking-wide text-gray-400 uppercase">Amount (₹) *</span>
            <input type="number" value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="input" autoFocus />
          </label>
        </div>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium tracking-wide text-gray-400 uppercase">Description *</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            maxLength={1000}
            placeholder="What was this expense for?"
            className="input resize-y"
          />
        </label>
        <PendingAttachmentList pending={pending} hint="Attach the bill or receipt. Files upload when you submit." />
        <p className="text-[11px] text-gray-400">Once submitted, the claim shows who it is waiting for. An amount within your no-approval limit, if you have one, is approved at once.</p>
      </div>
    </Drawer>
  );
}
