"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, Search } from "lucide-react";
import { Spinner } from "@/components/Spinner";
import { VyaparEmpty } from "@/components/vyapar/VyaparShell";
import { SortTh } from "@/components/vyapar/SortTh";
import { DateRangeFilter, defaultRange, inRange, type DateRange } from "@/components/vyapar/DateRangeFilter";
import { InvoiceDetailPanel } from "@/components/vyapar/InvoiceDetailPanel";
import { PaymentDetail } from "@/components/vyapar/PaymentWorkspace";
import { docLabel } from "@/components/vyapar/PartyStatement";
import { DOC_APPROVAL_TYPE, PAYMENT_APPROVAL_TYPE, useApprovalStates } from "@/lib/approvals";
import { isBackgroundRefresh, useAutoRefresh } from "@/lib/autoRefresh";
import { bookDate, inr } from "@/lib/format";
import { useTableSort } from "@/lib/useTableSort";
import { useProjects } from "@/lib/useProjects";
import * as vyapar from "@/lib/vyaparApi";
import { fullInvoiceNo } from "@/lib/vyaparApi";
import type { Invoice, Payment } from "@/lib/vyaparApi";

/**
 * Project → Transaction → Ledger.
 *
 * The whole project's books in one list — every sale, purchase, expense, payment, estimate and order
 * booked against it, newest first — so the position can be read without opening each sub-tab in
 * turn. It is the same two reads the sub-tabs make (documents and payments, pinned to the project),
 * laid out the way Vyapar's All Transactions report is. A row opens the same side panel the
 * sub-tabs open: the full entry with the party's ledger under it.
 */

type Group = "Sales" | "Purchases" | "Expenses" | "Payment In" | "Payment Out" | "Others";
const GROUPS: ("All" | Group)[] = ["All", "Sales", "Purchases", "Expenses", "Payment In", "Payment Out", "Others"];

interface Row {
  key: string;
  kind: "INVOICE" | "PAYMENT";
  id: number;
  group: Group;
  date: string | null;
  type: string;
  number: string;
  party: string;
  paymentType: string;
  amount: number;
  /** Received or paid so far; null where the entry never settles (an estimate, an order). */
  settled: number | null;
  /** Still owed on a document, or still unapplied on a payment. */
  balance: number | null;
  status: string;
  cancelled: boolean;
}

const SETTLING = new Set(["SALE", "PURCHASE", "EXPENSE", "SALE_RETURN", "PURCHASE_RETURN"]);

function groupOf(docType: string): Group {
  if (docType === "SALE") return "Sales";
  if (docType === "PURCHASE") return "Purchases";
  if (docType === "EXPENSE") return "Expenses";
  return "Others";
}

function toRows(invoices: Invoice[], payments: Payment[]): Row[] {
  const rows: Row[] = [];
  for (const i of invoices) {
    const type: string = i.docType;
    const settles = SETTLING.has(type);
    rows.push({
      key: `I${i.id}`,
      kind: "INVOICE",
      id: i.id,
      group: groupOf(type),
      date: i.invoiceDate,
      type: docLabel(type),
      number: fullInvoiceNo(i),
      party:
        type === "PARTY_TRANSFER"
          ? `${i.partyName ?? "—"} → ${i.transferToPartyName ?? "—"}`
          : (i.partyName ?? i.billingName ?? "—"),
      paymentType: settles ? i.paymentType || "—" : "—",
      amount: i.total,
      settled: settles ? i.paidAmount : null,
      balance: settles ? i.balance : null,
      status: i.cancelled ? "Cancelled" : settles ? i.status : type === "PARTY_TRANSFER" ? "Transferred" : "—",
      cancelled: i.cancelled,
    });
  }
  for (const p of payments) {
    const isIn = p.direction === "IN";
    rows.push({
      key: `P${p.id}`,
      kind: "PAYMENT",
      id: p.id,
      group: isIn ? "Payment In" : "Payment Out",
      date: p.paymentDate,
      type: isIn ? "Payment-In" : "Payment-Out",
      number: `${isIn ? "PI" : "PO"}-${p.id}`,
      party: p.partyName ?? "—",
      paymentType: p.mode || "—",
      amount: p.amount,
      settled: p.linkedAmount,
      balance: p.unusedAmount,
      // Vyapar's wording for how much of a payment has been applied to bills.
      status: p.unusedAmount <= 0 ? "Used" : p.linkedAmount > 0 ? "Partially Used" : "Unused",
      cancelled: false,
    });
  }
  return rows;
}

