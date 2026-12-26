"use client";

import { Suspense, createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { VyaparShell } from "@/components/vyapar/VyaparShell";
import { VYAPAR_REPORTS, REPORT_GROUPS } from "@/lib/vyaparConfig";
import { Spinner } from "@/components/Spinner";
import { DatePicker } from "@/components/DatePicker";
import { Select } from "@/components/Select";
// `ReportDetail` is aliased: this file already has a component of that name (the report shell).
import { ReportPeriodContext, ReportSearchContext, ReportTable, type ReportColumn, type ReportDetail as ReportLineDetail } from "@/components/vyapar/ReportTable";
import { inr, qty, bookDate, toIsoDate } from "@/lib/format";
import { useVyaparProjectId } from "@/lib/projectScope";
import * as vyapar from "@/lib/vyaparApi";
import { fullInvoiceNo } from "@/lib/vyaparApi";
import { docTypeHref, txnHref } from "@/lib/vyaparLinks";
import type { CashBankTxn, Invoice, InvoiceLine, Item, Party, Payment } from "@/lib/vyaparApi";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { isBackgroundRefresh, useAutoRefresh } from "@/lib/autoRefresh";
import { todayIST } from "@/lib/datetime";
import { FitText } from "@/components/FitText";

type ReportId = string;

/** A cash/bank movement tagged with the account it belongs to, for the Bank Statement report. */
type BankLedgerRow = CashBankTxn & { accountName: string };

/** An invoice line joined to its parent document and catalogue item — the basis of most reports. */
interface LineRow {
  inv: Invoice;
  line: InvoiceLine;
  item?: Item;
  /** Line value excluding tax. */
  taxable: number;
  tax: number;
  /** What the goods cost us: qty x the item's purchase price. */
  cost: number;
}

/**
 * useSearchParams() opts the tree into client-side rendering, which Next requires be fenced off
 * behind a Suspense boundary — without it the production build fails to prerender this route.
 */
export default function VyaparReportsPage() {
  return (
    <Suspense fallback={null}>
      <ReportsIndex />
    </Suspense>
  );
}

function ReportsIndex() {
  const params = useSearchParams();
  const [open, setOpen] = useState<ReportId | null>(null);
  /** Text from the top "Search Transactions" bar (`?q=`), pre-filled into the report's search. */
  const query = params?.get("q") ?? "";

  useEffect(() => {
    const r = params?.get("r") as ReportId | null;
    if (r && VYAPAR_REPORTS.some((x) => x.id === r)) setOpen(r);
  }, [params]);

  return (
    <VyaparShell>
      {!open ? (
        <div className="animate-fade-in space-y-5">
          <div>
            <h2 className="text-base font-semibold text-gray-800">Reports</h2>
            <p className="mt-0.5 text-sm text-gray-500">
              {VYAPAR_REPORTS.length} reports, each built from your live books.
            </p>
          </div>
          {REPORT_GROUPS.map((group) => {
            const inGroup = VYAPAR_REPORTS.filter((r) => r.group === group);
            if (inGroup.length === 0) return null;
            return (
              <div key={group}>
                <div className="mb-2 text-[11px] font-semibold tracking-wide text-gray-400 uppercase">{group}</div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {inGroup.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => setOpen(r.id as ReportId)}
                      className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-4 py-3 text-left text-sm font-medium text-gray-700 transition-all duration-150 hover:-translate-y-0.5 hover:border-brand-accent hover:text-brand-accent hover:shadow-sm active:scale-[0.99]"
                    >
                      <span className="truncate">{r.title}</span>
                      <ChevronRight size={15} className="shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        // Keyed on the query so a second search from the top bar, while this report is already
        // open, starts the table over with the new text instead of keeping the old one.
        <ReportSearchContext.Provider value={query}>
          <ReportDetail key={`${open}:${query}`} id={open} onBack={() => setOpen(null)} />
        </ReportSearchContext.Provider>
      )}
    </VyaparShell>
  );
}

function ReportDetail({ id, onBack }: { id: ReportId; onBack: () => void }) {
  const meta = VYAPAR_REPORTS.find((r) => r.id === id) ?? { title: "Report", group: "", id };
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [bankTxns, setBankTxns] = useState<BankLedgerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  // The Day Book is a single-day view (Vyapar's own default): it opens on today with prev/next
  // stepping. Setting either From or To switches it to range mode and the stepper steps aside.
  const isDaybook = id === "daybook";
  const [day, setDay] = useState(() => todayIST());
  const usingRange = !!(from || to);
  const effFrom = isDaybook && !usingRange ? day : from;
  const effTo = isDaybook && !usingRange ? day : to;
  const projectId = useVyaparProjectId();
  /**
   * Whose entries the report covers — Vyapar's "All Users" picker.
   *
   * Every document records who keyed it, and on a shared login that is the only way to answer "what
   * did the site clerk book last month" or to check one person's entries. There is no equivalent
   * "All Firms" control here on purpose: a firm *is* a company in this app, the switcher in the
   * header already scopes every request to one, and a second control that could only ever show the
   * current firm would be a lie.
   */
  const [user, setUser] = useState("all");

  const load = useCallback(async () => {
    if (!isBackgroundRefresh()) setLoading(true);
    try {
      const [inv, pty, itm, pay] = await Promise.all([
        vyapar.getInvoices(undefined, projectId),
        vyapar.getParties(undefined, projectId, true),
        vyapar.getItems(projectId),
        vyapar.getPayments(undefined, projectId),
      ]);
      // KAN-70: every report reads oldest → newest, like a ledger. Sorting the sources once means
      // each report built from them inherits the order.
      setInvoices([...inv].sort((a, b) => toIsoDate(a.invoiceDate ?? "").localeCompare(toIsoDate(b.invoiceDate ?? "")) || a.id - b.id));
      setParties(pty);
      setItems(itm);
      setPayments([...pay].sort((a, b) => toIsoDate(a.paymentDate ?? "").localeCompare(toIsoDate(b.paymentDate ?? "")) || a.id - b.id));

      // Bank Statement needs the cash/bank ledger, which lives outside the documents API.
      if (id === "bank-statement") {
        const accounts = await vyapar.getBankAccounts().catch(() => []);
        const perAccount = await Promise.all(
          accounts.map((a) =>
            vyapar
              .getAccountTxns(a.id)
              .then((ts) => ts.map((t) => ({ ...t, accountName: a.name })))
              .catch(() => [] as BankLedgerRow[])
          )
        );
        const cash = await vyapar
          .getCashTxns()
          .then((ts) => ts.map((t) => ({ ...t, accountName: "Cash In Hand" })))
          .catch(() => [] as BankLedgerRow[]);
        setBankTxns([...perAccount.flat(), ...cash]);
      }
    } finally {
      setLoading(false);
    }
  }, [projectId, id]);
  useAutoRefresh(load);

  useEffect(() => {
    load();
  }, [load]);

  const inRange = useCallback(
    (date: string | null) => {
      if (!date) return true;
      // Normalize so legacy rows stored as DD/MM/YYYY still range-filter against ISO bounds.
      const d = toIsoDate(date);
      if (effFrom && d < effFrom) return false;
      if (effTo && d > effTo) return false;
      return true;
    },
    [effFrom, effTo]
  );

  /** Documents this report may see at all: the user filter, applied before anything else. */
  const scoped = useMemo(
    () => (user === "all" ? invoices : invoices.filter((i) => String(i.createdBy ?? "") === user)),
    [invoices, user],
  );
  /** Who has actually entered something, so the picker never offers an empty choice. */
  const userOptions = useMemo(() => {
    const byId = new Map<string, string>();
    for (const i of invoices) {
      if (i.createdBy == null) continue;
      byId.set(String(i.createdBy), i.createdByName ?? `User ${i.createdBy}`);
    }
    return [
      { value: "all", label: "All Users" },
      ...[...byId.entries()]
        .map(([value, label]) => ({ value, label }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    ];
  }, [invoices]);

  const sales = useMemo(() => scoped.filter((i) => i.docType === "SALE" && inRange(i.invoiceDate)), [scoped, inRange]);
  const purchases = useMemo(() => scoped.filter((i) => i.docType === "PURCHASE" && inRange(i.invoiceDate)), [scoped, inRange]);
  const paysInRange = useMemo(() => payments.filter((p) => inRange(p.paymentDate)), [payments, inRange]);

  function download(rows: (string | number)[][], head: string[]) {
    // Dates go out the Indian way (28/10/2026), the same as on screen — the file used to carry 2026-10-28.
    const dated = rows.map((r) => r.map((c) => (typeof c === "string" && /^\d{4}-\d{2}-\d{2}(T.*)?$/.test(c) ? bookDate(c) : c)));
    const csv = [head, ...dated].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `vyapar-${id}-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="animate-fade-in space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button onClick={onBack} className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm text-gray-500 transition-all duration-150 hover:bg-gray-50 active:scale-95">
            ←
          </button>
          <h2 className="text-base font-semibold text-gray-800">{meta.title}</h2>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          {isDaybook && (
            <div className="block">
              <span className="mb-1 block text-[11px] font-medium tracking-wide text-gray-400 uppercase">Day</span>
              <div className={`flex items-center gap-1.5 ${usingRange ? "opacity-40" : ""}`}>
                <button
                  onClick={() => setDay((d) => shiftDay(d, -1))}
                  disabled={usingRange}
                  title="Previous day"
                  className="rounded-lg border border-gray-200 p-2 text-gray-500 transition-all duration-150 hover:bg-gray-50 active:scale-95 disabled:cursor-not-allowed"
                >
                  <ChevronLeft size={15} />
                </button>
                <DatePicker value={day} onChange={setDay} placeholder="Day" className="min-w-[150px] py-1.5" />
                <button
                  onClick={() => setDay((d) => shiftDay(d, 1))}
                  disabled={usingRange}
                  title="Next day"
                  className="rounded-lg border border-gray-200 p-2 text-gray-500 transition-all duration-150 hover:bg-gray-50 active:scale-95 disabled:cursor-not-allowed"
                >
                  <ChevronRight size={15} />
                </button>
                <button
                  onClick={() => setDay(todayIST())}
                  disabled={usingRange}
                  className="rounded-lg border border-gray-200 px-2.5 py-2 text-xs font-medium text-gray-600 transition-all duration-150 hover:bg-gray-50 active:scale-95 disabled:cursor-not-allowed"
                >
                  Today
                </button>
              </div>
            </div>
          )}
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium tracking-wide text-gray-400 uppercase">
              {isDaybook ? "From (range)" : "From"}
            </span>
            <DatePicker value={from} onChange={setFrom} placeholder="From" className="min-w-[150px] py-1.5" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium tracking-wide text-gray-400 uppercase">
              {isDaybook ? "To (range)" : "To"}
            </span>
            <DatePicker value={to} onChange={setTo} min={from || undefined} placeholder="To" className="min-w-[150px] py-1.5" />
          </label>
          {userOptions.length > 1 && (
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium tracking-wide text-gray-400 uppercase">User</span>
              <Select value={user} onChange={setUser} options={userOptions} className="min-w-[150px]" />
            </label>
          )}
          {isDaybook && usingRange && (
            <button
              onClick={() => { setFrom(""); setTo(""); }}
              className="rounded-lg border border-gray-200 px-2.5 py-2 text-xs font-medium text-gray-600 transition-all duration-150 hover:bg-gray-50 active:scale-95"
            >
              Clear range
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex min-h-[240px] items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white text-sm text-gray-400">
          <Spinner size={16} className="text-brand-accent" /> Loading…
        </div>
      ) : (
        <ReportPeriodContext.Provider
          value={
            // Vyapar's line under the title: "Date: 30/04/2026" for one day, else the duration.
            effFrom && effTo && effFrom === effTo
              ? `Date: ${bookDate(effFrom)}`
              : effFrom || effTo
                ? `Duration: From ${effFrom ? bookDate(effFrom) : "the start"} to ${effTo ? bookDate(effTo) : "today"}`
                : undefined
          }
        >
        <ReportMetaContext.Provider
          value={{
            title: meta.title,
            filename: meta.title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
            user: userOptions.find((o) => o.value === user)?.label ?? "All Users",
          }}
        >
          <ReportBody
            id={id}
            sales={sales}
            purchases={purchases}
            parties={parties}
            items={items}
            payments={paysInRange}
            allInvoices={scoped.filter((i) => inRange(i.invoiceDate))}
            bankTxns={bankTxns.filter((t) => inRange(t.date))}
            onDownload={download}
          />
        </ReportMetaContext.Provider>
        </ReportPeriodContext.Provider>
      )}
    </div>
  );
}

function ReportBody({
  id,
  sales,
  purchases,
  parties,
  items,
  payments,
  allInvoices,
  bankTxns,
  onDownload,
}: {
  id: ReportId;
  sales: Invoice[];
  purchases: Invoice[];
  parties: Party[];
  items: Item[];
  payments: Payment[];
  allInvoices: Invoice[];
  bankTxns: BankLedgerRow[];
  onDownload: (rows: (string | number)[][], head: string[]) => void;
}) {
  const TOOLTIP = { borderRadius: 8, border: "1px solid #eee", fontSize: 12 } as const;
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  // "User: All Users" — the line Vyapar prints under the period on its transaction reports.
  const userLine = `User: ${useContext(ReportMetaContext).user}`;

  /** Flatten documents into priced lines joined to the catalogue — the basis of most reports. */
  const lineRows = useCallback(
    (invs: Invoice[]): LineRow[] =>
      invs.flatMap((inv) =>
        inv.lines.map((line) => {
          const item = line.itemId != null ? itemById.get(line.itemId) : undefined;
          const taxable = line.taxPercent ? line.amount / (1 + line.taxPercent / 100) : line.amount;
          return {
            inv,
            line,
            item,
            taxable,
            tax: line.amount - taxable,
            cost: (item?.purchasePrice ?? 0) * line.quantity,
          };
        })
      ),
    [itemById]
  );

  const saleLines = useMemo(() => lineRows(sales), [lineRows, sales]);
  const purchaseLines = useMemo(() => lineRows(purchases), [lineRows, purchases]);
  const expenses = useMemo(() => allInvoices.filter((i) => i.docType === "EXPENSE"), [allInvoices]);

  const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
  const taxableOf = (i: Invoice) => i.total - i.taxAmount;

  // ---------------------------------------------------------------- Transaction

  if (id === "sale" || id === "purchase") {
    const rows = id === "sale" ? sales : purchases;
    const total = sum(rows.map((i) => i.total));
    const paid = sum(rows.map((i) => i.paidAmount));
    const byParty = new Map<string, number>();
    rows.forEach((i) => byParty.set(i.partyName ?? "—", (byParty.get(i.partyName ?? "—") ?? 0) + i.total));
    const chart = [...byParty.entries()].map(([name, value]) => ({ name: name.slice(0, 14), value })).slice(0, 10);

    return (
      <>
        <SummaryStrip
          stats={[
            { label: "Documents", value: String(rows.length) },
            { label: "Total", value: inr(total) },
            { label: id === "sale" ? "Received" : "Paid", value: inr(paid) },
            { label: "Outstanding", value: inr(total - paid) },
          ]}
          onDownload={() =>
            onDownload(
              rows.map((i) => [i.invoiceDate ?? "", fullInvoiceNo(i), i.partyName ?? "", i.total, i.paidAmount, i.balance, i.status]),
              ["Date", "Invoice", "Party", "Total", "Paid", "Balance", "Status"]
            )
          }
        />
        <ChartCard title={`${id === "sale" ? "Sales" : "Purchases"} by party`}>
          <BarChart data={chart} margin={{ top: 5, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#f1f1ef" />
            <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={TOOLTIP} formatter={(v) => [inr(Number(v)), "Amount"]} />
            <Bar dataKey="value" fill={id === "sale" ? "#e11d48" : "#6366f1"} radius={[5, 5, 0, 0]} maxBarSize={40} />
          </BarChart>
        </ChartCard>
        <ReportTable
          title={id === "sale" ? "Sale Report" : "Purchase Report"}
          filename={id}
          minWidth={1100}
          columns={txnReportColumns(id, parties)}
          rows={rows}
          detail={txnReportDetail(itemById, rows.some((i) => i.lines.some((l) => l.taxPercent)))}
          rowHref={(i) => docTypeHref(i.docType, i.id)}
          upperHead
          metaAfter={[userLine]}
          grandTotal={(shown) => `Total ${id === "sale" ? "Sale" : "Purchase"}: ${inr(sum(shown.map((i) => i.total)))}`}
        />
      </>
    );
  }

  if (id === "daybook") {
    // Everything that happened, documents and payments together, oldest first (KAN-70) — in Vyapar's
    // own Day Book columns, with each bill's items, Sub Total and Description under it.
    type Entry = {
      key: string;
      privateBook?: boolean | null;
      date: string | null;
      name: string;
      refNo: string;
      type: string;
      paymentType: string;
      total: number;
      received: number | null;
      paid: number | null;
      balance: number | null;
      invoice: Invoice | null;
      note: string | null;
      href: string | null;
    };
    const moneyIn = (t: string) => t === "SALE" || t === "PURCHASE_RETURN";
    const moneyOut = (t: string) => t === "PURCHASE" || t === "SALE_RETURN" || t === "EXPENSE";
    const entries: Entry[] = [
      ...allInvoices
        .filter((i) => moneyIn(i.docType) || moneyOut(i.docType))
        .map((i) => ({
          key: `i${i.id}`,
          privateBook: i.privateBook,
          date: i.invoiceDate,
          // An expense is listed under its category, the way Vyapar's Day Book shows it.
          name: (i.docType === "EXPENSE" ? i.lines[0]?.itemName : null) ?? i.partyName ?? i.billingName ?? "—",
          refNo: fullInvoiceNo(i),
          type: DAYBOOK_TYPE[i.docType] ?? vyapar.DOC_LABEL[i.docType],
          paymentType: i.paidAmount > 0 || i.isCash ? i.paymentType : "Credit",
          total: i.total,
          received: moneyIn(i.docType) ? i.paidAmount : null,
          paid: moneyOut(i.docType) ? i.paidAmount : null,
          balance: i.balance,
          invoice: i.docType === "EXPENSE" ? null : i,
          note: i.description?.trim() || i.notes?.trim() || null,
          href: docTypeHref(i.docType, i.id),
        })),
      ...payments.map((p) => ({
        key: `p${p.id}`,
        privateBook: p.privateBook,
        date: p.paymentDate,
        name: p.partyName ?? "—",
        refNo: "",
        type: p.direction === "IN" ? "Payment-In" : "Payment-Out",
        paymentType: p.mode,
        total: p.amount,
        received: p.direction === "IN" ? p.amount : null,
        paid: p.direction === "OUT" ? p.amount : null,
        balance: null,
        invoice: null,
        note: p.notes?.trim() || null,
        href: txnHref(p.direction === "IN" ? "Payment-In" : "Payment-Out", p.id),
      })),
    ].sort((a, b) => toIsoDate(a.date ?? "").localeCompare(toIsoDate(b.date ?? "")));
    const inSum = sum(entries.map((e) => e.received ?? 0));
    const outSum = sum(entries.map((e) => e.paid ?? 0));
    const money = (v: number | null) => (v == null ? "" : inr(v));
    const columns: ReportColumn<Entry>[] = [
      { key: "date", label: "Date", value: (e) => fmt(e.date), sortValue: (e) => toIsoDate(e.date ?? ""), printOptional: true },
      // Vyapar's printed Day Book: Name · Ref No. · Type · Payment Type · Total · Money in · Money out.
      { key: "name", label: "Name", value: (e) => e.name },
      { key: "refNo", label: "Ref No.", value: (e) => e.refNo },
      { key: "type", label: "Type", value: (e) => e.type, type: "select" },
      { key: "paymentType", label: "Payment Type", value: (e) => e.paymentType, type: "select" },
      { key: "total", label: "Total", value: (e) => inr(e.total), sortValue: (e) => e.total, type: "number", align: "right" },
      { key: "received", label: "Money in", value: (e) => money(e.received), sortValue: (e) => e.received, type: "number", align: "right" },
      { key: "paid", label: "Money out", value: (e) => money(e.paid), sortValue: (e) => e.paid, type: "number", align: "right" },
      // Not on Vyapar's print-out; on screen, and one tick away in Print options.
      { key: "balance", label: "Balance Amount", value: (e) => money(e.balance), sortValue: (e) => e.balance, type: "number", align: "right", printOptional: true },
    ];
    const detail: ReportLineDetail<Entry> = {
      label: "Item details and descriptions",
      defaultOn: true,
      head: ["#", "Item name", "HSN/ SAC", "Quantity", "Unit", "Price/ Unit", "Amount"],
      alignRightFrom: 3,
      indentCol: 1,
      rows: (e) => {
        const lines = e.invoice?.lines ?? [];
        if (!lines.length) return [];
        return [
          ...lines.map((l, n) => [
            n + 1,
            l.itemName,
            l.hsn?.trim() || (l.itemId != null ? (itemById.get(l.itemId)?.hsn ?? "") : ""),
            qty(l.quantity),
            l.unit ?? "",
            inr(l.rate),
            inr(l.amount),
          ]),
          ["", "Total", "", qty(sum(lines.map((l) => l.quantity))), "", "", inr(sum(lines.map((l) => l.amount)))],
        ];
      },
      footer: (e) => (e.invoice?.lines.length ? [["Sub Total", inr(e.invoice.subTotal)]] : []),
      note: (e) => e.note,
    };
    // The print-out carries Name … Money out; Date is on screen only (the period is in the heading).
    // The two closing rows are built against whichever columns are being printed, so the figures
    // stay under Money in / Money out when the print picker adds or drops a column.
    const closing = (keys: string[]) => {
      const line = (label: string, at: Record<string, string>) => keys.map((k, i) => (i === 0 ? label : (at[k] ?? "")));
      const last = keys.includes("paid") ? "paid" : keys[keys.length - 1];
      return [
        line("Total", { received: inr(inSum), paid: inr(outSum) }),
        line("Total Money In - Total Money Out", { [last]: inr(inSum - outSum) }),
      ];
    };
    return (
      <>
        <SummaryStrip
          stats={[
            { label: "Entries", value: String(entries.length) },
            { label: "Money in", value: inr(inSum) },
            { label: "Money out", value: inr(outSum) },
            { label: "Money In - Money Out", value: inr(inSum - outSum) },
          ]}
          onDownload={() =>
            onDownload(
              entries.map((e) => [e.date ?? "", e.name, e.type, e.paymentType, e.total, e.received ?? "", e.paid ?? "", e.balance ?? ""]),
              ["Date", "Name", "Txn Type", "Payment Type", "Total Amount", "Received Amount", "Paid Amount", "Balance Amount"],
            )
          }
        />
        <ReportTable
          title="DayBook Report"
          filename="day-book"
          minWidth={1000}
          columns={columns}
          rows={entries}
          detail={detail}
          rowHref={(e) => e.href}
          totals={closing}
        />
      </>
    );
  }

  if (id === "profit-loss") {
    const saleTaxable = sum(sales.map(taxableOf));
    const saleReturnTaxable = sum(allInvoices.filter((i) => i.docType === "SALE_RETURN").map(taxableOf));
    const purchaseTaxable = sum(purchases.map(taxableOf));
    const purchaseReturnTaxable = sum(allInvoices.filter((i) => i.docType === "PURCHASE_RETURN").map(taxableOf));
    const expenseTaxable = sum(expenses.map(taxableOf));
    const netSales = saleTaxable - saleReturnTaxable;
    const netPurchases = purchaseTaxable - purchaseReturnTaxable;
    const grossProfit = netSales - netPurchases;
    const netProfit = grossProfit - expenseTaxable;
    const rows: [string, number, boolean][] = [
      ["Sales", saleTaxable, false],
      ["Less: Sale Returns", -saleReturnTaxable, false],
      ["Net Sales", netSales, true],
      ["Purchases", -purchaseTaxable, false],
      ["Less: Purchase Returns", purchaseReturnTaxable, false],
      ["Net Purchases", -netPurchases, true],
      ["Gross Profit", grossProfit, true],
      ["Indirect Expenses", -expenseTaxable, false],
      ["Net Profit", netProfit, true],
    ];
    return (
      <>
        <SummaryStrip
          stats={[
            { label: "Net sales", value: inr(netSales) },
            { label: "Gross profit", value: inr(grossProfit) },
            { label: "Expenses", value: inr(expenseTaxable) },
            { label: "Net profit", value: inr(netProfit) },
          ]}
          onDownload={() => onDownload(rows.map(([l, v]) => [l, v]), ["Line", "Amount"])}
        />
        <p className="px-1 text-xs text-gray-400">All figures exclude GST, which is a pass-through and not income or expense.</p>
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          <table className="w-full border-collapse text-sm">
            <tbody>
              {rows.map(([label, value, strong]) => (
                <tr key={label} className={`border-b border-gray-50 last:border-b-0 ${strong ? "bg-gray-50/60" : ""}`}>
                  <td className={`px-4 py-2.5 ${strong ? "font-semibold text-gray-800" : "text-gray-600"}`}>{label}</td>
                  <td className={`px-4 py-2.5 text-right ${strong ? "font-semibold" : ""} ${value < 0 ? "text-rose-600" : "text-gray-800"}`}>
                    {inr(value)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  if (id === "bill-wise-profit") {
    const rows = sales.map((inv) => {
      const ls = saleLines.filter((l) => l.inv.id === inv.id);
      const revenue = sum(ls.map((l) => l.taxable));
      const cost = sum(ls.map((l) => l.cost));
      return { inv, revenue, cost, profit: revenue - cost };
    });
    const totalProfit = sum(rows.map((r) => r.profit));
    const known = rows.filter((r) => r.cost > 0);
    return (
      <>
        <SummaryStrip
          stats={[
            { label: "Invoices", value: String(rows.length) },
            { label: "Revenue (excl. tax)", value: inr(sum(rows.map((r) => r.revenue))) },
            { label: "Cost of goods", value: inr(sum(rows.map((r) => r.cost))) },
            { label: "Profit", value: inr(totalProfit) },
          ]}
          onDownload={() => onDownload(rows.map((r) => [r.inv.invoiceDate ?? "", fullInvoiceNo(r.inv), r.inv.partyName ?? "", r.revenue, r.cost, r.profit]), ["Date", "Invoice", "Party", "Revenue", "Cost", "Profit"])}
        />
        {known.length < rows.length && (
          <p className="px-1 text-xs text-amber-600">
            Cost is taken from each item&apos;s purchase price. {rows.length - known.length} invoice(s) have no costed items, so their profit equals revenue.
          </p>
        )}
        <SimpleTable
          head={["Date", "Invoice", "Party", "Revenue", "Cost", "Profit"]}
          rows={rows.map((r) => tagged(r.inv, [fmt(r.inv.invoiceDate), fullInvoiceNo(r.inv), r.inv.partyName ?? "—", inr(r.revenue), inr(r.cost), inr(r.profit)]))}
          links={rows.map((r) => docTypeHref(r.inv.docType, r.inv.id))}
          alignRight={[3, 4, 5]}
        />
      </>
    );
  }

  if (id === "cash-flow") {
    const byDate = new Map<string, { in: number; out: number }>();
    const bump = (d: string | null, dir: "in" | "out", amt: number) => {
      const key = (d ?? "").slice(0, 10) || "—";
      const cur = byDate.get(key) ?? { in: 0, out: 0 };
      cur[dir] += amt;
      byDate.set(key, cur);
    };
    payments.forEach((p) => bump(p.paymentDate, p.direction === "IN" ? "in" : "out", p.amount));
    const rows = [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const inSum = sum(rows.map(([, v]) => v.in));
    const outSum = sum(rows.map(([, v]) => v.out));
    const chart = [...rows].map(([d, v]) => ({ name: d.slice(8, 10) + "/" + d.slice(5, 7), In: v.in, Out: v.out }));
    return (
      <>
        <SummaryStrip
          stats={[
            { label: "Money in", value: inr(inSum) },
            { label: "Money out", value: inr(outSum) },
            { label: "Net cash flow", value: inr(inSum - outSum) },
          ]}
          onDownload={() => onDownload(rows.map(([d, v]) => [d, v.in, v.out, v.in - v.out]), ["Date", "In", "Out", "Net"])}
        />
        {chart.length > 0 && (
          <ChartCard title="Cash in vs out">
            <BarChart data={chart} margin={{ top: 5, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#f1f1ef" />
              <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={TOOLTIP} formatter={(v) => [inr(Number(v)), ""]} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="In" fill="#0ca30c" radius={[5, 5, 0, 0]} maxBarSize={26} />
              <Bar dataKey="Out" fill="#e11d48" radius={[5, 5, 0, 0]} maxBarSize={26} />
            </BarChart>
          </ChartCard>
        )}
        <SimpleTable
          head={["Date", "Money In", "Money Out", "Net"]}
          rows={rows.map(([d, v]) => [fmt(d), inr(v.in), inr(v.out), inr(v.in - v.out)])}
          alignRight={[1, 2, 3]}
        />
      </>
    );
  }

  // ---------------------------------------------------------------- Expense

  if (id === "expense" || id === "expense-category" || id === "expense-item") {
    // An expense's category lives in `notes` (the backend has no dedicated column yet), matching
    // how the Expenses screen stores it.
    const catOf = (e: Invoice) => e.notes?.trim() || "Uncategorised";

    if (id === "expense-category") {
      const map = new Map<string, { count: number; total: number; balance: number }>();
      expenses.forEach((e) => {
        const k = catOf(e);
        const cur = map.get(k) ?? { count: 0, total: 0, balance: 0 };
        cur.count += 1;
        cur.total += e.total;
        cur.balance += e.balance;
        map.set(k, cur);
      });
      const rows = [...map.entries()].sort((a, b) => b[1].total - a[1].total);
      const chart = rows.slice(0, 10).map(([name, v]) => ({ name: name.slice(0, 14), value: v.total }));
      return (
        <>
          <SummaryStrip
            stats={[
              { label: "Categories", value: String(rows.length) },
              { label: "Total spend", value: inr(sum(rows.map(([, v]) => v.total))) },
              { label: "Unpaid", value: inr(sum(rows.map(([, v]) => v.balance))) },
            ]}
            onDownload={() => onDownload(rows.map(([k, v]) => [k, v.count, v.total, v.balance]), ["Category", "Transactions", "Total", "Balance"])}
          />
          {chart.length > 0 && (
            <ChartCard title="Spend by category">
              <BarChart data={chart} margin={{ top: 5, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#f1f1ef" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP} formatter={(v) => [inr(Number(v)), "Spend"]} />
                <Bar dataKey="value" fill="#e11d48" radius={[5, 5, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ChartCard>
          )}
          <SimpleTable
            head={["Category", "Transactions", "Total", "Balance"]}
            rows={rows.map(([k, v]) => [k, String(v.count), inr(v.total), inr(v.balance)])}
            alignRight={[1, 2, 3]}
          />
        </>
      );
    }

    if (id === "expense-item") {
      // Unit Price is the item's latest price, as Vyapar shows it — an item booked at different
      // prices has no single one, which is why Quantity × Unit Price need not equal Amount.
      const map = new Map<string, { qty: number; amount: number; rate: number }>();
      expenses.forEach((e) =>
        e.lines.forEach((l) => {
          const k = l.itemName?.trim() || "—";
          const cur = map.get(k) ?? { qty: 0, amount: 0, rate: 0 };
          cur.qty += l.quantity;
          cur.amount += l.amount;
          cur.rate = l.rate;
          map.set(k, cur);
        })
      );
      const rows = [...map.entries()].sort((a, b) => b[1].amount - a[1].amount);
      return (
        <>
          <SummaryStrip
            stats={[
              { label: "Expense items", value: String(rows.length) },
              { label: "Total", value: inr(sum(rows.map(([, v]) => v.amount))) },
            ]}
            onDownload={() => onDownload(rows.map(([k, v]) => [k, v.qty, v.amount]), ["Expense Item", "Qty", "Amount"])}
          />
          <SimpleTable
            head={["Expense Item", "Unit Price", "Quantity", "Amount"]}
            rows={rows.map(([k, v]) => [k, qty(v.rate), qty(v.qty), inr(v.amount)])}
            alignRight={[1, 2, 3]}
            letterhead={false}
            metaAfter={[userLine]}
            totals={[["Total", "", qty(sum(rows.map(([, v]) => v.qty))), inr(sum(rows.map(([, v]) => v.amount)))]]}
          />
        </>
      );
    }

    // Flat transaction list of every expense in range.
    const total = sum(expenses.map((e) => e.total));
    const paid = sum(expenses.map((e) => e.paidAmount));
    const byCat = new Map<string, number>();
    expenses.forEach((e) => byCat.set(catOf(e), (byCat.get(catOf(e)) ?? 0) + e.total));
    const chart = [...byCat.entries()]
      .map(([name, value]) => ({ name: name.slice(0, 14), value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);
    return (
      <>
        <SummaryStrip
          stats={[
            { label: "Expenses", value: String(expenses.length) },
            { label: "Total", value: inr(total) },
            { label: "Paid", value: inr(paid) },
            { label: "Balance", value: inr(total - paid) },
          ]}
          onDownload={() =>
            onDownload(
              expenses.map((e) => [e.invoiceDate ?? "", catOf(e), fullInvoiceNo(e), e.partyName ?? "", e.total, e.paidAmount, e.balance, e.status]),
              ["Date", "Category", "Exp No.", "Party", "Total", "Paid", "Balance", "Status"]
            )
          }
        />
        {chart.length > 0 && (
          <ChartCard title="Expense by category">
            <BarChart data={chart} margin={{ top: 5, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#f1f1ef" />
              <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={TOOLTIP} formatter={(v) => [inr(Number(v)), "Amount"]} />
              <Bar dataKey="value" fill="#e11d48" radius={[5, 5, 0, 0]} maxBarSize={40} />
            </BarChart>
          </ChartCard>
        )}
        <ReportTable<Invoice>
          title="Expense Report"
          filename="expense-report"
          minWidth={1100}
          upperHead
          metaAfter={[userLine]}
          rows={expenses}
          rowHref={(e) => docTypeHref(e.docType, e.id)}
          // Vyapar's Expense Report, column for column.
          columns={[
            { key: "date", label: "Date", value: (e) => fmt(e.invoiceDate), sortValue: (e) => toIsoDate(e.invoiceDate ?? "") },
            { key: "invoiceNo", label: "Invoice No.", value: (e) => fullInvoiceNo(e) },
            { key: "party", label: "Party Name", value: (e) => e.partyName ?? "" },
            { key: "category", label: "Category Name", value: (e) => catOf(e), type: "select" },
            { key: "paymentType", label: "Payment Type", value: (e) => (e.paidAmount > 0 || e.isCash ? e.paymentType : "Credit"), type: "select" },
            { key: "total", label: "Total", value: (e) => inr(e.total), sortValue: (e) => e.total, type: "number", align: "right" },
            { key: "paid", label: "Received / Paid", value: (e) => inr(e.paidAmount), sortValue: (e) => e.paidAmount, type: "number", align: "right" },
            { key: "balance", label: "Balance Due", value: (e) => inr(e.balance), sortValue: (e) => e.balance, type: "number", align: "right" },
            { key: "dueDate", label: "Due Date", value: (e) => (e.dueDate ? fmt(e.dueDate) : ""), sortValue: (e) => toIsoDate(e.dueDate ?? "") },
            { key: "status", label: "Status", value: (e) => dueStatus(e), sortValue: (e) => e.status, type: "select" },
          ]}
          detail={{
            label: "Item Details",
            defaultOn: true,
            head: ["#", "Item name", "Quantity", "Price/ Unit", "Amount"],
            alignRightFrom: 2,
            indentCol: 2,
            noteBelow: true,
            rows: (e) =>
              e.lines.length
                ? [
                    ...e.lines.map((l, n) => [n + 1, l.itemName, qty(l.quantity), inr(l.rate), inr(l.amount)]),
                    ["", "Total", qty(sum(e.lines.map((l) => l.quantity))), "", inr(sum(e.lines.map((l) => l.amount)))],
                  ]
                : [],
            footer: (e) => (e.lines.length ? [["Sub Total", inr(e.subTotal)]] : []),
            note: (e) => e.description?.trim() || null,
          }}
          grandTotal={(shown) => `Total Expense: ${inr(sum(shown.map((e) => e.total)))}`}
        />
      </>
    );
  }

  // ---------------------------------------------------------------- Party

  if (id === "party" || id === "all-parties") {
    const withBalance = parties.filter((p) => p.balance !== 0);
    const receivable = sum(withBalance.filter((p) => p.balance > 0).map((p) => p.balance));
    const payable = sum(withBalance.filter((p) => p.balance < 0).map((p) => Math.abs(p.balance)));
    const rows = id === "party" ? withBalance : parties;
    return (
      <>
        <SummaryStrip
          stats={[
            { label: id === "party" ? "Parties with balance" : "Parties", value: String(rows.length) },
            { label: "To receive", value: inr(receivable) },
            { label: "To pay", value: inr(payable) },
          ]}
          onDownload={() => onDownload(rows.map((p) => [p.name, p.partyType, p.phone ?? "", p.gstin ?? "", p.city ?? "", p.balance]), ["Party", "Type", "Phone", "GSTIN", "City", "Balance"])}
        />
        <ReportTable<{ p: Party; n: number }>
          // Vyapar's "Party Report": # · Name · Phone No. · Receivable Balance · Payable Balance,
          // with no letterhead and a grey Total row. Type, GSTIN and City stay on screen.
          title="Party Report"
          filename={id === "party" ? "party-report" : "all-parties"}
          letterhead={false}
          rows={rows.map((p, i) => ({ p, n: i + 1 }))}
          rowHref={(r) => `/vyapar/parties?open=${r.p.id}`}
          columns={[
            { key: "n", label: "#", printLabel: "", value: (r) => r.n, sortValue: (r) => r.n },
            { key: "name", label: "Name", value: (r) => r.p.name },
            { key: "type", label: "Type", value: (r) => (r.p.partyType === "CUSTOMER" ? "Customer" : "Supplier"), type: "select", printOptional: true },
            { key: "phone", label: "Phone No.", value: (r) => r.p.phone ?? "" },
            { key: "gstin", label: "GSTIN", value: (r) => r.p.gstin ?? "", printOptional: true },
            { key: "city", label: "City", value: (r) => r.p.city ?? "", printOptional: true },
            {
              key: "receivable",
              label: "Receivable Balance",
              value: (r) => (r.p.balance >= 0 ? inr(r.p.balance) : ""),
              sortValue: (r) => Math.max(0, r.p.balance),
              type: "number",
              align: "right",
            },
            {
              key: "payable",
              label: "Payable Balance",
              value: (r) => (r.p.balance < 0 ? inr(Math.abs(r.p.balance)) : ""),
              sortValue: (r) => Math.max(0, -r.p.balance),
              type: "number",
              align: "right",
            },
          ]}
          totals={(keys) => [
            keys.map((k, i) =>
              k === "receivable" ? inr(receivable) : k === "payable" ? inr(payable) : (keys[0] === "n" ? i === 1 : i === 0) ? "Total" : "",
            ),
          ]}
        />
      </>
    );
  }

  if (id === "sale-purchase-by-party" || id === "sale-purchase-by-group") {
    const byGroup = id === "sale-purchase-by-group";
    const key = (name: string | null) => {
      if (!byGroup) return name ?? "—";
      return parties.find((p) => p.name === name)?.partyGroup?.trim() || "Ungrouped";
    };
    const map = new Map<string, { sale: number; purchase: number }>();
    sales.forEach((i) => {
      const k = key(i.partyName);
      const cur = map.get(k) ?? { sale: 0, purchase: 0 };
      cur.sale += i.total;
      map.set(k, cur);
    });
    purchases.forEach((i) => {
      const k = key(i.partyName);
      const cur = map.get(k) ?? { sale: 0, purchase: 0 };
      cur.purchase += i.total;
      map.set(k, cur);
    });
    const rows = [...map.entries()].sort((a, b) => b[1].sale + b[1].purchase - (a[1].sale + a[1].purchase));
    return (
      <>
        <SummaryStrip
          stats={[
            { label: byGroup ? "Groups" : "Parties", value: String(rows.length) },
            { label: "Total sale", value: inr(sum(rows.map(([, v]) => v.sale))) },
            { label: "Total purchase", value: inr(sum(rows.map(([, v]) => v.purchase))) },
          ]}
          onDownload={() => onDownload(rows.map(([k, v]) => [k, v.sale, v.purchase]), [byGroup ? "Group" : "Party", "Sale", "Purchase"])}
        />
        <SimpleTable
          head={[byGroup ? "Party Group" : "Party", "Sale", "Purchase"]}
          rows={rows.map(([k, v]) => [k, inr(v.sale), inr(v.purchase)])}
          alignRight={[1, 2]}
        />
      </>
    );
  }

  if (id === "party-profit") {
    const map = new Map<string, { revenue: number; cost: number }>();
    saleLines.forEach((l) => {
      const k = l.inv.partyName ?? "—";
      const cur = map.get(k) ?? { revenue: 0, cost: 0 };
      cur.revenue += l.taxable;
      cur.cost += l.cost;
      map.set(k, cur);
    });
    const rows = [...map.entries()]
      .map(([name, v]) => ({ name, ...v, profit: v.revenue - v.cost }))
      .sort((a, b) => b.profit - a.profit);
    return (
      <>
        <SummaryStrip
          stats={[
            { label: "Parties", value: String(rows.length) },
            { label: "Revenue", value: inr(sum(rows.map((r) => r.revenue))) },
            { label: "Profit", value: inr(sum(rows.map((r) => r.profit))) },
          ]}
          onDownload={() => onDownload(rows.map((r) => [r.name, r.revenue, r.cost, r.profit]), ["Party", "Revenue", "Cost", "Profit"])}
        />
        <SimpleTable
          head={["Party", "Revenue (excl. tax)", "Cost", "Profit"]}
          rows={rows.map((r) => [r.name, inr(r.revenue), inr(r.cost), inr(r.profit)])}
          alignRight={[1, 2, 3]}
        />
      </>
    );
  }

  if (id === "item-by-party") {
    return <ItemByPartyReport saleLines={saleLines} purchaseLines={purchaseLines} />;
  }

  if (id === "party-by-item") {
    const byParty = true;
    const map = new Map<string, { qty: number; value: number }>();
    [...saleLines, ...purchaseLines].forEach((l) => {
      const k = byParty
        ? `${l.inv.partyName ?? "—"}||${l.line.itemName}`
        : `${l.line.itemName}||${l.inv.partyName ?? "—"}`;
      const cur = map.get(k) ?? { qty: 0, value: 0 };
      cur.qty += l.line.quantity;
      cur.value += l.line.amount;
      map.set(k, cur);
    });
    const rows = [...map.entries()]
      .map(([k, v]) => {
        const [a, b] = k.split("||");
        return { a, b, ...v };
      })
      .sort((x, y) => y.value - x.value);
    const headA = byParty ? "Party" : "Item";
    const headB = byParty ? "Item" : "Party";
    return (
      <>
        <SummaryStrip
          stats={[
            { label: "Rows", value: String(rows.length) },
            { label: "Quantity", value: String(Math.round(sum(rows.map((r) => r.qty)) * 100) / 100) },
            { label: "Value", value: inr(sum(rows.map((r) => r.value))) },
          ]}
          onDownload={() => onDownload(rows.map((r) => [r.a, r.b, r.qty, r.value]), [headA, headB, "Qty", "Value"])}
        />
        <SimpleTable
          head={[headA, headB, "Qty", "Value"]}
          rows={rows.map((r) => [r.a, r.b, String(r.qty), inr(r.value)])}
          alignRight={[2, 3]}
        />
      </>
    );
  }

  // ---------------------------------------------------------------- GST

  if (id === "gstr1" || id === "gstr2") {
    const outward = id === "gstr1";
    const docs = outward ? sales : purchases;
    const rows = docs.map((i) => {
      const party = parties.find((p) => p.name === i.partyName);
      return { inv: i, gstin: party?.gstin ?? "", state: i.stateOfSupply ?? party?.state ?? "" };
    });
    const taxable = sum(docs.map(taxableOf));
    const tax = sum(docs.map((i) => i.taxAmount));
    const b2b = rows.filter((r) => r.gstin).length;
    return (
      <>
        <SummaryStrip
          stats={[
            { label: "Documents", value: String(rows.length) },
            { label: "B2B (with GSTIN)", value: String(b2b) },
            { label: "Taxable value", value: inr(taxable) },
            { label: "Total tax", value: inr(tax) },
          ]}
          onDownload={() => onDownload(rows.map((r) => [r.gstin, r.inv.partyName ?? "", fullInvoiceNo(r.inv), r.inv.invoiceDate ?? "", r.inv.total, r.state, taxableOf(r.inv), r.inv.taxAmount]), ["GSTIN", "Party", "Invoice", "Date", "Invoice Value", "Place of Supply", "Taxable Value", "Tax"])}
        />
        <SimpleTable
          head={["GSTIN", "Party", "Invoice", "Date", "Place of Supply", "Taxable Value", "Tax", "Invoice Value"]}
          rows={rows.map((r) => tagged(r.inv, [
            r.gstin || "—",
            r.inv.partyName ?? "—",
            fullInvoiceNo(r.inv),
            fmt(r.inv.invoiceDate),
            r.state || "—",
            inr(taxableOf(r.inv)),
            inr(r.inv.taxAmount),
            inr(r.inv.total),
          ]))}
          links={rows.map((r) => docTypeHref(r.inv.docType, r.inv.id))}
          alignRight={[5, 6, 7]}
        />
      </>
    );
  }

  if (id === "gstr3b") {
    const outTaxable = sum(sales.map(taxableOf));
    const outTax = sum(sales.map((i) => i.taxAmount));
    const inTaxable = sum(purchases.map(taxableOf));
    const inTax = sum(purchases.map((i) => i.taxAmount));
    const rows: [string, string, number, number][] = [
      ["3.1(a)", "Outward taxable supplies", outTaxable, outTax],
      ["3.1(d)", "Inward supplies (reverse charge)", 0, 0],
      ["4(A)(5)", "ITC — All other ITC", inTaxable, inTax],
    ];
    return (
      <>
        <SummaryStrip
          stats={[
            { label: "Output tax", value: inr(outTax) },
            { label: "Input tax credit", value: inr(inTax) },
            { label: "Net payable", value: inr(Math.max(0, outTax - inTax)) },
          ]}
          onDownload={() => onDownload(rows.map((r) => [r[0], r[1], r[2], r[3]]), ["Section", "Nature of supply", "Taxable value", "Tax"])}
        />
        <p className="px-1 text-xs text-gray-400">
          Summary computed from posted sales and purchases. Reverse-charge supplies are shown as nil — they aren&apos;t tracked separately in the books.
        </p>
        <SimpleTable
          head={["Section", "Nature of supply", "Taxable value", "Tax"]}
          rows={rows.map((r) => [r[0], r[1], inr(r[2]), inr(r[3])])}
          alignRight={[2, 3]}
        />
      </>
    );
  }

  if (id === "hsn-summary" || id === "sac-report") {
    // HSN covers goods, SAC covers services — same grouping, different side of the catalogue.
    const wantService = id === "sac-report";
    const relevant = saleLines.filter((l) => (l.item ? l.item.isService === wantService : !wantService));
    const map = new Map<string, { desc: string; qty: number; taxable: number; tax: number }>();
    relevant.forEach((l) => {
      const code = l.item?.hsn?.trim() || "Unspecified";
      const cur = map.get(code) ?? { desc: l.line.itemName, qty: 0, taxable: 0, tax: 0 };
      cur.qty += l.line.quantity;
      cur.taxable += l.taxable;
      cur.tax += l.tax;
      map.set(code, cur);
    });
    const rows = [...map.entries()].sort((a, b) => b[1].taxable - a[1].taxable);
    return (
      <>
        <SummaryStrip
          stats={[
            { label: wantService ? "SAC codes" : "HSN codes", value: String(rows.length) },
            { label: "Taxable value", value: inr(sum(rows.map(([, v]) => v.taxable))) },
            { label: "Tax", value: inr(sum(rows.map(([, v]) => v.tax))) },
          ]}
          onDownload={() => onDownload(rows.map(([c, v]) => [c, v.desc, v.qty, v.taxable, v.tax]), [wantService ? "SAC" : "HSN", "Description", "Qty", "Taxable", "Tax"])}
        />
        <SimpleTable
          head={[wantService ? "SAC" : "HSN", "Description", "Qty", "Taxable Value", "Tax"]}
          rows={rows.map(([c, v]) => [c, v.desc, String(v.qty), inr(v.taxable), inr(v.tax)])}
          alignRight={[2, 3, 4]}
        />
      </>
    );
  }

  // ---------------------------------------------------------------- Item / Stock

  if (id === "stock" || id === "stock-detail" || id === "item-detail" || id === "low-stock") {
    const scoped = id === "low-stock" ? items.filter((i) => i.lowStock) : items;
    const value = sum(scoped.map((i) => i.stockValue));

    if (id === "item-detail") {
      return (
        <>
          <SummaryStrip
            stats={[
              { label: "Items", value: String(scoped.length) },
              { label: "Products", value: String(scoped.filter((i) => !i.isService).length) },
              { label: "Services", value: String(scoped.filter((i) => i.isService).length) },
            ]}
            onDownload={() => onDownload(scoped.map((i) => [i.name, i.itemCode ?? "", i.category ?? "", i.hsn ?? "", i.unit, i.salePrice, i.purchasePrice, i.taxPercent]), ["Item", "Code", "Category", "HSN/SAC", "Unit", "Sale Price", "Purchase Price", "Tax %"])}
          />
          <SimpleTable
            head={["Item", "Code", "Category", "HSN/SAC", "Unit", "Type", "Sale Price", "Purchase Price", "Tax %"]}
            rows={scoped.map((i) => [i.name, i.itemCode ?? "—", i.category ?? "—", i.hsn ?? "—", i.unit, i.isService ? "Service" : "Product", inr(i.salePrice), inr(i.purchasePrice), `${i.taxPercent}%`])}
            alignRight={[6, 7, 8]}
          />
        </>
      );
    }

    if (id === "stock-detail") {
      // Opening = current stock unwound by the movements in range.
      const rows = scoped
        .filter((i) => !i.isService)
        .map((i) => {
          const sold = sum(saleLines.filter((l) => l.item?.id === i.id).map((l) => l.line.quantity));
          const bought = sum(purchaseLines.filter((l) => l.item?.id === i.id).map((l) => l.line.quantity));
          return { i, sold, bought, opening: i.stockQty + sold - bought };
        });
      return (
        <>
          <SummaryStrip
            stats={[
              { label: "Products", value: String(rows.length) },
              { label: "Purchased", value: String(sum(rows.map((r) => r.bought))) },
              { label: "Sold", value: String(sum(rows.map((r) => r.sold))) },
              { label: "Stock value", value: inr(sum(rows.map((r) => r.i.stockValue))) },
            ]}
            onDownload={() => onDownload(rows.map((r) => [r.i.name, r.opening, r.bought, r.sold, r.i.stockQty, r.i.stockValue]), ["Item", "Opening", "Purchased", "Sold", "Closing", "Value"])}
          />
          <SimpleTable
            head={["Item", "Unit", "Opening", "Purchased", "Sold", "Closing", "Stock Value"]}
            rows={rows.map((r) => [r.i.name, r.i.unit, String(r.opening), String(r.bought), String(r.sold), String(r.i.stockQty), inr(r.i.stockValue)])}
            alignRight={[2, 3, 4, 5, 6]}
          />
        </>
      );
    }

    return (
      <>
        <SummaryStrip
          stats={[
            { label: "Items", value: String(scoped.length) },
            { label: "Stock value", value: inr(value) },
            { label: "Low on stock", value: String(items.filter((i) => i.lowStock).length) },
          ]}
          onDownload={() => onDownload(scoped.map((i) => [i.name, i.unit, i.stockQty, i.lowStockAlert, i.purchasePrice, i.stockValue]), ["Item", "Unit", "Qty", "Reorder At", "Rate", "Value"])}
        />
        {id === "stock" && (
          <ChartCard title="Stock value by item">
            <BarChart data={scoped.filter((i) => !i.isService).slice(0, 10).map((i) => ({ name: i.name.slice(0, 14), value: i.stockValue }))} margin={{ top: 5, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#f1f1ef" />
              <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={TOOLTIP} formatter={(v) => [inr(Number(v)), "Value"]} />
              <Bar dataKey="value" fill="#f59e0b" radius={[5, 5, 0, 0]} maxBarSize={40} />
            </BarChart>
          </ChartCard>
        )}
        <SimpleTable
          head={["Item", "Unit", "In Stock", "Reorder At", "Purchase Rate", "Stock Value"]}
          rows={scoped.map((i) => [i.name, i.unit, i.isService ? "—" : String(i.stockQty), i.lowStockAlert ? String(i.lowStockAlert) : "—", inr(i.purchasePrice), inr(i.stockValue)])}
          alignRight={[2, 3, 4, 5]}
        />
      </>
    );
  }

  if (id === "item-profit") {
    const map = new Map<string, { revenue: number; cost: number; qty: number }>();
    saleLines.forEach((l) => {
      const k = l.line.itemName;
      const cur = map.get(k) ?? { revenue: 0, cost: 0, qty: 0 };
      cur.revenue += l.taxable;
      cur.cost += l.cost;
      cur.qty += l.line.quantity;
      map.set(k, cur);
    });
    const rows = [...map.entries()].map(([name, v]) => ({ name, ...v, profit: v.revenue - v.cost })).sort((a, b) => b.profit - a.profit);
    return (
      <>
        <SummaryStrip
          stats={[
            { label: "Items sold", value: String(rows.length) },
            { label: "Revenue", value: inr(sum(rows.map((r) => r.revenue))) },
            { label: "Profit", value: inr(sum(rows.map((r) => r.profit))) },
          ]}
          onDownload={() => onDownload(rows.map((r) => [r.name, r.qty, r.revenue, r.cost, r.profit]), ["Item", "Qty", "Revenue", "Cost", "Profit"])}
        />
        <SimpleTable
          head={["Item", "Qty Sold", "Revenue (excl. tax)", "Cost", "Profit"]}
          rows={rows.map((r) => [r.name, String(r.qty), inr(r.revenue), inr(r.cost), inr(r.profit)])}
          alignRight={[1, 2, 3, 4]}
        />
      </>
    );
  }

  if (id === "item-category-profit" || id === "sale-purchase-by-category" || id === "stock-by-category") {
    const catOf = (i?: Item) => i?.category?.trim() || "Uncategorised";

    if (id === "stock-by-category") {
      const map = new Map<string, { count: number; qty: number; value: number }>();
      items.filter((i) => !i.isService).forEach((i) => {
        const k = catOf(i);
        const cur = map.get(k) ?? { count: 0, qty: 0, value: 0 };
        cur.count += 1;
        cur.qty += i.stockQty;
        cur.value += i.stockValue;
        map.set(k, cur);
      });
      const rows = [...map.entries()].sort((a, b) => b[1].value - a[1].value);
      return (
        <>
          <SummaryStrip
            stats={[
              { label: "Categories", value: String(rows.length) },
              { label: "Stock value", value: inr(sum(rows.map(([, v]) => v.value))) },
            ]}
            onDownload={() => onDownload(rows.map(([k, v]) => [k, v.count, v.qty, v.value]), ["Category", "Items", "Qty", "Value"])}
          />
          <SimpleTable
            head={["Category", "Items", "Total Qty", "Stock Value"]}
            rows={rows.map(([k, v]) => [k, String(v.count), String(v.qty), inr(v.value)])}
            alignRight={[1, 2, 3]}
          />
        </>
      );
    }

    if (id === "sale-purchase-by-category") {
      const map = new Map<string, { sale: number; purchase: number }>();
      saleLines.forEach((l) => {
        const k = catOf(l.item);
        const cur = map.get(k) ?? { sale: 0, purchase: 0 };
        cur.sale += l.line.amount;
        map.set(k, cur);
      });
      purchaseLines.forEach((l) => {
        const k = catOf(l.item);
        const cur = map.get(k) ?? { sale: 0, purchase: 0 };
        cur.purchase += l.line.amount;
        map.set(k, cur);
      });
      const rows = [...map.entries()].sort((a, b) => b[1].sale - a[1].sale);
      return (
        <>
          <SummaryStrip
            stats={[
              { label: "Categories", value: String(rows.length) },
              { label: "Sale", value: inr(sum(rows.map(([, v]) => v.sale))) },
              { label: "Purchase", value: inr(sum(rows.map(([, v]) => v.purchase))) },
            ]}
            onDownload={() => onDownload(rows.map(([k, v]) => [k, v.sale, v.purchase]), ["Category", "Sale", "Purchase"])}
          />
          <SimpleTable
            head={["Item Category", "Sale", "Purchase"]}
            rows={rows.map(([k, v]) => [k, inr(v.sale), inr(v.purchase)])}
            alignRight={[1, 2]}
          />
        </>
      );
    }

    const map = new Map<string, { revenue: number; cost: number }>();
    saleLines.forEach((l) => {
      const k = catOf(l.item);
      const cur = map.get(k) ?? { revenue: 0, cost: 0 };
      cur.revenue += l.taxable;
      cur.cost += l.cost;
      map.set(k, cur);
    });
    const rows = [...map.entries()].map(([name, v]) => ({ name, ...v, profit: v.revenue - v.cost })).sort((a, b) => b.profit - a.profit);
    return (
      <>
        <SummaryStrip
          stats={[
            { label: "Categories", value: String(rows.length) },
            { label: "Revenue", value: inr(sum(rows.map((r) => r.revenue))) },
            { label: "Profit", value: inr(sum(rows.map((r) => r.profit))) },
          ]}
          onDownload={() => onDownload(rows.map((r) => [r.name, r.revenue, r.cost, r.profit]), ["Category", "Revenue", "Cost", "Profit"])}
        />
        <SimpleTable
          head={["Item Category", "Revenue (excl. tax)", "Cost", "Profit"]}
          rows={rows.map((r) => [r.name, inr(r.revenue), inr(r.cost), inr(r.profit)])}
          alignRight={[1, 2, 3]}
        />
      </>
    );
  }

  if (id === "item-discount") {
    const map = new Map<string, { qty: number; gross: number; discount: number }>();
    saleLines.forEach((l) => {
      const k = l.line.itemName;
      const cur = map.get(k) ?? { qty: 0, gross: 0, discount: 0 };
      cur.qty += l.line.quantity;
      cur.gross += l.line.quantity * l.line.rate;
      cur.discount += l.line.discountAmount;
      map.set(k, cur);
    });
    const rows = [...map.entries()].sort((a, b) => b[1].discount - a[1].discount);
    return (
      <>
        <SummaryStrip
          stats={[
            { label: "Items", value: String(rows.length) },
            { label: "Gross value", value: inr(sum(rows.map(([, v]) => v.gross))) },
            { label: "Discount given", value: inr(sum(rows.map(([, v]) => v.discount))) },
          ]}
          onDownload={() => onDownload(rows.map(([k, v]) => [k, v.qty, v.gross, v.discount]), ["Item", "Qty", "Gross", "Discount"])}
        />
        <SimpleTable
          head={["Item", "Qty Sold", "Gross Value", "Discount", "Discount %"]}
          rows={rows.map(([k, v]) => [k, String(v.qty), inr(v.gross), inr(v.discount), v.gross ? `${((v.discount / v.gross) * 100).toFixed(1)}%` : "—"])}
          alignRight={[1, 2, 3, 4]}
        />
      </>
    );
  }

  // ---------------------------------------------------------------- Business status

  if (id === "bank-statement") {
    return <BankStatementReport txns={bankTxns} />;
  }

  if (id === "discount-report") {
    const rows = allInvoices.filter((i) => i.discount > 0);
    return (
      <>
        <SummaryStrip
          stats={[
            { label: "Documents with discount", value: String(rows.length) },
            { label: "Total discount", value: inr(sum(rows.map((i) => i.discount))) },
          ]}
          onDownload={() => onDownload(rows.map((i) => [i.invoiceDate ?? "", vyapar.DOC_LABEL[i.docType], fullInvoiceNo(i), i.partyName ?? "", i.discount, i.total]), ["Date", "Type", "Invoice", "Party", "Discount", "Total"])}
        />
        <SimpleTable
          head={["Date", "Type", "Invoice", "Party", "Discount", "Total"]}
          rows={rows.map((i) => tagged(i, [fmt(i.invoiceDate), vyapar.DOC_LABEL[i.docType], fullInvoiceNo(i), i.partyName ?? "—", inr(i.discount), inr(i.total)]))}
          links={rows.map((i) => docTypeHref(i.docType, i.id))}
          alignRight={[4, 5]}
        />
      </>
    );
  }

  // ---------------------------------------------------------------- Taxes

  if (id === "gst-report" || id === "gst-rate") {
    if (id === "gst-rate") {
      const map = new Map<number, { taxable: number; tax: number; count: number }>();
      [...saleLines].forEach((l) => {
        const rate = l.line.taxPercent;
        const cur = map.get(rate) ?? { taxable: 0, tax: 0, count: 0 };
        cur.taxable += l.taxable;
        cur.tax += l.tax;
        cur.count += 1;
        map.set(rate, cur);
      });
      const rows = [...map.entries()].sort((a, b) => a[0] - b[0]);
      return (
        <>
          <SummaryStrip
            stats={[
              { label: "Rate slabs", value: String(rows.length) },
              { label: "Taxable value", value: inr(sum(rows.map(([, v]) => v.taxable))) },
              { label: "Tax", value: inr(sum(rows.map(([, v]) => v.tax))) },
            ]}
            onDownload={() => onDownload(rows.map(([r, v]) => [`${r}%`, v.count, v.taxable, v.tax]), ["GST Rate", "Lines", "Taxable", "Tax"])}
          />
          <SimpleTable
            head={["GST Rate", "Lines", "Taxable Value", "Tax"]}
            rows={rows.map(([r, v]) => [r ? `${r}%` : "Exempt / 0%", String(v.count), inr(v.taxable), inr(v.tax)])}
            alignRight={[1, 2, 3]}
          />
        </>
      );
    }

    const outTax = sum(sales.map((i) => i.taxAmount));
    const inTax = sum(purchases.map((i) => i.taxAmount));
    const rows: [string, number, number][] = [
      ["Sales (output tax)", sum(sales.map(taxableOf)), outTax],
      ["Sale returns", -sum(allInvoices.filter((i) => i.docType === "SALE_RETURN").map(taxableOf)), -sum(allInvoices.filter((i) => i.docType === "SALE_RETURN").map((i) => i.taxAmount))],
      ["Purchases (input tax)", sum(purchases.map(taxableOf)), inTax],
      ["Purchase returns", -sum(allInvoices.filter((i) => i.docType === "PURCHASE_RETURN").map(taxableOf)), -sum(allInvoices.filter((i) => i.docType === "PURCHASE_RETURN").map((i) => i.taxAmount))],
    ];
    return (
      <>
        <SummaryStrip
          stats={[
            { label: "Output tax (collected)", value: inr(outTax) },
            { label: "Input tax (paid)", value: inr(inTax) },
            { label: "Net GST payable", value: inr(Math.max(0, outTax - inTax)) },
          ]}
          onDownload={() => onDownload(rows.map((r) => [r[0], r[1], r[2]]), ["Nature", "Taxable value", "Tax"])}
        />
        <SimpleTable
          head={["Nature", "Taxable Value", "Tax"]}
          rows={rows.map((r) => [r[0], inr(r[1]), inr(r[2])])}
          alignRight={[1, 2]}
        />
      </>
    );
  }

  // ---------------------------------------------------------------- All transactions (default)

  return (
    <>
      <SummaryStrip
        stats={[
          { label: "Documents", value: String(allInvoices.length) },
          { label: "Sales", value: inr(sum(sales.map((i) => i.total))) },
          { label: "Purchases", value: inr(sum(purchases.map((i) => i.total))) },
        ]}
        onDownload={() => onDownload(allInvoices.map((i) => [i.invoiceDate ?? "", i.docType, fullInvoiceNo(i), i.partyName ?? "", i.total, i.status]), ["Date", "Type", "Invoice", "Party", "Total", "Status"])}
      />
      <SimpleTable
        head={["Date", "Type", "Invoice", "Party", "Total", "Status"]}
        rows={allInvoices.map((i) => tagged(i, [fmt(i.invoiceDate), vyapar.DOC_LABEL[i.docType], fullInvoiceNo(i), i.partyName ?? "—", inr(i.total), i.status]))}
        links={allInvoices.map((i) => docTypeHref(i.docType, i.id))}
        alignRight={[4]}
        selectCols={[1, 5]}
      />
    </>
  );
}

/**
 * Bank Statement — one account at a time, with a running balance.
 *
 * A statement is not a list of movements: it is the movements *plus what the account stood at after
 * each one*, which is the number anyone reconciling against a passbook is actually reading. Ours
 * had no running balance and no way to pick an account, so every account's entries were interleaved
 * — a shape that cannot be reconciled against anything.
 *
 * The balance is accumulated oldest-first (a running balance only means anything in that order) and
 * the rows are then shown newest-first, which is how a passbook prints and how the rest of this
 * module lists things.
 */
function BankStatementReport({ txns }: { txns: BankLedgerRow[] }) {
  const accounts = useMemo(
    () => [...new Set(txns.map((t) => t.accountName))].sort((a, b) => a.localeCompare(b)),
    [txns],
  );
  const [account, setAccount] = useState("all");

  // Fall back to "all" if the chosen account leaves the range — derived, not synced in an effect.
  const picked = account !== "all" && accounts.includes(account) ? account : "all";

  const rows = useMemo(() => {
    const mine = picked === "all" ? txns : txns.filter((t) => t.accountName === picked);
    const oldestFirst = [...mine].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.id - b.id);
    // Accumulated with reduce rather than a mutable counter — the React compiler rejects a variable
    // reassigned across a map during render, and this reads no worse.
    const withBalance = oldestFirst.reduce<((typeof oldestFirst)[number] & { balance: number })[]>((acc, t) => {
      const previous = acc.length ? acc[acc.length - 1].balance : 0;
      acc.push({ ...t, balance: previous + (t.direction === "in" ? t.amount : -t.amount) });
      return acc;
    }, []);
    // Oldest first with the running balance reading down, as a passbook does (KAN-70).
    return withBalance;
  }, [txns, picked]);

  const total = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
  const inSum = total(rows.filter((t) => t.direction === "in").map((t) => t.amount));
  const outSum = total(rows.filter((t) => t.direction === "out").map((t) => t.amount));

  const columns: ReportColumn<(typeof rows)[number]>[] = [
    { key: "date", label: "Date", value: (t) => fmt(t.date), sortValue: (t) => toIsoDate(t.date ?? "") },
    // One account is named in the heading ("Bank: Jevin"); the column only earns its place on paper
    // when every account is listed together.
    { key: "account", label: "Bank", value: (t) => t.accountName, type: "select", printOptional: picked !== "all" },
    { key: "type", label: "Transaction Details", value: (t) => `[${t.type}] ${t.name ?? ""}`.trim() },
    // The free-text note against the entry — "NAVAGAM AGREEMENT", "ONLINE" — which is what tells
    // one ₹5,000 withdrawal from another when reconciling. On paper it sits under the entry as
    // "Description: …", the way Vyapar's bank statement prints it, rather than in a column.
    { key: "description", label: "Description", value: (t) => t.note ?? "—", printOptional: true },
    {
      key: "withdrawal",
      label: "Withdrawal Amount",
      value: (t) => (t.direction === "out" ? inr(t.amount) : ""),
      sortValue: (t) => (t.direction === "out" ? t.amount : 0),
      type: "number",
      align: "right",
    },
    {
      key: "deposit",
      label: "Deposit Amount",
      value: (t) => (t.direction === "in" ? inr(t.amount) : ""),
      sortValue: (t) => (t.direction === "in" ? t.amount : 0),
      type: "number",
      align: "right",
    },
    {
      key: "balance",
      label: "Balance Amount",
      value: (t) => inr(t.balance),
      sortValue: (t) => t.balance,
      type: "number",
      align: "right",
    },
  ];

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4">
        <div className="flex flex-wrap gap-6">
          <Stat label="Entries" value={String(rows.length)} />
          <Stat label="Deposits" value={inr(inSum)} />
          <Stat label="Withdrawals" value={inr(outSum)} />
          <Stat label="Closing balance" value={inr(rows[0]?.balance ?? 0)} />
        </div>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium tracking-wide text-gray-400 uppercase">Bank name</span>
          <Select
            value={picked}
            onChange={setAccount}
            className="min-w-[200px]"
            options={[
              { value: "all", label: "All accounts" },
              ...accounts.map((a) => ({ value: a, label: a })),
            ]}
          />
        </label>
      </div>
      <ReportTable
        // Remounted per account so the print picker starts from that view's own columns.
        key={picked}
        title="Bank statement"
        metaBefore={[`Bank: ${picked === "all" ? "All accounts" : picked}`]}
        letterhead={false}
        filename="bank-statement"
        minWidth={980}
        columns={columns}
        rows={rows}
        rowHref={(t) => txnHref(t.type, t.id)}
        detail={{
          label: "Descriptions",
          defaultOn: true,
          head: [],
          rows: () => [],
          note: (t) => t.note?.trim() || null,
        }}
        // The closing balance of a single account; across accounts the running figure is their sum.
        totals={(keys) => [
          keys.map((k, i) => (k === "balance" ? inr(rows[rows.length - 1]?.balance ?? 0) : i === keys.length - 2 ? "Balance" : "")),
        ]}
      />
    </>
  );
}

/**
 * Item Report By Party, in Vyapar's shape: one row per item with what was sold and what was bought,
 * for one party or for all of them, closed by a Total row.
 */
function ItemByPartyReport({ saleLines, purchaseLines }: { saleLines: LineRow[]; purchaseLines: LineRow[] }) {
  const [party, setParty] = useState("all");
  const names = useMemo(
    () => [...new Set([...saleLines, ...purchaseLines].map((l) => l.inv.partyName ?? "—"))].sort((a, b) => a.localeCompare(b)),
    [saleLines, purchaseLines],
  );
  const picked = party !== "all" && names.includes(party) ? party : "all";
  const rows = useMemo(() => {
    const map = new Map<string, { saleQty: number; sale: number; buyQty: number; buy: number }>();
    const add = (lines: LineRow[], side: "sale" | "buy") =>
      lines.forEach((l) => {
        if (picked !== "all" && (l.inv.partyName ?? "—") !== picked) return;
        const cur = map.get(l.line.itemName) ?? { saleQty: 0, sale: 0, buyQty: 0, buy: 0 };
        if (side === "sale") {
          cur.saleQty += l.line.quantity;
          cur.sale += l.line.amount;
        } else {
          cur.buyQty += l.line.quantity;
          cur.buy += l.line.amount;
        }
        map.set(l.line.itemName, cur);
      });
    add(saleLines, "sale");
    add(purchaseLines, "buy");
    return [...map.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => a.name.localeCompare(b.name));
  }, [saleLines, purchaseLines, picked]);
  type Row = (typeof rows)[number];
  const total = (pick: (r: Row) => number) => rows.reduce((t, r) => t + pick(r), 0);

  const columns: ReportColumn<Row>[] = [
    { key: "name", label: "Item Name", value: (r) => r.name },
    { key: "saleQty", label: "Sale Quantity", value: (r) => qty(r.saleQty), sortValue: (r) => r.saleQty, type: "number", align: "right" },
    { key: "sale", label: "Sale Amount", value: (r) => inr(r.sale), sortValue: (r) => r.sale, type: "number", align: "right" },
    { key: "buyQty", label: "Purchase Quantity", value: (r) => qty(r.buyQty), sortValue: (r) => r.buyQty, type: "number", align: "right" },
    { key: "buy", label: "Purchase Amount", value: (r) => inr(r.buy), sortValue: (r) => r.buy, type: "number", align: "right" },
  ];
  const closing: Record<string, string> = {
    name: "Total",
    saleQty: qty(total((r) => r.saleQty)),
    sale: inr(total((r) => r.sale)),
    buyQty: qty(total((r) => r.buyQty)),
    buy: inr(total((r) => r.buy)),
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4">
        <div className="flex flex-wrap gap-6">
          <Stat label="Items" value={String(rows.length)} />
          <Stat label="Sale amount" value={inr(total((r) => r.sale))} />
          <Stat label="Purchase amount" value={inr(total((r) => r.buy))} />
        </div>
        <label className="block">
          <span className="mb-1 block text-[11px] font-medium tracking-wide text-gray-400 uppercase">Party name</span>
          <Select
            value={picked}
            onChange={setParty}
            className="min-w-[220px]"
            options={[{ value: "all", label: "All parties" }, ...names.map((n) => ({ value: n, label: n }))]}
          />
        </label>
      </div>
      <ReportTable
        title="Item By Party Report"
        metaBefore={[`Party name: ${picked === "all" ? "All parties" : picked}`]}
        letterhead={false}
        filename="item-report-by-party"
        columns={columns}
        rows={rows}
        totals={(keys) => [keys.map((k) => closing[k] ?? "")]}
      />
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="text-xs text-gray-500">{label}</div>
      <FitText className="mt-0.5 text-lg font-semibold text-gray-800">{value}</FitText>
    </div>
  );
}

/**
 * The Sale / Purchase report as the client's own Vyapar prints it.
 *
 * Their statement carries the party's GSTIN and phone because it doubles as the list they reconcile
 * against; ours had seven columns and neither, so it could not be used for the job. Which of these
 * reach the paper is the print picker's business — the screen shows them all.
 *
 * One column from their print-out is deliberately absent: **Order No.** Nothing in this app links a
 * bill back to the order it came from, so the column could only ever print blank, and a blank column
 * on a statement reads as "this bill has no order" rather than "we do not record that".
 */
function txnReportColumns(id: "sale" | "purchase", parties: Party[]): ReportColumn<Invoice>[] {
  const partyOf = (i: Invoice) => parties.find((p) => p.id === i.partyId);
  return [
    { key: "date", label: "Date", value: (i) => fmt(i.invoiceDate), sortValue: (i) => toIsoDate(i.invoiceDate ?? "") },
    { key: "invoiceNo", label: "Invoice No.", value: (i) => fullInvoiceNo(i) },
    { key: "party", label: "Party Name", value: (i) => i.partyName ?? "—" },
    { key: "gstin", label: "GSTIN", value: (i) => partyOf(i)?.gstin ?? "" },
    // On screen and in the print picker; Vyapar's own Sale Report print-out has no phone column.
    { key: "phone", label: "Party Phone No.", value: (i) => partyOf(i)?.phone ?? "—", printOptional: true },
    { key: "txnType", label: "Transaction Type", value: () => (id === "sale" ? "Sale" : "Purchase") },
    { key: "total", label: "Total", value: (i) => inr(i.total), sortValue: (i) => i.total, type: "number", align: "right" },
    { key: "paymentType", label: "Payment Type", value: (i) => i.paymentType, type: "select" },
    {
      key: "received",
      label: "Received / Paid",
      value: (i) => inr(i.paidAmount),
      sortValue: (i) => i.paidAmount,
      type: "number",
      align: "right",
    },
    { key: "balance", label: "Balance Due", value: (i) => inr(i.balance), sortValue: (i) => i.balance, type: "number", align: "right" },
    { key: "dueDate", label: "Due Date", value: (i) => (i.dueDate ? fmt(i.dueDate) : ""), sortValue: (i) => toIsoDate(i.dueDate ?? "") },
    { key: "status", label: "Status", value: (i) => dueStatus(i), sortValue: (i) => i.status, type: "select" },
    { key: "user", label: "Entered By", value: (i) => i.createdByName ?? "—", type: "select", printOptional: true },
    { key: "description", label: "Description", value: (i) => i.description ?? "—", printOptional: true },
  ];
}

/**
 * The Status cell as Vyapar prints it: a bill with money still due past its due date reads
 * "Overdue" over the number of days, anything else its plain status. Filtering and sorting still go
 * by the plain status.
 */
function dueStatus(i: Invoice): string {
  if (i.cancelled || i.balance <= 0 || !i.dueDate) return i.status;
  const due = toIsoDate(i.dueDate);
  const today = todayIST();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || due >= today) return i.status;
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86400000);
  return `Overdue\n${days} Days`;
}

/** The Day Book's Type column in Vyapar's own words. */
const DAYBOOK_TYPE: Record<string, string> = {
  SALE: "Sale",
  PURCHASE: "Purchase",
  SALE_RETURN: "Credit Note",
  PURCHASE_RETURN: "Debit Note",
  EXPENSE: "Expense",
};

/** The item lines printed under each document, with its sub-total and round-off beneath them. */
function txnReportDetail(itemById: Map<number, Item>, withGst: boolean): ReportLineDetail<Invoice> {
  // Vyapar's own item table: # · Item name · HSN/ SAC · Quantity · Unit · Price/ Unit · Amount,
  // closed by a bold Total line. A GST column joins it only when a bill in the report carries tax.
  const gst = <V,>(v: V): V[] => (withGst ? [v] : []);
  return {
    label: "Item Details",
    defaultOn: true,
    head: ["#", "Item name", "HSN/ SAC", "Quantity", "Unit", "Price/ Unit", ...gst("GST"), "Amount"],
    alignRightFrom: 3,
    indentCol: 2,
    noteBelow: true,
    rows: (i) =>
      i.lines.length
        ? [
            ...i.lines.map((l, n) => [
              n + 1,
              l.itemName,
              l.hsn?.trim() || (l.itemId != null ? (itemById.get(l.itemId)?.hsn ?? "") : ""),
              qty(l.quantity),
              l.unit ?? "",
              inr(l.rate),
              ...gst(l.taxPercent ? `${inr(l.taxAmount)} (${l.taxPercent}%)` : ""),
              inr(l.amount),
            ]),
            ["", "Total", "", qty(i.lines.reduce((t, l) => t + l.quantity, 0)), "", "", ...gst(""), inr(i.lines.reduce((t, l) => t + l.amount, 0))],
          ]
        : [],
    note: (i) => i.description?.trim() || null,
    footer: (i) => {
      const out: [string, string][] = [["Sub Total", inr(i.subTotal)]];
      if (i.discount) out.push(["Discount", `- ${inr(i.discount)}`]);
      if (i.roundOff) out.push(["Round off", `${i.roundOff < 0 ? "- " : ""}${inr(Math.abs(i.roundOff))}`]);
      out.push(["Total", inr(i.total)]);
      return out;
    },
  };
}

function SummaryStrip({ stats, onDownload }: { stats: { label: string; value: string }[]; onDownload: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap gap-6">
        {stats.map((s) => (
          <div key={s.label}>
            <div className="text-xs text-gray-500">{s.label}</div>
            <FitText className="mt-0.5 text-lg font-semibold text-gray-800">{s.value}</FitText>
          </div>
        ))}
      </div>
      <button
        onClick={onDownload}
        className="flex items-center gap-1.5 rounded-lg bg-brand-accent px-3 py-2 text-sm font-medium text-white transition-all duration-150 hover:opacity-90 active:scale-95"
      >
        <Download size={14} /> Download
      </button>
    </div>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactElement }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <h3 className="mb-3 text-sm font-semibold text-gray-800">{title}</h3>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/**
 * The report currently on screen, so a table built from bare rows can still name its own PDF.
 *
 * `SimpleTable` is called from twenty-odd places with nothing but a head and rows; threading a
 * title through every one of them to feed the print-out would be churn for no reading benefit.
 */
const ReportMetaContext = createContext<{ title: string; filename: string; user: string }>({
  title: "Report",
  filename: "report",
  user: "All Users",
});

/**
 * A report's table.
 *
 * Now a thin adapter over {@link ReportTable}, so every report — not only the handful rewritten
 * with typed columns — gets per-column filters, sorting, a print-column picker and a preview.
 * The client's point was that a report had less than the transaction list it was built from.
 *
 * The rows arrive already formatted ("₹1,23,456"), so sorting a money column has to look through
 * the formatting: {@link sortableValue} pulls the number back out when a cell is one, and leaves
 * anything else as text.
 */
function SimpleTable({
  head,
  rows,
  alignRight = [],
  selectCols = [],
  links,
  letterhead,
  metaBefore,
  metaAfter,
  totals,
}: {
  head: string[];
  rows: (string | number)[][];
  alignRight?: number[];
  letterhead?: boolean;
  metaBefore?: string[];
  metaAfter?: string[];
  totals?: (string | number)[][];
  /** Columns with a handful of repeating values (Type, Status), filtered by picking from a list. */
  selectCols?: number[];
  /** The entry each row opens, by index into `rows`. Sorting reorders the rows, so the link is
   *  tied to the row itself (a WeakMap keyed on the row array), not to its position. */
  links?: (string | null)[];
}) {
  const meta = useContext(ReportMetaContext);
  const hrefOf = useMemo(() => {
    if (!links) return undefined;
    const map = new WeakMap<(string | number)[], string>();
    rows.forEach((r, i) => {
      const h = links[i];
      if (h) map.set(r, h);
    });
    return (r: (string | number)[]) => map.get(r) ?? null;
  }, [rows, links]);
  const columns: ReportColumn<(string | number)[]>[] = head.map((h, i) => ({
    key: `c${i}`,
    label: h,
    value: (r) => r[i] ?? "",
    sortValue: (r) => sortableValue(r[i]),
    type: alignRight.includes(i) ? "number" : selectCols.includes(i) ? "select" : "text",
    align: alignRight.includes(i) ? "right" : "left",
  }));
  return (
    <ReportTable
      title={meta.title}
      filename={meta.filename}
      columns={columns}
      rows={rows}
      rowHref={hrefOf}
      letterhead={letterhead}
      metaBefore={metaBefore}
      metaAfter={metaAfter}
      totals={totals}
    />
  );
}

/** A row of plain cells that still knows which books its entry is in, for the Normal / Private tag. */
const tagged = (of: { privateBook?: boolean | null }, cells: (string | number)[]) => Object.assign(cells, { privateBook: of.privateBook });

/** "₹1,23,456.78" → 123456.78; "- ₹500" → -500; anything not a number is left as text. */
function sortableValue(cell: string | number | undefined): string | number {
  if (typeof cell === "number") return cell;
  const raw = String(cell ?? "");
  const cleaned = raw.replace(/[₹,\s]/g, "").replace(/^−/, "-");
  return cleaned !== "" && !Number.isNaN(Number(cleaned)) ? Number(cleaned) : raw;
}

function fmt(iso: string | null): string {
  return bookDate(iso);
}

/** Step an ISO date by whole days — used by the Day Book's prev/next arrows. */
function shiftDay(iso: string, delta: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + delta);
  return d.toISOString().slice(0, 10);
}
