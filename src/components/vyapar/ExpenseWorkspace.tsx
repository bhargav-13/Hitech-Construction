"use client";

import { BookTag, isNormalHere } from "@/components/vyapar/BookTag";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { VyaparEmpty } from "@/components/vyapar/VyaparShell";
import { Drawer, DrawerField } from "@/components/Drawer";
import { Select } from "@/components/Select";
import { Spinner } from "@/components/Spinner";
import { DatePicker } from "@/components/DatePicker";
import { ScanButton } from "@/components/ScanButton";
import { TypeaheadPicker } from "@/components/vyapar/TypeaheadPicker";
import { useFormDraft } from "@/lib/formDraft";
import { DraftBanner } from "@/components/vyapar/DraftBanner";
import { ExpenseCategoryManager } from "@/components/vyapar/ExpenseCategoryManager";
import {
  fileToAttachment,
  filledNote,
  isoDate,
  matchByNameOrGstin,
  matchOption,
  stateOfGstin,
  validGstin,
  type ScannedReceipt,
} from "@/lib/docScan";
import { InvoiceHistoryDialog, TxnRowActions } from "@/components/vyapar/TxnRowActions";
import { ShareDocDialog, type ShareChannel } from "@/components/vyapar/ShareDocDialog";
import { type FilterColumn, FilterTh, useColumnFilters } from "@/components/vyapar/ColumnFilter";
import { TransactionDetailDrawer } from "@/components/vyapar/TransactionDetailDrawer";
import { ApprovalBadge, ApprovalPanel } from "@/components/approval/ApprovalBadge";
import { DOC_APPROVAL_TYPE, useApprovalStates } from "@/lib/approvals";
import { useTableSort } from "@/lib/useTableSort";
import { ALL_TAX_RATES, taxRateOptions } from "@/lib/useItemSettings";
import { extraGstRates } from "@/lib/gstRates";
import { inr } from "@/lib/format";
import { usePaymentTypeOptions, useBankAccountResolver } from "@/lib/bankScope";
import { useVyaparProjectId } from "@/lib/projectScope";
import { useProjects } from "@/lib/useProjects";
import { downloadPdf, downloadInvoicePdf, previewInvoicePdf, printRows } from "@/lib/vyaparExport";
import { ExportDialog, type ExportColumn } from "@/components/vyapar/ExportDialog";
import { ImportDialog } from "@/components/vyapar/ImportDialog";
import { documentImportConfig } from "@/lib/vyaparImportConfigs";
import * as vyapar from "@/lib/vyaparApi";
import type { Invoice, InvoiceLine, Party } from "@/lib/vyaparApi";
import { Download, FileText, Paperclip, Plus, Receipt, Search, Tags, Upload, X } from "lucide-react";
import { previewFile } from "@/lib/filePreview";
import { isBackgroundRefresh, useAutoRefresh } from "@/lib/autoRefresh";
import { todayIST } from "@/lib/datetime";
const EXPENSE_FILTERS: Record<string, FilterColumn<Invoice>> = {
  date: { get: (e) => e.invoiceDate, type: "date" },
  number: { get: (e) => e.invoiceNo },
  party: { get: (e) => e.partyName },
  paymentType: { get: (e) => e.paymentType, type: "select" },
  amount: { get: (e) => e.total, type: "number" },
  balance: { get: (e) => e.balance, type: "number" },
  status: { get: (e) => e.status, type: "select" },
};

const UNCATEGORISED = "Uncategorised";

/**
 * Expenses — Vyapar's category-first view. Each expense is an EXPENSE invoice whose category we
 * keep in `notes` (the backend has no dedicated column yet). The left rail groups spend by category;
 * the right pane lists that category's transactions.
 */