export function ProjectLedger({ projectId }: { projectId: number }) {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState<"All" | Group>("All");
  // The other sub-tabs open on the current year; this one is the total, so it opens on everything.
  const [range, setRange] = useState<DateRange>(() => defaultRange("All"));
  const [viewing, setViewing] = useState<{ kind: Row["kind"]; id: number } | null>(null);
  const { projects } = useProjects();
  const projectName = projects.find((p) => p.id === String(projectId))?.name ?? null;

  const load = useCallback(async () => {
    if (!isBackgroundRefresh()) setLoading(true);
    setError("");
    try {
      const [inv, pay] = await Promise.all([vyapar.getInvoices(undefined, projectId), vyapar.getPayments(undefined, projectId)]);
      setInvoices(inv);
      setPayments(pay);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the ledger.");
    } finally {
      setLoading(false);
    }
  }, [projectId]);
  useAutoRefresh(load);
  useEffect(() => {
    load();
  }, [load]);

  const all = useMemo(() => toRows(invoices, payments), [invoices, payments]);
  const inPeriod = useMemo(() => all.filter((r) => inRange(r.date, range)), [all, range]);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inPeriod.filter((r) => {
      if (group !== "All" && r.group !== group) return false;
      if (!q) return true;
      return [r.number, r.party, r.type, r.paymentType, r.date, bookDate(r.date)].some((f) => f?.toLowerCase().includes(q));
    });
  }, [inPeriod, group, search]);

  const { sorted, sortKey, sortDir, toggle } = useTableSort<Row>(
    rows,
    {
      date: (r) => r.date,
      type: (r) => r.type,
      number: (r) => r.number,
      party: (r) => r.party,
      paymentType: (r) => r.paymentType,
      amount: (r) => r.amount,
      settled: (r) => r.settled,
      balance: (r) => r.balance,
      status: (r) => r.status,
    },
    { key: "date", dir: "desc" },
  );

  // The period's position — over everything in the date range, whatever chip or search is on.
  const totals = useMemo(() => {
    const t = { sales: 0, purchases: 0, expenses: 0, moneyIn: 0, moneyOut: 0, toCollect: 0, toPay: 0 };
    for (const r of inPeriod) {
      if (r.cancelled) continue;
      if (r.group === "Sales") {
        t.sales += r.amount;
        t.toCollect += r.balance ?? 0;
      } else if (r.group === "Purchases") {
        t.purchases += r.amount;
        t.toPay += r.balance ?? 0;
      } else if (r.group === "Expenses") {
        t.expenses += r.amount;
        t.toPay += r.balance ?? 0;
      } else if (r.group === "Payment In") t.moneyIn += r.amount;
      else if (r.group === "Payment Out") t.moneyOut += r.amount;
    }
    return t;
  }, [inPeriod]);

  const viewInvoice = viewing?.kind === "INVOICE" ? (invoices.find((i) => i.id === viewing.id) ?? null) : null;
  const viewPayment = viewing?.kind === "PAYMENT" ? (payments.find((p) => p.id === viewing.id) ?? null) : null;
  const approvalType = viewInvoice ? (DOC_APPROVAL_TYPE[viewInvoice.docType] ?? null) : viewPayment ? PAYMENT_APPROVAL_TYPE : null;
  const approvalIds = useMemo(() => (viewing ? [viewing.id] : []), [viewing]);
  const { states: approvals, reload: reloadApprovals } = useApprovalStates(approvalType, approvalIds);
  const approvalChanged = () => {
    void reloadApprovals();
    load();
  };

  return (
    <div className="animate-fade-in space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-gray-800">Ledger</h2>
        <span className="text-xs text-gray-400">Every entry booked on this project. Click a row for the full entry and the party&apos;s ledger.</span>
      </div>

      <DateRangeFilter value={range} onChange={setRange} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Tile label="Sales" value={totals.sales} />
        <Tile label="Purchases" value={totals.purchases} />
        <Tile label="Expenses" value={totals.expenses} />
        <Tile label="Payment In" value={totals.moneyIn} tone="good" />
        <Tile label="Payment Out" value={totals.moneyOut} tone="bad" />
        <Tile label="To collect" value={totals.toCollect} tone="good" />
        <Tile label="To pay" value={totals.toPay} tone="bad" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 transition-colors duration-150 focus-within:border-cyan-500">
          <Search size={15} className="text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search number, party or type…"
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>
        {GROUPS.map((g) => (
          <button
            key={g}
            onClick={() => setGroup(g)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-all duration-150 ${
              group === g ? "bg-navy text-white shadow-sm" : "bg-white text-gray-600 ring-1 ring-gray-200 hover:bg-gray-50"
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      {error && <div className="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-600">{error}</div>}

      {loading ? (
        <div className="flex min-h-[240px] items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white text-sm text-gray-400">
          <Spinner size={16} className="text-brand-accent" /> Loading…
        </div>
      ) : all.length === 0 ? (
        <VyaparEmpty icon={BookOpen} title="Nothing booked on this project yet" hint="Sales, purchases, payments and expenses entered here will all show in this ledger." />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full min-w-[960px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50 text-left text-gray-500">
                <SortTh label="Date" sortKey="date" activeKey={sortKey} dir={sortDir} onSort={toggle} />
                <SortTh label="Type" sortKey="type" activeKey={sortKey} dir={sortDir} onSort={toggle} />
                <SortTh label="Number" sortKey="number" activeKey={sortKey} dir={sortDir} onSort={toggle} />
                <SortTh label="Party Name" sortKey="party" activeKey={sortKey} dir={sortDir} onSort={toggle} />
                <SortTh label="Payment Type" sortKey="paymentType" activeKey={sortKey} dir={sortDir} onSort={toggle} />
                <SortTh label="Total" sortKey="amount" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" />
                <SortTh label="Received / Paid" sortKey="settled" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" />
                <SortTh label="Balance / Unused" sortKey="balance" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" />
                <SortTh label="Status" sortKey="status" activeKey={sortKey} dir={sortDir} onSort={toggle} />
              </tr>
            </thead>
            <tbody>
              {sorted.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center">
                    <div className="text-sm font-medium text-gray-600">Nothing matches</div>
                    <div className="mt-1 text-xs text-gray-400">No entries for this search, date or filter.</div>
                    <button
                      onClick={() => {
                        setSearch("");
                        setGroup("All");
                        setRange(defaultRange("All"));
                      }}
                      className="mt-3 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-600 hover:border-brand-accent hover:text-brand-accent"
                    >
                      Clear filters
                    </button>
                  </td>
                </tr>
              )}
              {sorted.map((r) => (
                <tr
                  key={r.key}
                  onClick={() => setViewing({ kind: r.kind, id: r.id })}
                  className="cursor-pointer border-b border-gray-50 transition-colors duration-150 last:border-b-0 even:bg-gray-50/40 hover:bg-cyan-50/40"
                >
                  <td className="px-4 py-2.5 whitespace-nowrap text-gray-600">{bookDate(r.date)}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap text-gray-700">{r.type}</td>
                  <td className={`px-4 py-2.5 font-medium text-gray-800 ${r.cancelled ? "line-through decoration-rose-400" : ""}`}>
                    <button type="button" className="text-left hover:text-brand-accent hover:underline">
                      {r.number || "—"}
                    </button>
                  </td>
                  <td className="px-4 py-2.5 text-gray-700">
                    <button type="button" className="text-left hover:text-brand-accent hover:underline">
                      {r.party}
                    </button>
                  </td>
                  <td className="px-4 py-2.5 text-gray-600">{r.paymentType}</td>
                  <td className="px-4 py-2.5 text-right font-medium whitespace-nowrap text-gray-800">{inr(r.amount)}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap text-gray-600">{r.settled == null ? "—" : inr(r.settled)}</td>
                  <td
                    className={`px-4 py-2.5 text-right whitespace-nowrap ${
                      r.balance && r.balance > 0 ? (r.kind === "PAYMENT" ? "font-medium text-amber-600" : "font-medium text-rose-600") : "text-gray-400"
                    }`}
                  >
                    {r.balance == null ? "—" : inr(r.balance)}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusText status={r.status} />
                  </td>
                </tr>
              ))}
            </tbody>
            {sorted.length > 0 && (
              <tfoot>
                <tr className="border-t border-gray-200 bg-gray-50 text-gray-700">
                  <td className="px-4 py-2.5 font-semibold" colSpan={9}>
                    {sorted.length} {sorted.length === 1 ? "entry" : "entries"}
                    {group !== "All" && (
                      <span className="ml-3 font-normal text-gray-500">
                        {group} total: <span className="font-semibold text-gray-800">{inr(sorted.filter((r) => !r.cancelled).reduce((s, r) => s + r.amount, 0))}</span>
                      </span>
                    )}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}

      {viewInvoice && (
        <InvoiceDetailPanel
          invoice={viewInvoice}
          projectId={projectId}
          projectName={projectName}
          approvalType={approvalType}
          approval={approvals[viewInvoice.id]}
          onApprovalChanged={approvalChanged}
          onClose={() => setViewing(null)}
        />
      )}
      {viewPayment && (
        <PaymentDetail
          payment={viewPayment}
          projectName={projectName}
          withLedger
          ledgerProjectId={projectId}
          approval={approvals[viewPayment.id]}
          onApprovalChanged={approvalChanged}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: number; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-4 py-3">
      <div className="text-xs text-gray-500">{label}</div>
      <div className={`mt-0.5 text-base font-semibold ${tone === "good" ? "text-emerald-600" : tone === "bad" ? "text-rose-600" : "text-gray-800"}`}>
        {inr(value)}
      </div>
    </div>
  );
}

function StatusText({ status }: { status: string }) {
  const cls =
    status === "Paid" || status === "Used"
      ? "text-emerald-600"
      : status === "Partial" || status === "Partially Used" || status === "Unused"
        ? "text-amber-600"
        : status === "Unpaid"
          ? "text-rose-600"
          : status === "Cancelled"
            ? "text-gray-400 line-through"
            : "text-gray-500";
  return <span className={`text-sm font-medium ${cls}`}>{status}</span>;
}