export function ExpenseWorkspace() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const projectId = useVyaparProjectId();
  const [expenses, setExpenses] = useState<Invoice[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [selectedCat, setSelectedCat] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Invoice | null>(null);
  // Clicking a row shows the expense as a receipt first; Edit from there opens the form.
  const [viewing, setViewing] = useState<Invoice | null>(null);
  const { projects } = useProjects();
  const expenseIds = useMemo(() => expenses.map((e) => e.id), [expenses]);
  const { states: approvals, reload: reloadApprovals } = useApprovalStates(DOC_APPROVAL_TYPE.EXPENSE, expenseIds);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  /** The expense whose edit history is on screen — the same dialog the document lists use. */
  const [history, setHistory] = useState<Invoice | null>(null);
  const [sharing, setSharing] = useState<{ inv: Invoice; channel: ShareChannel } | null>(null);
  /**
   * The catalogue, only so a printed expense can carry HSN per line. An expense often has none
   * (a cash payment for food is not a catalogue item), so a failed fetch changes nothing.
   */
  const [items, setItems] = useState<vyapar.Item[]>([]);
  // Vyapar-28: the category master. Expenses still carry their category by name.
  const [masterCats, setMasterCats] = useState<vyapar.ExpenseCategory[]>([]);
  const [managingCats, setManagingCats] = useState(false);
  const loadCategories = useCallback(() => {
    vyapar.getExpenseCategories().then(setMasterCats).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    if (!isBackgroundRefresh()) setLoading(true);
    setError("");
    try {
      const [inv, pty] = await Promise.all([
        vyapar.getInvoices("EXPENSE", projectId),
        vyapar.getParties(undefined, projectId),
      ]);
      setExpenses(inv);
      setParties(pty);
      vyapar.getItems(projectId).then(setItems).catch(() => {});
      loadCategories();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load expenses.");
    } finally {
      setLoading(false);
    }
  }, [projectId, loadCategories]);
  useAutoRefresh(load);

  useEffect(() => {
    load();
  }, [load]);

  // ?new= opens the create form. The flag is stripped from the URL as soon as it's consumed:
  // leaving it there means the next Alt+<key> press (or another click on "Add Sale") pushes an
  // identical URL, `params` never changes, this effect never re-runs, and the shortcut looks dead.
  useEffect(() => {
    if (!params?.get("new")) return;
    setCreating(true);
    const rest = new URLSearchParams(params.toString());
    rest.delete("new");
    const qs = rest.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [params, router, pathname]);

  // ?open=<id> — jump to the expense's category and highlight its row. Deep links land on the
  // list rather than straight in the editor, because the row's context (which category, what else
  // is in it) is usually why you followed the link.
  const openId = params?.get("open");
  const highlightRef = useRef<HTMLTableRowElement>(null);

  const catOf = (e: Invoice) => e.notes?.trim() || UNCATEGORISED;

  const categories = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expenses) map.set(catOf(e), (map.get(catOf(e)) ?? 0) + e.total);
    const q = search.trim().toLowerCase();
    return [...map.entries()]
      .filter(([name]) => !q || name.toLowerCase().includes(q))
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [expenses, search]);

  // Keep a valid selection as data/filters change.
  useEffect(() => {
    setSelectedCat((cur) => (categories.some((c) => c.name === cur) ? cur : categories[0]?.name ?? null));
  }, [categories]);

  const catNames = useMemo(
    () => [...new Set(expenses.map(catOf))].sort((a, b) => a.localeCompare(b)),
    [expenses]
  );

  // When deep-linked to a specific expense, switch to its category so the row is on screen.
  useEffect(() => {
    if (!openId) return;
    const target = expenses.find((e) => String(e.id) === openId);
    if (target) setSelectedCat(catOf(target));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, expenses]);

  const rows = useMemo(() => expenses.filter((e) => catOf(e) === selectedCat), [expenses, selectedCat]);

  /** The whole expense record for the export picker — category included, which the PDF also shows. */
  const expenseColumns: ExportColumn<Invoice>[] = useMemo(
    () => [
      { key: "date", label: "Date", value: (e) => e.invoiceDate ?? "" },
      { key: "category", label: "Category", value: (e) => e.notes?.trim() || UNCATEGORISED },
      { key: "number", label: "Expense No.", value: (e) => e.invoiceNo },
      { key: "party", label: "Party", value: (e) => e.partyName ?? e.billingName ?? "" },
      { key: "subTotal", label: "Sub Total", value: (e) => e.subTotal },
      { key: "taxAmount", label: "Tax Amount", value: (e) => e.taxAmount },
      { key: "total", label: "Amount", value: (e) => e.total },
      { key: "paid", label: "Paid", value: (e) => e.paidAmount },
      { key: "balance", label: "Balance", value: (e) => e.balance },
      { key: "status", label: "Status", value: (e) => e.status },
      { key: "paymentType", label: "Payment Type", value: (e) => e.paymentType },
      { key: "paymentReference", label: "Reference", value: (e) => e.paymentReference ?? "" },
      { key: "description", label: "Description", value: (e) => e.description ?? "" },
    ],
    []
  );

  const expenseLineColumns: ExportColumn<InvoiceLine>[] = useMemo(
    () => [
      { key: "itemName", label: "Item", value: (l) => l.itemName },
      { key: "itemDescription", label: "Item Description", value: (l) => l.description ?? "" },
      { key: "quantity", label: "Qty", value: (l) => l.quantity },
      { key: "unit", label: "Unit", value: (l) => l.unit ?? "" },
      { key: "rate", label: "Rate", value: (l) => l.rate },
      { key: "taxCode", label: "Tax", value: (l) => l.taxCode ?? "" },
      { key: "taxPercent", label: "Tax %", value: (l) => l.taxPercent },
      { key: "lineTax", label: "Item Tax Amount", value: (l) => l.taxAmount },
      { key: "lineAmount", label: "Item Amount", value: (l) => l.amount },
    ],
    []
  );

  const { filtered, filters, setFilter, clearAll, options: filterOptions, activeCount } = useColumnFilters(rows, EXPENSE_FILTERS);
  const { sorted, sortKey, sortDir, toggle } = useTableSort<Invoice>(
    filtered,
    {
      date: (e) => e.invoiceDate,
      number: (e) => e.invoiceNo,
      party: (e) => e.partyName,
      paymentType: (e) => e.paymentType,
      amount: (e) => e.total,
      balance: (e) => e.balance,
      status: (e) => e.status,
    },
    { key: "date", dir: "desc" },
  );

  useEffect(() => {
    if (openId) highlightRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [openId, sorted, selectedCat]);

  const catTotals = useMemo(() => {
    const total = filtered.reduce((s, e) => s + e.total, 0);
    const balance = filtered.reduce((s, e) => s + e.balance, 0);
    return { total, balance };
  }, [filtered]);

  const grandTotal = useMemo(() => expenses.reduce((s, e) => s + e.total, 0), [expenses]);

  async function remove(e: Invoice) {
    if (!confirm(`Delete this expense of ${inr(e.total)}?`)) return;
    try {
      await vyapar.deleteInvoice(e.id);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete this expense.");
    }
  }

  /** Runs a document action and reloads, reporting the failure rather than swallowing it. */
  async function run(action: () => Promise<unknown>, failure: string) {
    try {
      await action();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : failure);
    }
  }

  async function cancel(e: Invoice) {
    const verb = e.cancelled ? "Reopen" : "Cancel";
    if (!confirm(`${verb} this expense of ${inr(e.total)}?`)) return;
    run(
      () => (e.cancelled ? vyapar.reopenInvoice(e.id) : vyapar.cancelInvoice(e.id)),
      `Couldn't ${verb.toLowerCase()} this expense.`,
    );
  }

  /** Print one expense with its lines — the same renderer the register export uses. */
  function printOne(e: Invoice) {
    printRows(
      `Expense · ${e.invoiceNo || catOf(e)}`,
      ["Item", "Qty", "Rate", "Tax", "Amount"],
      e.lines.map((l) => [l.itemName, l.quantity, inr(l.rate), inr(l.taxAmount), inr(l.amount)]),
      `${e.partyName ?? "—"} · ${formatDate(e.invoiceDate)} · Total ${inr(e.total)}`,
    );
  }

  return (
    <div className="animate-fade-in space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-gray-800">Expenses</h2>
          <p className="mt-0.5 text-sm text-gray-500">
            {categories.length} categories · Total spend <span className="font-medium text-gray-700">{inr(grandTotal)}</span>
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setManagingCats(true)}
            className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 transition-all duration-150 hover:bg-gray-50 active:scale-95"
          >
            <Tags size={14} /> Categories
          </button>
          <button
            onClick={() => setExporting(true)}
            disabled={expenses.length === 0}
            className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 transition-all duration-150 hover:bg-gray-50 active:scale-95 disabled:opacity-50"
          >
            <Download size={14} /> Export
          </button>
          <button
            onClick={() =>
              downloadPdf(
                "Expenses",
                ["Date", "Category", "Exp No.", "Party", "Payment Type", "Amount", "Balance", "Status"],
                expenses.map((e) => [formatDate(e.invoiceDate), catOf(e), e.invoiceNo || "—", e.partyName ?? "—", e.paymentType, inr(e.total), inr(e.balance), e.status]),
                { rightAlignFrom: 5, subtitle: `Total spend ${inr(grandTotal)}` }
              )
            }
            disabled={expenses.length === 0}
            className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 transition-all duration-150 hover:bg-gray-50 active:scale-95 disabled:opacity-50"
          >
            <FileText size={14} className="text-rose-600" /> PDF
          </button>
          <button
            onClick={() => setImporting(true)}
            className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 transition-all duration-150 hover:bg-gray-50 active:scale-95"
          >
            <Upload size={14} /> Import
          </button>
          <button
            onClick={() => setCreating(true)}
            className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-sm font-semibold text-white transition-all duration-150 hover:bg-rose-700 active:scale-95"
          >
            <Plus size={15} /> Add Expense
          </button>
        </div>
      </div>

      {error && <div className="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-600">{error}</div>}

      {loading ? (
        <div className="flex min-h-[300px] items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white text-sm text-gray-400">
          <Spinner size={16} className="text-brand-accent" /> Loading expenses…
        </div>
      ) : expenses.length === 0 ? (
        <VyaparEmpty
          icon={Receipt}
          title="No expenses yet"
          hint="Record your first business expense — rent, fuel, wages and more."
          action={
            <button onClick={() => setCreating(true)} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700">
              + Add Expense
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
          {/* Category rail — kept in view and sized to the screen while the expense list scrolls. */}
          <div className="overflow-hidden rounded-xl border border-gray-200 bg-white lg:sticky lg:top-0 lg:flex lg:max-h-[calc(100dvh-7.5rem)] lg:flex-col lg:self-start">
            <div className="border-b border-gray-100 p-3">
              <div className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 transition-colors duration-150 focus-within:border-cyan-500">
                <Search size={15} className="text-gray-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search category"
                  className="w-full bg-transparent text-sm outline-none"
                />
              </div>
            </div>
            <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 px-3 py-1.5 text-[11px] font-medium tracking-wide text-gray-500 uppercase">
              <span>Category</span>
              <span>Amount</span>
            </div>
            <div className="max-h-[560px] overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1">
              {categories.map((c) => {
                const active = c.name === selectedCat;
                return (
                  <button
                    key={c.name}
                    onClick={() => setSelectedCat(c.name)}
                    className={`flex w-full items-center justify-between gap-2 border-b border-gray-50 px-3 py-2.5 text-left transition-colors duration-150 last:border-b-0 ${
                      active ? "bg-cyan-50" : "hover:bg-gray-50"
                    }`}
                  >
                    <span className={`truncate text-sm ${active ? "font-medium text-brand-accent" : "text-gray-700"}`}>{c.name}</span>
                    <span className="shrink-0 text-sm text-gray-600">{inr(c.amount)}</span>
                  </button>
                );
              })}
              {categories.length === 0 && <div className="px-3 py-10 text-center text-sm text-gray-400">No categories match.</div>}
            </div>
          </div>

          {/* Category detail */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4">
              <div>
                <h3 className="text-lg font-semibold text-gray-800">{selectedCat ?? "—"}</h3>
                <p className="text-sm text-gray-400">Expense category</p>
              </div>
              <div className="text-right text-sm">
                <div className="text-gray-500">Total: <span className="font-semibold text-gray-800">{inr(catTotals.total)}</span></div>
                <div className="mt-0.5 text-gray-500">Balance: <span className={`font-semibold ${catTotals.balance > 0 ? "text-rose-600" : "text-emerald-600"}`}>{inr(catTotals.balance)}</span></div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
              <table className="w-full min-w-[720px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50 text-left text-gray-500">
                    <FilterTh label="Date" sortKey="date" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="date" type="date" filter={filters.date} onApply={setFilter} />
                    <FilterTh label="Exp No." sortKey="number" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="number" type="text" filter={filters.number} onApply={setFilter} />
                    <FilterTh label="Party" sortKey="party" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="party" type="text" filter={filters.party} onApply={setFilter} />
                    <FilterTh label="Payment Type" sortKey="paymentType" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="paymentType" type="select" options={filterOptions.paymentType} filter={filters.paymentType} onApply={setFilter} />
                    <FilterTh label="Amount" sortKey="amount" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" filterKey="amount" type="number" filter={filters.amount} onApply={setFilter} />
                    <FilterTh label="Balance" sortKey="balance" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" filterKey="balance" type="number" filter={filters.balance} onApply={setFilter} />
                    <FilterTh label="Status" sortKey="status" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="status" type="select" options={filterOptions.status} filter={filters.status} onApply={setFilter} />
                    <th className="w-10 px-4 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((e) => {
                    const highlighted = openId != null && String(e.id) === openId;
                    return (
                    <tr
                      key={e.id}
                      ref={highlighted ? highlightRef : undefined}
                      onClick={() => setViewing(e)}
                      className={`cursor-pointer border-b border-gray-50 transition-colors duration-150 last:border-b-0 even:bg-gray-50/40 hover:bg-cyan-50/40 ${
                        highlighted ? "bg-amber-50 ring-2 ring-inset ring-amber-300" : ""
                      }`}
                    >

                      <td className="px-4 py-2.5 whitespace-nowrap text-gray-600">{formatDate(e.invoiceDate)}</td>
                      <td className="px-4 py-2.5 text-gray-600">
                        <span className="flex items-center gap-2">
                          {e.invoiceNo || "—"}
                          <BookTag of={e} />
                          <ApprovalBadge state={approvals[e.id]} />
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-gray-700">{e.partyName ?? "—"}</td>
                      <td className="px-4 py-2.5 text-gray-600">{e.paymentType}</td>
                      <td className="px-4 py-2.5 text-right font-medium text-gray-800">{inr(e.total)}</td>
                      <td className={`px-4 py-2.5 text-right ${e.balance > 0 ? "font-medium text-rose-600" : "text-gray-400"}`}>{inr(e.balance)}</td>
                      <td className="px-4 py-2.5">
                        <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${e.status === "Paid" ? "bg-emerald-50 text-emerald-700" : e.status === "Partial" ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700"}`}>{e.status}</span>
                      </td>
                      <td className="px-4 py-2.5 text-right" onClick={(ev) => ev.stopPropagation()}>
                        {/* The same action set every other document row carries. An expense used to
                            offer View/Edit and Delete only — no PDF, no print, no duplicate — even
                            though it is the document a site spends against most often. */}
                        <TxnRowActions
                          docType="EXPENSE"
                          viewOnly={isNormalHere(e)}
                          cancelled={e.cancelled}
                          hasBalance={e.balance > 0}
                          label={e.invoiceNo || catOf(e)}
                          handlers={{
                            onEdit: () => setEditing(e),
                            onDelete: () => remove(e),
                            onPreview: () => setViewing(e),
                            onPrint: () => printOne(e),
                            onShare: () => downloadInvoicePdf(e, parties.find((p) => p.id === e.partyId), items),
                            onOpenPdf: () => previewInvoicePdf(e, parties.find((p) => p.id === e.partyId), items),
                            onShareWhatsApp: () => setSharing({ inv: e, channel: "whatsapp" }),
                            onShareEmail: () => setSharing({ inv: e, channel: "email" }),
                            onHistory: () => setHistory(e),
                            onDuplicate: () => run(() => vyapar.duplicateInvoice(e.id), "Couldn't duplicate this expense."),
                            onCancel: () => cancel(e),
                            onReopen: () => cancel(e),
                          }}
                        />
                      </td>
                    </tr>
                    );
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-sm text-gray-400">{activeCount > 0 ? <>Nothing matches the filter. <button type="button" onClick={clearAll} className="font-medium text-brand-accent hover:underline">Clear filters</button></> : "No transactions in this category."}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {sharing && (
        <ShareDocDialog
          invoice={sharing.inv}
          party={parties.find((p) => p.id === sharing.inv.partyId)}
          items={items}
          channel={sharing.channel}
          noun="Expense"
          onClose={() => setSharing(null)}
        />
      )}

      {viewing && (
        <TransactionDetailDrawer
          title="Expense"
          subtitle={viewing.createdByName ? `entry by ${viewing.createdByName}` : formatDate(viewing.invoiceDate)}
          tone="out"
          number={viewing.invoiceNo || null}
          amountLabel="Amount paid"
          amount={viewing.total}
          status={
            viewing.cancelled
              ? { label: "Cancelled", tone: "muted" }
              : viewing.status === "Paid"
                ? { label: "Paid", tone: "good" }
                : viewing.status === "Partial"
                  ? { label: `Partly paid · ${inr(viewing.balance)} due`, tone: "warn" }
                  : { label: `Unpaid · ${inr(viewing.balance)} due`, tone: "bad" }
          }
          from={{ caption: "Paid by", name: viewing.paymentType || "—", kind: "account" }}
          to={{ caption: "Paid to", name: viewing.partyName || catOf(viewing), kind: viewing.partyName ? "party" : "account" }}
          rows={[
            { label: "Date", value: formatDate(viewing.invoiceDate) },
            { label: "Project", value: projects.find((x) => x.id === String(viewing.projectId))?.name ?? "—" },
            { label: "Recorded by", value: viewing.createdByName ?? "—" },
            {
              label: "Category",
              value: (
                <span className="rounded-md bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700">{catOf(viewing)}</span>
              ),
            },
            { label: "Payment type", value: viewing.paymentType || "—" },
            { label: "Reference no.", value: viewing.paymentReference || "—" },
            ...(viewing.taxAmount > 0 ? [{ label: "Tax", value: inr(viewing.taxAmount) }] : []),
            { label: "Notes", value: viewing.description || "—" },
          ]}
          linked={viewing.lines.map((l, i) => ({
            key: `${i}`,
            label: l.itemName || catOf(viewing),
            sub: [l.description, `${l.quantity} × ${inr(l.rate)}`].filter(Boolean).join(" · "),
            amount: l.amount,
          }))}
          linkedTitle="Items"
          attachment={
            viewing.documentDataUrl
              ? { name: viewing.documentName || "Bill", href: viewing.documentDataUrl }
              : viewing.imageDataUrl
                ? { name: "Bill image", href: viewing.imageDataUrl }
                : null
          }
          approval={
            !isNormalHere(viewing) && approvals[viewing.id] && approvals[viewing.id].status !== "CANCELLED" ? (
              <ApprovalPanel
                entityType={DOC_APPROVAL_TYPE.EXPENSE}
                entityId={viewing.id}
                state={approvals[viewing.id]}
                onChanged={() => {
                  void reloadApprovals();
                  load();
                }}
                rejectHint="Rejecting cancels this expense — it stops counting in balances and can be reopened once fixed."
              />
            ) : undefined
          }
          onClose={() => setViewing(null)}
          tag={<BookTag of={viewing} />}
          onEdit={isNormalHere(viewing) ? undefined : () => { setEditing(viewing); setViewing(null); }}
          onDownload={() => downloadInvoicePdf(viewing, parties.find((p) => p.id === viewing.partyId), items)}
          onDelete={isNormalHere(viewing) ? undefined : async () => {
            const target = viewing;
            setViewing(null);
            await remove(target);
          }}
        />
      )}

      {(creating || editing) && (
        <ExpenseForm
          parties={parties}
          categories={[...new Set([...masterCats.map((c) => c.name), ...catNames.filter((c) => c !== UNCATEGORISED)])]}
          onCategoryAdded={loadCategories}
          existing={editing ?? undefined}
          onClose={() => { setCreating(false); setEditing(null); }}
          onSaved={() => { setCreating(false); setEditing(null); load(); }}
        />
      )}

      {managingCats && (
        <ExpenseCategoryManager
          categories={masterCats}
          onChanged={() => {
            loadCategories();
            load();
          }}
          onClose={() => setManagingCats(false)}
        />
      )}

      {importing && (
        <ImportDialog
          config={documentImportConfig("EXPENSE")}
          onClose={() => setImporting(false)}
          onImported={() => { setImporting(false); load(); }}
        />
      )}

      {exporting && (
        <ExportDialog
          title="Expenses"
          filename="expenses"
          // Every expense, not just the category on screen: the left rail is a way of reading the
          // list, not a filter someone means to carry into a spend report.
          rows={expenses}
          columns={expenseColumns}
          detail={{
            label: "Include expense line details",
            hint: "One row per line, with the expense's own columns repeated against each.",
            lines: (e: Invoice): InvoiceLine[] => e.lines,
            columns: expenseLineColumns,
          }}
          onClose={() => setExporting(false)}
        />
      )}

      {history && <InvoiceHistoryDialog invoice={history} onClose={() => setHistory(null)} />}
    </div>
  );
}

type LineDraft = { itemName: string; description: string; qty: number; rate: number; taxPercent: number };
const emptyLine = (): LineDraft => ({ itemName: "", description: "", qty: 1, rate: 0, taxPercent: 0 });

/**
 * Add or edit an expense — Vyapar's category-first form with a GST toggle that reveals the party
 * and state of supply.
 *
 * Editing was the gap: an expense could be created and deleted but never corrected, so a wrong
 * amount meant deleting the record and re-keying it, which loses its number. With `existing` set
 * the same form prefills and saves through `updateInvoice` instead.
 *
 * Exported so a bank or cash statement's pencil edits an expense in this form too, rather than in
 * the sale/bill form, which calls it a "Sale" and asks a party-less part-paid expense for a customer.
 */
export function ExpenseForm({
  parties,
  categories,
  onCategoryAdded,
  existing,
  onClose,
  onSaved,
}: {
  parties: Party[];
  categories: string[];
  /** A category typed into the picker is saved to the master straight away. */
  onCategoryAdded?: () => void;
  existing?: Invoice;
  onClose: () => void;
  onSaved: () => void;
}) {
  // An expense counts as GST-bearing if it was booked against a party or carries tax — that's the
  // only trace the toggle leaves on the saved record.
  const [gst, setGst] = useState(
    existing != null && (existing.partyId != null || existing.taxAmount > 0)
  );
  const [category, setCategory] = useState(existing?.notes?.trim() ?? "");
  // Added from the picker during this form — shown before the master reloads.
  const [addedCats, setAddedCats] = useState<string[]>([]);
  const categoryChoices = useMemo(() => [...new Set([...categories, ...addedCats])], [categories, addedCats]);

  /** Vyapar-28: "+ Add category" creates a real master entry, not just text on this one expense. */
  async function addCategory(typed: string) {
    const name = typed.trim();
    if (!name) return;
    try {
      const saved = await vyapar.createExpenseCategory(name);
      setAddedCats((c) => [...c, saved.name]);
      setCategory(saved.name);
      onCategoryAdded?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add the category.");
    }
  }
  const [partyId, setPartyId] = useState(existing?.partyId ? String(existing.partyId) : "");
  const [expenseNo, setExpenseNo] = useState(existing?.invoiceNo ?? "");
  const [date, setDate] = useState(existing?.invoiceDate ?? todayIST());
  const [stateOfSupply, setStateOfSupply] = useState(existing?.stateOfSupply ?? "");
  const [lines, setLines] = useState<LineDraft[]>(
    existing?.lines.length
      ? existing.lines.map((l) => ({
          itemName: l.itemName,
          description: l.description ?? "",
          qty: l.quantity,
          rate: l.rate,
          taxPercent: l.taxPercent,
        }))
      : [emptyLine()]
  );
  const [paymentMode, setPaymentMode] = useState(
    existing?.paymentType && existing.paymentType !== "Credit" ? existing.paymentType : "Cash"
  );
  const [reference, setReference] = useState(existing?.paymentReference ?? "");
  // A fully-paid cash expense keeps following its total when a price changes; otherwise the old
  // figure stays "paid" and the difference shows as a balance. Part-paid and credit expenses keep it.
  const [paidTouched, setPaidTouched] = useState(
    existing != null && !(existing.isCash && (existing.paidAmount ?? 0) >= (existing.total ?? 0))
  );
  const [paid, setPaid] = useState(existing?.paidAmount ?? 0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // The receipt travels with the expense. Kept from the existing record too — the update replaces
  // attachments wholesale, so leaving them out of the body used to wipe an imported receipt.
  const [attachment, setAttachment] = useState({
    imageDataUrl: existing?.imageDataUrl ?? null,
    documentName: existing?.documentName ?? null,
    documentDataUrl: existing?.documentDataUrl ?? null,
  });
  // KAN-137: attach the bill/receipt by hand too (optional), not only through Scan with AI.
  const attachInput = useRef<HTMLInputElement>(null);
  const hasAttachment = !!(attachment.imageDataUrl || attachment.documentDataUrl);
  const projectId = useVyaparProjectId();
  const { projects } = useProjects();
  const [selectedProjectId, setSelectedProjectId] = useState(
    existing?.projectId != null ? String(existing.projectId) : projectId != null ? String(projectId) : ""
  );

  // Vyapar-10: a new expense survives being closed midway (to check a setting) as a local draft.
  const draft = useFormDraft(
    existing ? null : "vyapar.EXPENSE",
    { gst, category, partyId, expenseNo, date, stateOfSupply, lines, paymentMode, reference, paidTouched, paid, selectedProjectId },
    Boolean(category.trim()) || lines.some((l) => l.itemName.trim() || l.rate > 0)
  );
  function restoreDraft() {
    const d = draft.offered?.data;
    if (!d) return;
    setGst(d.gst); setCategory(d.category); setPartyId(d.partyId); setExpenseNo(d.expenseNo); setDate(d.date);
    setStateOfSupply(d.stateOfSupply); setLines(d.lines); setPaymentMode(d.paymentMode); setReference(d.reference);
    setPaidTouched(d.paidTouched); setPaid(d.paid); setSelectedProjectId(d.selectedProjectId);
    draft.dismiss();
  }
  const paymentTypeOptions = usePaymentTypeOptions();

  /** Fill the form from a scanned receipt. Values only — the user checks and presses Save. */
  function applyReceipt(r: ScannedReceipt) {
    const filled: string[] = [];
    const extra: string[] = [];
    if (r.category && !category.trim()) {
      setCategory(matchOption(categories, r.category) ?? r.category);
      filled.push("category");
    }
    const d = isoDate(r.date);
    if (d) {
      setDate(d);
      filled.push("date");
    }
    if (r.receiptNo && !expenseNo.trim()) {
      setExpenseNo(r.receiptNo);
      filled.push("bill no.");
    }
    const gstin = validGstin(r.merchantGstin);
    const taxed = !!gstin || (r.taxTotal ?? 0) > 0 || r.lines.some((l) => (l.taxPercent ?? 0) > 0);
    if (taxed) {
      setGst(true);
      const party = matchByNameOrGstin(parties, r.merchantName, gstin);
      if (party && !partyId) {
        setPartyId(String(party.id));
        filled.push("party");
      } else if (!party && r.merchantName) {
        extra.push(`“${r.merchantName}”${gstin ? ` (${gstin})` : ""} isn't a saved party.`);
      }
      const st = stateOfGstin(gstin) ?? matchOption(vyapar.STATES_OF_SUPPLY, r.merchantState);
      if (st && !stateOfSupply) setStateOfSupply(st);
    }
    const slab = (t: number | null) =>
      t == null ? 0 : ALL_TAX_RATES.reduce((best, x) => (Math.abs(x - t) < Math.abs(best - t) ? x : best), 0);
    const read = r.lines
      .filter((l) => l.name || (l.amount ?? 0) > 0 || (l.rate ?? 0) > 0)
      .map((l) => {
        const qty = l.quantity && l.quantity > 0 ? l.quantity : 1;
        return {
          itemName: l.name ?? r.category ?? "",
          description: "",
          qty,
          rate: l.rate ?? (l.amount != null ? Math.round((l.amount / qty) * 100) / 100 : 0),
          taxPercent: taxed ? slab(l.taxPercent) : 0,
        };
      });
    if (read.length === 0 && r.total) {
      read.push({ itemName: r.merchantName ?? r.category ?? "Expense", description: "", qty: 1, rate: r.total, taxPercent: 0 });
    }
    if (read.length) {
      setLines((prev) => [...prev.filter((l) => l.itemName.trim() || l.rate > 0), ...read]);
      filled.push(`${read.length} line${read.length === 1 ? "" : "s"}`);
    }
    if (r.reference && !reference.trim()) {
      setReference(r.reference);
      filled.push("reference");
    }
    if (r.paymentMode) {
      if (/^cash$/i.test(r.paymentMode)) setPaymentMode("Cash");
      else extra.push(`Paid by ${r.paymentMode} — pick the account it came from.`);
    }
    if (r.total) {
      const sum = read.reduce((s, l) => s + l.qty * l.rate * (1 + (taxed ? l.taxPercent : 0) / 100), 0);
      if (read.length && Math.abs(sum - r.total) > Math.max(5, r.total * 0.001)) {
        extra.push(`The receipt says ${inr(r.total)} but the lines add up to ${inr(sum)}.`);
      }
    }
    return filledNote(filled, r.uncertainFields, extra.join(" "));
  }
  const bankAccountFor = useBankAccountResolver();

  const calc = useMemo(() => {
    let net = 0;
    let tax = 0;
    for (const l of lines) {
      const gross = (Number(l.qty) || 0) * (Number(l.rate) || 0);
      net += gross;
      tax += gst ? (gross * (Number(l.taxPercent) || 0)) / 100 : 0;
    }
    return { net, tax, total: Math.round(net + tax) };
  }, [lines, gst]);

  const paidDisplay = paidTouched ? paid : calc.total;

  function setLine(idx: number, patch: Partial<LineDraft>) {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }

  async function save() {
    if (!category.trim()) {
      setError("Choose an expense category.");
      return;
    }
    const clean = lines.filter((l) => l.itemName.trim() || l.rate > 0);
    if (clean.length === 0) {
      setError("Add at least one expense line.");
      return;
    }
    if (!selectedProjectId) {
      setError("Select a project.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const body: vyapar.InvoiceInput = {
        docType: "EXPENSE",
        projectId: selectedProjectId ? Number(selectedProjectId) : null,
        invoiceNo: expenseNo || undefined,
        partyId: gst && partyId ? Number(partyId) : null,
        invoiceDate: date,
        notes: category.trim(), // category lives here until the backend adds a column
        stateOfSupply: gst ? stateOfSupply || null : null,
        paidAmount: Math.min(paidDisplay, calc.total),
        isCash: paidDisplay >= calc.total,
        paymentType: paymentMode,
        imageDataUrl: attachment.imageDataUrl,
        documentName: attachment.documentName,
        documentDataUrl: attachment.documentDataUrl,
        // Same reason as the invoice builder: the account's balance and statement key off
        // bankAccountId, not off the free-text payment type. See bankScope.
        bankAccountId: bankAccountFor(paymentMode),
        lines: clean.map((l) => ({
          itemId: null,
          itemName: l.itemName.trim() || category.trim(),
          description: l.description || null,
          unit: null,
          quantity: Number(l.qty) || 1,
          rate: Number(l.rate) || 0,
          discountPercent: 0,
          taxPercent: gst ? Number(l.taxPercent) || 0 : 0,
        })),
      };
      if (existing) await vyapar.updateInvoice(existing.id, body);
      else await vyapar.createInvoice(body);
      draft.clear();
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save this expense.");
      setSaving(false);
    }
  }

  return (
    <Drawer
      title={existing ? `Edit ${existing.invoiceNo || "Expense"}` : "Expense"}
      onClose={onClose}
      onSave={save}
      saveLabel={saving ? "Saving…" : "Save"}
      width="max-w-4xl"
    >
      <div className="space-y-5">
        {draft.offered && (
          <DraftBanner what="expense" savedAt={draft.offered.savedAt} onRestore={restoreDraft} onDiscard={draft.clear} />
        )}
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}

        {/* GST toggle — reveals the party & place of supply, like Vyapar */}
        <div className="flex items-center gap-3">
          <span className="text-base font-semibold text-gray-800">Expense</span>
          <div className="flex items-center gap-2">
            <span className={`text-sm ${gst ? "font-medium text-brand-accent" : "text-gray-400"}`}>GST</span>
            <button
              type="button"
              role="switch"
              aria-checked={gst}
              onClick={() => setGst((v) => !v)}
              className={`relative h-6 w-11 rounded-full transition-colors duration-200 ${gst ? "bg-brand-accent" : "bg-gray-300"}`}
            >
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${gst ? "left-[22px]" : "left-0.5"}`} />
            </button>
          </div>
          {(attachment.imageDataUrl || attachment.documentDataUrl) && (
            <button
              type="button"
              onClick={() =>
                previewFile({
                  name: attachment.documentName ?? "Receipt",
                  url: attachment.imageDataUrl ?? attachment.documentDataUrl ?? null,
                })
              }
              className="ml-auto flex items-center gap-1 text-xs text-gray-500 hover:text-brand-accent"
            >
              <FileText size={13} /> {attachment.documentName ?? "Receipt attached"}
            </button>
          )}
        </div>

        <ScanButton
          kind="RECEIPT"
          hint="Photo or PDF of the receipt"
          hints={{ "Expense categories to choose from": categories.join(", ") }}
          onFile={async (file) => {
            const a = await fileToAttachment(file).catch(() => null);
            if (a) setAttachment(a);
          }}
          onResult={applyReceipt}
        />

        {/* KAN-137: optional attachment — a photo or PDF of the bill, kept with the expense. */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-gray-200 px-3 py-2">
          <Paperclip size={14} className="text-gray-400" />
          <span className="text-xs font-medium text-gray-600">Attachment</span>
          <span className="text-xs text-gray-400">(optional)</span>
          {hasAttachment ? (
            <>
              <button
                type="button"
                onClick={() =>
                  previewFile({
                    name: attachment.documentName ?? "Receipt",
                    url: attachment.imageDataUrl ?? attachment.documentDataUrl ?? null,
                  })
                }
                className="flex items-center gap-1 text-xs font-medium text-brand-accent hover:underline"
              >
                <FileText size={13} /> {attachment.documentName ?? "Receipt"}
              </button>
              <button
                type="button"
                onClick={() => setAttachment({ imageDataUrl: null, documentName: null, documentDataUrl: null })}
                aria-label="Remove attachment"
                className="rounded p-0.5 text-gray-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <X size={13} />
              </button>
            </>
          ) : null}
          <button
            type="button"
            onClick={() => attachInput.current?.click()}
            className="ml-auto rounded-md border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-600 hover:border-brand-accent hover:text-brand-accent"
          >
            {hasAttachment ? "Replace" : "Attach bill / receipt"}
          </button>
          <input
            ref={attachInput}
            type="file"
            accept="image/*,application/pdf"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              const a = await fileToAttachment(file).catch(() => null);
              if (a) setAttachment(a);
              else setError("Couldn't read that file. Use a photo or PDF.");
            }}
          />
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="space-y-3">
            <DrawerField label="Project" required>
              <Select
                value={selectedProjectId}
                onChange={setSelectedProjectId}
                placeholder="Select project"
                options={[{ value: "", label: "Select project" }, ...projects.map((p) => ({ value: p.id, label: p.name }))]}
              />
            </DrawerField>
            <DrawerField label="Expense Category" required>
              {/* Themed picker in place of the browser's <datalist>, whose unstyled list looked
                  nothing like the rest of the form. Typing a new name still creates it. */}
              <TypeaheadPicker<string>
                value={category}
                onChange={setCategory}
                rows={categoryChoices}
                getKey={(c) => c}
                getLabel={(c) => c}
                onPick={setCategory}
                onCreate={(typed) => void addCategory(typed)}
                createLabel="Add category"
                placeholder="Select or type a category"
                inputClassName="input"
                autoFocus
              />
            </DrawerField>
            {gst && (
              <DrawerField label="Party">
                <Select
                  value={partyId}
                  onChange={setPartyId}
                  placeholder="Search by name / phone"
                  options={[
                    { value: "", label: "Select party" },
                    // Deactivated parties are hidden unless this entry already uses one.
                    ...vyapar.partiesForProject(parties, selectedProjectId)
                      .filter((p) => p.isActive !== false || String(p.id) === partyId)
                      .map((p) => ({ value: String(p.id), label: p.name })),
                  ]}
                />
              </DrawerField>
            )}
          </div>
          <div className="space-y-3">
            <DrawerField label="Expense No.">
              <input value={expenseNo} onChange={(e) => setExpenseNo(e.target.value)} placeholder="Auto" className="input" />
            </DrawerField>
            <DrawerField label={gst ? "Bill Date" : "Date"}>
              <DatePicker value={date} onChange={setDate} placeholder="Date" />
            </DrawerField>
            {gst && (
              <DrawerField label="State of supply">
                <Select
                  value={stateOfSupply}
                  onChange={setStateOfSupply}
                  placeholder="Select"
                  options={[{ value: "", label: "Select" }, ...vyapar.STATES_OF_SUPPLY.map((s) => ({ value: s, label: s }))]}
                />
              </DrawerField>
            )}
          </div>
        </div>

        {/* Line grid */}
        <div className="overflow-x-auto rounded-xl border border-gray-200">
          <table className="vy-grid w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50 text-left text-[11px] font-medium tracking-wide text-gray-500 uppercase">
                <th className="w-8 px-2 py-2 text-center">#</th>
                <th className="px-2 py-2">Item</th>
                <th className="w-20 px-2 py-2 text-right">Qty</th>
                <th className="w-28 px-2 py-2 text-right">Price/Unit</th>
                {gst && <th className="w-20 px-2 py-2 text-right">Tax %</th>}
                <th className="w-28 px-2 py-2 text-right">Amount</th>
                <th className="w-8 px-1 py-2" />
              </tr>
            </thead>
            <tbody>
              {lines.map((l, idx) => {
                const gross = (Number(l.qty) || 0) * (Number(l.rate) || 0);
                const amount = gross + (gst ? (gross * (Number(l.taxPercent) || 0)) / 100 : 0);
                return (
                  <tr key={idx} className="border-b border-gray-50 last:border-b-0">
                    <td className="px-2 py-1.5 text-center text-xs text-gray-400">{idx + 1}</td>
                    <td className="px-2 py-1.5">
                      <input
                        value={l.itemName}
                        onChange={(e) => setLine(idx, { itemName: e.target.value })}
                        placeholder="Item / description"
                        className="w-full rounded-md border border-gray-200 px-2 py-1 text-sm outline-none focus:border-cyan-500"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input type="number" value={l.qty} onChange={(e) => setLine(idx, { qty: Number(e.target.value) })} className="w-full rounded-md border border-gray-200 px-2 py-1 text-right text-sm outline-none focus:border-cyan-500" />
                    </td>
                    <td className="px-2 py-1.5">
                      <input type="number" value={l.rate} onChange={(e) => setLine(idx, { rate: Number(e.target.value) })} className="w-full rounded-md border border-gray-200 px-2 py-1 text-right text-sm outline-none focus:border-cyan-500" />
                    </td>
                    {gst && (
                      <td className="px-2 py-1.5">
                        <Select value={String(l.taxPercent)} onChange={(v) => setLine(idx, { taxPercent: Number(v) })} size="sm" options={taxRateOptions(l.taxPercent, extraGstRates())} />
                      </td>
                    )}
                    <td className="px-2 py-1.5 text-right font-medium text-gray-800">{inr(amount)}</td>
                    <td className="px-1 py-1.5">
                      {lines.length > 1 && (
                        <button onClick={() => setLines((p) => p.filter((_, i) => i !== idx))} className="rounded-md p-1 text-gray-300 transition-colors duration-150 hover:bg-rose-50 hover:text-rose-600">
                          <X size={13} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              <tr className="border-t border-gray-200 bg-gray-50">
                <td className="px-2 py-2" />
                <td className="px-2 py-2">
                  <button onClick={() => setLines((p) => [...p, emptyLine()])} className="flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-600 transition-all duration-150 hover:border-brand-accent hover:text-brand-accent active:scale-95">
                    <Plus size={12} /> Add Row
                  </button>
                </td>
                <td colSpan={gst ? 4 : 3} className="px-2 py-2 text-right text-xs font-medium text-gray-500">
                  TOTAL <span className="ml-2 text-sm text-gray-800">{inr(calc.total)}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Payment + totals */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="space-y-3">
            <DrawerField label="Payment Type">
              <Select value={paymentMode} onChange={setPaymentMode} options={paymentTypeOptions} />
            </DrawerField>
            <DrawerField label="Reference No.">
              <input value={reference} onChange={(e) => setReference(e.target.value)} className="input" placeholder="NEFT / cheque no" />
            </DrawerField>
          </div>
          <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50/60 p-4 text-sm">
            <div className="flex items-center justify-between"><span className="text-gray-500">Sub Total</span><span className="font-medium text-gray-800">{inr(calc.net)}</span></div>
            {gst && <div className="flex items-center justify-between"><span className="text-gray-500">Tax</span><span className="font-medium text-gray-800">{inr(calc.tax)}</span></div>}
            <div className="mt-1 flex items-center justify-between border-t border-gray-200 pt-2"><span className="font-semibold text-gray-700">Total</span><span className="text-lg font-semibold text-gray-900">{inr(calc.total)}</span></div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-gray-500">Paid</span>
              <div className="flex items-center gap-1">
                <span className="text-xs text-gray-400">₹</span>
                <input type="number" value={paidDisplay} onChange={(e) => { setPaid(Number(e.target.value)); setPaidTouched(true); }} className="w-28 rounded-md border border-gray-200 px-2 py-1 text-right text-sm outline-none focus:border-cyan-500" />
              </div>
            </div>
            <div className="flex items-center justify-between"><span className="text-gray-500">Balance</span><span className={`font-medium ${calc.total - paidDisplay > 0 ? "text-rose-600" : "text-emerald-600"}`}>{inr(Math.max(0, calc.total - paidDisplay))}</span></div>
          </div>
        </div>
      </div>
    </Drawer>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function formatDate(iso: string | null): string {
  const v = (iso ?? "").trim();
  if (!v) return "—";
  // ISO (2025-10-31) → "31 Oct 2025"; legacy imported rows (raw DD/MM/YYYY) are shown as-is.
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) {
    const [y, m, d] = v.slice(0, 10).split("-");
    return `${d} ${MONTHS[Number(m) - 1] ?? m} ${y}`;
  }
  return v;
}
