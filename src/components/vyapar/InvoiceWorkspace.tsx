"use client";

import { BookTag, isViewOnly, isNormalHere, sideBillHref, useBookFilter } from "@/components/vyapar/BookTag";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { decideApproval, getApprovalChainActive, resubmitApproval } from "@/lib/api";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { VyaparEmpty } from "@/components/vyapar/VyaparShell";
import { Drawer, DrawerField } from "@/components/Drawer";
import { Select } from "@/components/Select";
import { Spinner } from "@/components/Spinner";
import { DatePicker } from "@/components/DatePicker";
import { InvoiceBuilder } from "@/components/vyapar/InvoiceBuilder";
import { UploadBillDialog, type BillAttachment } from "@/components/vyapar/UploadBillDialog";
import { ImportDialog } from "@/components/vyapar/ImportDialog";
import { documentImportConfig } from "@/lib/vyaparImportConfigs";
import { FilterTh, useColumnFilters } from "@/components/vyapar/ColumnFilter";
import { DateRangeFilter, defaultRange, inRange, type DateRange } from "@/components/vyapar/DateRangeFilter";
import { InvoiceHistoryDialog, TxnRowActions } from "@/components/vyapar/TxnRowActions";
import { useTableSort } from "@/lib/useTableSort";
import { inr, bookDate } from "@/lib/format";
import { useVyaparProjectId } from "@/lib/projectScope";
import { takePoDraft, type PoDraft } from "@/lib/poHandoff";
import { downloadInvoicePdf, downloadPdf, previewInvoicePdf, printRows } from "@/lib/vyaparExport";
import { ExportDialog, type ExportColumn } from "@/components/vyapar/ExportDialog";
import { useProjects } from "@/lib/useProjects";
import * as vyapar from "@/lib/vyaparApi";
import { fullInvoiceNo } from "@/lib/vyaparApi";
import type { DocType, Invoice, InvoiceLine, Item, Party } from "@/lib/vyaparApi";
import { Download, FileText, Plus, Search, Upload } from "lucide-react";
import { ApprovalBadge, ApprovalPanel, wasRecalled } from "@/components/approval/ApprovalBadge";
import { TransactionDetailDrawer } from "@/components/vyapar/TransactionDetailDrawer";
import { ShareDocDialog, type ShareChannel } from "@/components/vyapar/ShareDocDialog";
import type { TxnRowLocks } from "@/components/vyapar/TxnRowActions";
import { DOC_APPROVAL_TYPE, useApprovalStates } from "@/lib/approvals";
import { isBackgroundRefresh, useAutoRefresh } from "@/lib/autoRefresh";
import { todayIST } from "@/lib/datetime";
import { PAYMENT_CATEGORIES, isGovernmentCategory } from "@/lib/vyaparConfig";

const PAYMENT_TYPES = ["Cash", "Credit", "Bank", "UPI", "Cheque"];

/**
 * The Sale/Purchase workspace — a document list plus the invoice builder, driven entirely by
 * `docType`. Vyapar treats every document the same way, so one component covers sale invoices,
 * purchase bills, estimates and returns.
 */
export function InvoiceWorkspace({
  docType,
  title,
  accent = "brand",
  projectId: projectOverride,
}: {
  docType: DocType;
  title: string;
  accent?: "brand" | "rose";
  /** Pin to one project — set by the Project workspace, which embeds this surface. */
  projectId?: number;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const projectId = useVyaparProjectId(projectOverride);
  // Estimates, proformas and sale orders are non-payment/planning docs — no payment status, a
  // Ref/Order No. instead of an invoice number, and a quotation/order summary, not received/balance.
  const isOrder = docType === "SALE_ORDER" || docType === "PURCHASE_ORDER";
  const NON_PAYMENT =
    docType === "ESTIMATE" || docType === "PROFORMA" || isOrder || docType === "DELIVERY_CHALLAN";
  const noun =
    docType === "PURCHASE" ? "Purchase"
      : docType === "ESTIMATE" ? "Estimate"
        : docType === "PROFORMA" ? "Proforma"
          : docType === "SALE_ORDER" ? "Sale Order"
            : docType === "PURCHASE_ORDER" ? "Purchase Order"
              : docType === "DELIVERY_CHALLAN" ? "Delivery Challan"
                : docType === "SALE_RETURN" ? "Credit Note"
                  : docType === "PURCHASE_RETURN" ? "Debit Note"
                    : "Sale";
  const numberColLabel =
    isOrder ? "Order no"
      : docType === "DELIVERY_CHALLAN" ? "Challan no"
        : docType === "SALE_RETURN" || docType === "PURCHASE_RETURN" ? "Return no"
          : docType === "ESTIMATE" || docType === "PROFORMA" ? "Ref no"
            : "Invoice no";
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  // Where each document stands on its approval ladder (Settings → Multi Level Approval).
  const approvalType = DOC_APPROVAL_TYPE[docType] ?? null;
  const invoiceIds = useMemo(() => invoices.map((i) => i.id), [invoices]);
  const { states: approvals, reload: reloadApprovals } = useApprovalStates(approvalType, invoiceIds);
  const [parties, setParties] = useState<Party[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | "Paid" | "Partial" | "Unpaid">("All");
  /**
   * KAN-76: purchase orders read like Onsite's list — an Approval column (and filter) on every row,
   * and a PO Status. Orders raised before the chain was published, or imported, have no request:
   * they show "Not sent" with a Send action instead of a blank.
   */
  const isPoList = docType === "PURCHASE_ORDER";
  const [approvalFilter, setApprovalFilter] = useState<"All" | "Pending" | "Mine" | "Approved" | "Rejected" | "Not sent">("All");
  const [sending, setSending] = useState<number | null>(null);
  const approvalBucket = useCallback(
    (i: Invoice): "Pending" | "Approved" | "Rejected" | "Not sent" => {
      const st = approvals[i.id];
      if (!st || st.status === "CANCELLED") return "Not sent";
      return st.status === "APPROVED" ? "Approved" : st.status === "REJECTED" ? "Rejected" : "Pending";
    },
    [approvals],
  );
  /** Whether purchase orders go through approval at all — "Not sent" only blocks output if they do. */
  const [poChainActive, setPoChainActive] = useState(false);
  useEffect(() => {
    if (!isPoList) return;
    let off = false;
    getApprovalChainActive("PURCHASE_ORDER")
      .then((r) => !off && setPoChainActive(!!r?.active))
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [isPoList]);

  /**
   * What a purchase order may do until it is approved. Waiting for approval: it can't be changed
   * (Recall it first) and can't be downloaded or shared. Rejected, recalled or not yet sent (while a
   * chain is published): it can be fixed, but not issued. Approved — or no chain at all: anything.
   */
  const poLocks = useCallback(
    (i: Invoice): TxnRowLocks | undefined => {
      if (!isPoList) return undefined;
      const st = approvals[i.id];
      if (st?.status === "PENDING") {
        return {
          edit: "Waiting for approval — this order can't be edited. Recall it to make changes.",
          output: "Download and share open once the order is approved.",
        };
      }
      if (st?.status === "APPROVED") return {};
      if (st?.status === "REJECTED") return { output: "Rejected — fix the order and send it for approval again before issuing it." };
      if (st && wasRecalled(st)) return { output: "Recalled — send it for approval again once it's changed." };
      return poChainActive ? { output: "Send this order for approval first — it can be downloaded once approved." } : {};
    },
    [isPoList, approvals, poChainActive],
  );
  const [sharing, setSharing] = useState<{ inv: Invoice; channel: ShareChannel } | null>(null);

  const poStatus = (i: Invoice) =>
    i.cancelled ? "Cancelled" : i.poClosed || /Onsite PO status:\s*Closed/i.test(i.description ?? "") ? "Closed" : "Open";
  /**
   * KAN-76: approve or reject an order straight from the list when it's waiting on you. Rejecting
   * cancels the PO (it keeps its number and can be reopened once it's fixed) — the approval chain's
   * usual rule — so a wrong order can't be issued.
   */
  async function decidePo(inv: Invoice, approve: boolean) {
    if (!approvalType) return;
    let note: string | undefined;
    if (!approve) {
      const why = prompt(`Reject ${fullInvoiceNo(inv)}? It will be cancelled. Reason (optional):`, "");
      if (why === null) return;
      note = why.trim() || undefined;
    }
    setSending(inv.id);
    setError("");
    try {
      await decideApproval(approvalType, inv.id, approve ? "APPROVE" : "REJECT", note);
      await reloadApprovals();
      if (!approve) load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't record the decision.");
    } finally {
      setSending(null);
    }
  }

  async function sendForApproval(inv: Invoice) {
    if (!approvalType) return;
    setSending(inv.id);
    setError("");
    try {
      const st = await resubmitApproval(approvalType, inv.id);
      if (!st && !poChainActive) setError("Purchase orders have no published approval chain yet — set one up in Settings → Multi Level Approval.");
      await reloadApprovals();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send this order for approval.");
    } finally {
      setSending(null);
    }
  }
  const [editing, setEditing] = useState<Invoice | null>(null);
  const [creating, setCreating] = useState(false);
  /** A purchase order carried over from an awarded RFQ, waiting for the builder to open. */
  const [prefill, setPrefill] = useState<PoDraft | null>(null);
  const [importing, setImporting] = useState(false);
  const [paying, setPaying] = useState<Invoice | null>(null);
  const [uploading, setUploading] = useState(false);
  /** The file chosen in Upload Bill, held until the Purchase form opens and takes it. */
  const [uploadedBill, setUploadedBill] = useState<BillAttachment | null>(null);
  /** Upload Bill's "Scan & fill": the builder reads the uploaded bill with AI as it opens. */
  const [scanUploaded, setScanUploaded] = useState(false);
  const [history, setHistory] = useState<Invoice | null>(null);
  // ⋮ → Preview: the read-only detail panel (the one Expenses opens), not the edit form.
  const [viewing, setViewing] = useState<Invoice | null>(null);
  const [exporting, setExporting] = useState(false);
  const { projects } = useProjects();
  // Vyapar opens every transaction list on the current year, not on everything ever recorded.
  const [range, setRange] = useState<DateRange>(() => defaultRange("This Year"));

  /** In the private books a normal entry opens as a read-only panel instead of the form. */
  const openRow = (i: Invoice) => (isViewOnly(i) ? setViewing(i) : setEditing(i));
  const { shown: ofBook, control: bookFilter } = useBookFilter(invoices);

  const load = useCallback(async () => {
    if (!isBackgroundRefresh()) setLoading(true);
    setError("");
    try {
      const [inv, pty, itm] = await Promise.all([
        vyapar.getInvoices(docType, projectId),
        vyapar.getParties(undefined, projectId),
        vyapar.getItems(projectId),
      ]);
      setInvoices(inv);
      setParties(pty);
      setItems(itm);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load documents.");
    } finally {
      setLoading(false);
    }
  }, [docType, projectId]);
  useAutoRefresh(load);

  useEffect(() => {
    load();
  }, [load]);

  // ?new=1 opens the builder straight away (used by the dashboard's Add Sale/Purchase buttons).
  // ?new= opens the create form. The flag is stripped from the URL as soon as it's consumed:
  // leaving it there means the next Alt+<key> press (or another click on "Add Sale") pushes an
  // identical URL, `params` never changes, this effect never re-runs, and the shortcut looks dead.
  useEffect(() => {
    if (!params?.get("new")) return;
    // An award (from=rfq) or a subcon bill (from=wo) hands the whole document over rather than
    // pushing it through the URL; see poHandoff.
    // Reading it here (not in the builder) keeps the one-shot take tied to this one navigation.
    // Functional update, and deliberately so: Strict Mode runs this effect twice in development,
    // and a second bare take would return null (the draft is read once and cleared) and wipe the
    // one already in hand. Keeping what we hold makes the double-invoke harmless.
    if (params.get("from")) setPrefill((prev) => prev ?? takePoDraft());
    setCreating(true);
    const rest = new URLSearchParams(params.toString());
    rest.delete("new");
    rest.delete("from");
    const qs = rest.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [params, router, pathname]);

  // ?open=<id> opens a specific document — how party/item ledgers deep-link back to their source.
  useEffect(() => {
    const openId = params?.get("open");
    if (!openId) return;
    const found = invoices.find((i) => String(i.id) === openId);
    if (found) openRow(found);
  }, [params, invoices]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ofBook.filter((i) => {
      if (!inRange(i.invoiceDate, range)) return false;
      if (statusFilter !== "All" && i.status !== statusFilter) return false;
      if (isPoList && approvalFilter !== "All") {
        if (approvalFilter === "Mine") {
          if (!approvals[i.id]?.canActNow) return false;
        } else if (approvalBucket(i) !== approvalFilter) return false;
      }
      if (!q) return true;
      return [fullInvoiceNo(i), i.partyName, i.invoiceDate].some((f) => f?.toLowerCase().includes(q));
    });
  }, [ofBook, search, statusFilter, range, isPoList, approvalFilter, approvals, approvalBucket]);

  const projectNames = useMemo(() => new Map(projects.map((p) => [String(p.id), p.name])), [projects]);

  // Vyapar-style per-column funnels stack on top of the search/status filter.
  const columns = useMemo(
    () => ({
      // Match what the table shows (02/08/2026) as well as the stored ISO date (2026-08-02).
      date: { get: (i: Invoice) => i.invoiceDate, type: "date" as const },
      number: { get: (i: Invoice) => fullInvoiceNo(i), type: "text" as const },
      party: { get: (i: Invoice) => i.partyName ?? "", type: "text" as const },
      project: { get: (i: Invoice) => projectNames.get(String(i.projectId)) ?? "", type: "select" as const },
      // `options` here is only a floor — the real list is whatever the rows contain, since a
      // payment type is a bank/cash account name rather than a fixed vocabulary. See useColumnFilters.
      paymentType: { get: (i: Invoice) => i.paymentType, type: "select" as const, options: PAYMENT_TYPES },
      // Vyapar-17: supplier bill vs a Government due. Older bills have none — they read as supplier.
      paymentCategory: { get: (i: Invoice) => i.paymentCategory || PAYMENT_CATEGORIES[0], type: "select" as const, options: [...PAYMENT_CATEGORIES] },
      amount: { get: (i: Invoice) => i.total, type: "number" as const },
      balance: { get: (i: Invoice) => i.balance, type: "number" as const },
      status: { get: (i: Invoice) => i.status, type: "select" as const, options: ["Paid", "Partial", "Unpaid", "Cancelled"] },
    }),
    [projectNames]
  );
  const { filtered, filters, setFilter, clearAll, options: filterOptions } = useColumnFilters(rows, columns);

  // Sortable columns — defaults to newest first, like Vyapar's own lists.
  const { sorted, sortKey, sortDir, toggle } = useTableSort<Invoice>(
    filtered,
    {
      date: (i) => i.invoiceDate,
      number: (i) => fullInvoiceNo(i),
      party: (i) => i.partyName,
      project: (i) => projectNames.get(String(i.projectId)) ?? "",
      paymentType: (i) => i.paymentType,
      paymentCategory: (i) => i.paymentCategory || PAYMENT_CATEGORIES[0],
      amount: (i) => i.total,
      balance: (i) => i.balance,
      status: (i) => i.status,
    },
    { key: "date", dir: "desc" },
  );

  const totals = useMemo(() => {
    // Cancelled documents stay in the list but stop counting towards the period's money.
    const live = filtered.filter((i) => !i.cancelled);
    const total = live.reduce((s, i) => s + i.total, 0);
    const received = live.reduce((s, i) => s + i.paidAmount, 0);

    /**
     * Vyapar's "▲ 69.01% vs last year" badge: the same span of days immediately before the
     * selected range. Needs an explicit range on both ends, so "All" shows no comparison.
     */
    let deltaPercent: number | null = null;
    if (range.from && range.to) {
      const from = new Date(range.from);
      const to = new Date(range.to);
      const span = to.getTime() - from.getTime();
      const prevTo = new Date(from.getTime() - 86_400_000);
      const prevFrom = new Date(prevTo.getTime() - span);
      const iso = (d: Date) => d.toISOString().slice(0, 10);
      const prevTotal = invoices
        .filter((i) => !i.cancelled && i.invoiceDate)
        .filter((i) => {
          const d = i.invoiceDate!.slice(0, 10);
          return d >= iso(prevFrom) && d <= iso(prevTo);
        })
        .reduce((s, i) => s + i.total, 0);
      // A jump from nothing isn't a percentage, so leave the badge off rather than show ∞.
      if (prevTotal > 0) deltaPercent = ((total - prevTotal) / prevTotal) * 100;
    }

    return { total, received, balance: total - received, deltaPercent };
  }, [filtered, invoices, range]);

  async function remove(inv: Invoice) {
    if (!confirm(`Delete ${fullInvoiceNo(inv)}? Stock and balances will be reversed.`)) return;
    try {
      await vyapar.deleteInvoice(inv.id);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete this document.");
    }
  }

  /** Runs one of the row actions and refreshes, surfacing any failure in the page's error strip. */
  async function run(action: () => Promise<unknown>, failure: string) {
    try {
      await action();
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : failure);
    }
  }

  /**
   * Cancel keeps the document and its number but takes it out of the balances — Vyapar treats it
   * as distinct from delete, so the confirmation has to say which one this is.
   */
  function cancel(inv: Invoice) {
    if (!confirm(`Cancel ${fullInvoiceNo(inv)}? It stays in the books but stops counting towards balances and stock.`)) return;
    run(() => vyapar.cancelInvoice(inv.id), "Couldn't cancel this document.");
  }

  function reopen(inv: Invoice) {
    run(() => vyapar.reopenInvoice(inv.id), "Couldn't reopen this document.");
  }

  function duplicate(inv: Invoice) {
    run(() => vyapar.duplicateInvoice(inv.id), "Couldn't duplicate this document.");
  }

  function convertToReturn(inv: Invoice) {
    const noun = docType === "PURCHASE" ? "debit note" : "credit note";
    if (!confirm(`Raise a ${noun} against ${fullInvoiceNo(inv)}?`)) return;
    run(() => vyapar.convertToReturn(inv.id), "Couldn't convert this document.");
  }

  /** Print one document, using the same table renderer the list export uses. */
  function printOne(inv: Invoice) {
    printRows(
      `${noun} · ${fullInvoiceNo(inv)}`,
      ["Item", "Qty", "Rate", "Tax", "Amount"],
      inv.lines.map((l) => [l.itemName, l.quantity, inr(l.rate), inr(l.taxAmount), inr(l.amount)]),
      `${inv.partyName ?? "—"} · ${bookDate(inv.invoiceDate)} · Total ${inr(inv.total)}`
    );
  }

  const partyOf = (inv: Invoice) => parties.find((p) => p.id === inv.partyId);

  /**
   * Every field the document carries, offered to the export picker. This used to be eight
   * hand-picked columns with no line items at all, so an exported sales register couldn't tell you
   * what had actually been sold. HSN is resolved off the item catalogue, as it is for the PDF —
   * it lives on the item master, not on the line.
   */
  const exportColumns: ExportColumn<Invoice>[] = useMemo(() => {
    const cols: ExportColumn<Invoice>[] = [
      { key: "date", label: "Date", value: (i) => i.invoiceDate ?? "" },
      { key: "no", label: numberColLabel, value: (i) => fullInvoiceNo(i) },
      { key: "party", label: "Party", value: (i) => i.partyName ?? i.billingName ?? "" },
      { key: "partyPhone", label: "Party Phone", value: (i) => partyOf(i)?.phone ?? "" },
      { key: "partyGstin", label: "Party GSTIN", value: (i) => partyOf(i)?.gstin ?? "" },
      { key: "billingAddress", label: "Billing Address", value: (i) => partyOf(i)?.billingAddress ?? i.billingAddress ?? "" },
      { key: "state", label: "Place of Supply", value: (i) => i.stateOfSupply ?? "" },
      { key: "project", label: "Project", value: (i) => projects.find((p) => p.id === String(i.projectId))?.name ?? "" },
      { key: "subTotal", label: "Sub Total", value: (i) => i.subTotal },
      { key: "discount", label: "Discount", value: (i) => i.discount },
      { key: "discountPercent", label: "Discount %", value: (i) => i.discountPercent },
      { key: "taxAmount", label: "Tax Amount", value: (i) => i.taxAmount },
      { key: "roundOff", label: "Round Off", value: (i) => i.roundOff },
      { key: "total", label: "Total", value: (i) => i.total },
    ];
    // Payment columns are meaningless on an estimate or an order — those never settle.
    if (!NON_PAYMENT) {
      cols.push(
        { key: "paid", label: docType === "PURCHASE" ? "Paid" : "Received", value: (i) => i.paidAmount },
        { key: "balance", label: "Balance", value: (i) => i.balance },
        { key: "status", label: "Status", value: (i) => i.status },
        { key: "paymentType", label: "Payment Type", value: (i) => i.paymentType },
        { key: "paymentReference", label: "Payment Reference", value: (i) => i.paymentReference ?? "" },
        ...(docType === "PURCHASE" ? [{ key: "paymentCategory", label: "Payment For", value: (i: Invoice) => i.paymentCategory || PAYMENT_CATEGORIES[0] }] : []),
        { key: "dueDate", label: "Due Date", value: (i) => i.dueDate ?? "" }
      );
    }
    cols.push(
      { key: "cancelled", label: "Cancelled", value: (i) => (i.cancelled ? "Yes" : "No") },
      { key: "terms", label: "Terms", value: (i) => i.terms ?? "" },
      { key: "description", label: "Description", value: (i) => i.description ?? "" },
      { key: "notes", label: "Notes", value: (i) => i.notes ?? "" }
    );
    return cols;
  }, [items, parties, projects, NON_PAYMENT, docType, numberColLabel]);

  const exportLineColumns: ExportColumn<InvoiceLine>[] = useMemo(
    () => [
      { key: "itemName", label: "Item", value: (l) => l.itemName },
      { key: "itemDescription", label: "Item Description", value: (l) => l.description ?? "" },
      // The line's own HSN wins; the item master is the fallback for documents saved before
      // the line carried one.
      { key: "hsn", label: "HSN/SAC", value: (l) => l.hsn?.trim() || (l.itemId == null ? "" : (items.find((it) => it.id === l.itemId)?.hsn ?? "")) },
      { key: "quantity", label: "Qty", value: (l) => l.quantity },
      { key: "unit", label: "Unit", value: (l) => l.unit ?? "" },
      { key: "rate", label: "Rate", value: (l) => l.rate },
      { key: "lineDiscountPercent", label: "Item Discount %", value: (l) => l.discountPercent },
      { key: "lineDiscount", label: "Item Discount", value: (l) => l.discountAmount },
      { key: "taxCode", label: "Tax", value: (l) => l.taxCode ?? "" },
      { key: "taxPercent", label: "Tax %", value: (l) => l.taxPercent },
      { key: "lineTax", label: "Item Tax Amount", value: (l) => l.taxAmount },
      { key: "itc", label: "ITC Eligibility", value: (l) => l.itcEligibility ?? "" },
      { key: "lineAmount", label: "Item Amount", value: (l) => l.amount },
    ],
    [items]
  );

  const addBtn = accent === "rose" ? "bg-rose-600 hover:bg-rose-700" : "bg-brand-accent hover:opacity-90";

  return (
    <div className="animate-fade-in space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-gray-800">{title}</h2>
        <div className="flex gap-2">
          <button
            onClick={() => setExporting(true)}
            disabled={filtered.length === 0}
            className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 transition-all duration-150 hover:bg-gray-50 active:scale-95 disabled:opacity-50"
          >
            <Download size={14} /> Export
          </button>
          <button
            onClick={() =>
              downloadPdf(
                title,
                ["Date", "Invoice no", "Party", "Payment Type", "Total", "Paid", "Balance", "Status"],
                filtered.map((i) => [i.invoiceDate ?? "", fullInvoiceNo(i), i.partyName ?? "", i.paymentType, inr(i.total), inr(i.paidAmount), inr(i.balance), i.status]),
                { rightAlignFrom: 4 }
              )
            }
            disabled={filtered.length === 0}
            className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 transition-all duration-150 hover:bg-gray-50 active:scale-95 disabled:opacity-50"
          >
            <FileText size={14} className="text-rose-600" /> PDF
          </button>
          {docType === "PURCHASE" && (
            <button
              onClick={() => setUploading(true)}
              className="flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm font-medium text-rose-600 transition-all duration-150 hover:bg-rose-50 active:scale-95"
            >
              <Upload size={14} /> Upload Bill
            </button>
          )}
          <button
            onClick={() => setImporting(true)}
            className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 transition-all duration-150 hover:bg-gray-50 active:scale-95"
          >
            <Upload size={14} /> Import
          </button>
          <button
            onClick={() => setCreating(true)}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold text-white transition-all duration-150 active:scale-95 ${addBtn}`}
          >
            <Plus size={15} /> Add {noun}
          </button>
        </div>
      </div>

      {/* Vyapar's filter bar sits directly under the title on every transaction list. */}
      <DateRangeFilter value={range} onChange={setRange} />

      {/* Purchase Bills uses Vyapar's older summary: three tiles read as a formula. */}
      {docType === "PURCHASE" ? (
        <div className="flex flex-wrap items-center gap-3">
          <Tile label="Paid" value={inr(totals.received)} tone="emerald" />
          <span className="text-xl font-semibold text-gray-400">+</span>
          <Tile label="Unpaid" value={inr(totals.balance)} tone="sky" />
          <span className="text-xl font-semibold text-gray-400">=</span>
          <Tile label="Total" value={inr(totals.total)} tone="amber" />
        </div>
      ) : (
      /* Totals card — Vyapar shows "Total Quotations" for estimates/proformas, "Total Sales Amount" otherwise */
      <div className="inline-flex flex-wrap gap-6 rounded-xl border border-gray-200 bg-white px-5 py-4">
        {NON_PAYMENT ? (
          <>
            <div>
              <div className="text-xs text-gray-500">
                {isOrder ? "Total Order Amount" : docType === "DELIVERY_CHALLAN" ? "Total Challan Amount" : "Total Quotations"}
              </div>
              <div className="mt-1 text-2xl font-semibold text-gray-800">{inr(totals.total)}</div>
            </div>
            <div className="border-l border-gray-100 pl-6 text-sm">
              <div className="text-gray-500">
                {isOrder ? "Completed" : "Converted"}: <span className="font-medium text-emerald-600">{inr(0)}</span>
              </div>
              <div className="mt-1 text-gray-500">
                Open: <span className="font-medium text-amber-600">{inr(totals.total)}</span>
              </div>
            </div>
          </>
        ) : (
          <>
            <div>
              {/* Purchase has its own tile strip above, so this branch is always sale-side. */}
              <div className="text-xs text-gray-500">Total Sales Amount</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-semibold text-gray-800">{inr(totals.total)}</span>
                {/* Vyapar shows how the period compares with the one before it. */}
                {totals.deltaPercent !== null && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      totals.deltaPercent >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                    }`}
                    title="Compared with the previous period of the same length"
                  >
                    {totals.deltaPercent >= 0 ? "▲" : "▼"} {Math.abs(totals.deltaPercent).toFixed(2)}%
                  </span>
                )}
              </div>
            </div>
            <div className="border-l border-gray-100 pl-6 text-sm">
              <div className="text-gray-500">
                Received: <span className="font-medium text-emerald-600">{inr(totals.received)}</span>
              </div>
              <div className="mt-1 text-gray-500">
                Balance: <span className="font-medium text-rose-600">{inr(totals.balance)}</span>
              </div>
            </div>
          </>
        )}
      </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 transition-colors duration-150 focus-within:border-cyan-500">
          <Search size={15} className="text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice no or party…"
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>
        {bookFilter}
        {!NON_PAYMENT &&
          (["All", "Unpaid", "Partial", "Paid"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-all duration-150 ${
                statusFilter === s ? "bg-navy text-white shadow-sm" : "bg-white text-gray-600 ring-1 ring-gray-200 hover:bg-gray-50"
              }`}
            >
              {s}
            </button>
          ))}
        {isPoList &&
          (["All", "Mine", "Pending", "Approved", "Rejected", "Not sent"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setApprovalFilter(s)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition-all duration-150 ${
                approvalFilter === s ? "bg-navy text-white shadow-sm" : "bg-white text-gray-600 ring-1 ring-gray-200 hover:bg-gray-50"
              }`}
            >
              {s === "All" ? "All approvals" : s === "Mine" ? "Waiting on me" : s === "Not sent" ? "Draft" : s}
            </button>
          ))}
      </div>

      {error && <div className="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-600">{error}</div>}

      {loading ? (
        <div className="flex min-h-[240px] items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white text-sm text-gray-400">
          <Spinner size={16} className="text-brand-accent" /> Loading…
        </div>
      ) : invoices.length === 0 ? (
        <VyaparEmpty
          icon={FileText}
          title={`No ${title.toLowerCase()} yet`}
          hint="Create your first document to start billing."
          action={
            <button onClick={() => setCreating(true)} className={`rounded-lg px-4 py-2 text-sm font-medium text-white ${addBtn}`}>
              + Add {noun}
            </button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full min-w-[900px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50 text-left text-gray-500">
                <FilterTh label="Date" sortKey="date" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="date" type="date" filter={filters.date} onApply={setFilter} />
                <FilterTh label={numberColLabel} sortKey="number" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="number" type="text" filter={filters.number} onApply={setFilter} />
                <FilterTh label="Party Name" sortKey="party" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="party" type="text" filter={filters.party} onApply={setFilter} />
                {isPoList && <FilterTh label="Project" sortKey="project" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="project" type="select" options={filterOptions.project} filter={filters.project} onApply={setFilter} />}
                {/* Vyapar carries a Transaction column naming the document type on every list. */}
                {!isPoList && <th className="px-4 py-2 text-left font-medium">Transaction</th>}
                {!NON_PAYMENT && <FilterTh label="Payment Type" sortKey="paymentType" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="paymentType" type="select" options={filterOptions.paymentType} filter={filters.paymentType} onApply={setFilter} />}
                {docType === "PURCHASE" && <FilterTh label="Payment For" sortKey="paymentCategory" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="paymentCategory" type="select" options={filterOptions.paymentCategory} filter={filters.paymentCategory} onApply={setFilter} />}
                {isPoList && <th className="px-4 py-2 text-left font-medium">PO Status</th>}
                {isPoList && <th className="px-4 py-2 text-left font-medium">Approval</th>}
                <FilterTh label="Amount" sortKey="amount" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" filterKey="amount" type="number" filter={filters.amount} onApply={setFilter} />
                {!NON_PAYMENT && <FilterTh label="Balance" sortKey="balance" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" filterKey="balance" type="number" filter={filters.balance} onApply={setFilter} />}
                {!NON_PAYMENT && <FilterTh label="Status" sortKey="status" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="status" type="select" options={filterOptions.status} filter={filters.status} onApply={setFilter} />}
                <th className="w-32 px-4 py-2 text-left font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {/* KAN-127: a filter that matches nothing keeps the header (and its filters) on screen,
                  so the filter can be changed or cleared instead of the whole table vanishing. */}
              {sorted.length === 0 && (
                <tr>
                  <td colSpan={20} className="px-4 py-12 text-center">
                    <div className="text-sm font-medium text-gray-600">Nothing matches</div>
                    <div className="mt-1 text-xs text-gray-400">No entries for this search or filter.</div>
                    <button
                      onClick={() => {
                        clearAll();
                        setSearch("");
                      }}
                      className="mt-3 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-600 hover:border-brand-accent hover:text-brand-accent"
                    >
                      Clear filters
                    </button>
                  </td>
                </tr>
              )}
              {sorted.map((i) => (
                <tr
                  key={i.id}
                  onClick={() => openRow(i)}
                  className="cursor-pointer border-b border-gray-50 transition-colors duration-150 last:border-b-0 even:bg-gray-50/40 hover:bg-cyan-50/40"
                >
                  <td className="px-4 py-2.5 whitespace-nowrap text-gray-600">{bookDate(i.invoiceDate)}</td>
                  <td className={`px-4 py-2.5 font-medium text-gray-800 ${i.cancelled ? "line-through decoration-rose-400" : ""}`}>
                    <span className="flex items-center gap-2">
                      {fullInvoiceNo(i)}
                      <BookTag of={i} />
                      {!isPoList && <ApprovalBadge state={approvals[i.id]} />}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-gray-700">{i.partyName ?? "—"}</td>
                  {isPoList && <td className="px-4 py-2.5 text-gray-600">{projectNames.get(String(i.projectId)) ?? "—"}</td>}
                  {!isPoList && <td className="px-4 py-2.5 text-gray-600">{noun}</td>}
                  {!NON_PAYMENT && <td className="px-4 py-2.5 text-gray-600">{i.paymentType}</td>}
                  {docType === "PURCHASE" && (
                    <td className="px-4 py-2.5">
                      {isGovernmentCategory(i.paymentCategory) ? (
                        <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-700">{i.paymentCategory}</span>
                      ) : (
                        <span className="text-gray-500">{i.paymentCategory || PAYMENT_CATEGORIES[0]}</span>
                      )}
                    </td>
                  )}
                  {isPoList && (
                    <td className="px-4 py-2.5">
                      <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                        poStatus(i) === "Open" ? "bg-sky-50 text-sky-700" : poStatus(i) === "Closed" ? "bg-gray-100 text-gray-600" : "bg-rose-50 text-rose-600"
                      }`}>
                        {poStatus(i)}
                      </span>
                    </td>
                  )}
                  {isPoList && (
                    <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                      {approvalBucket(i) === "Not sent" && !i.cancelled && !isNormalHere(i) ? (
                        <span className="flex items-center gap-1.5 whitespace-nowrap">
                          <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">Draft</span>
                          <button
                            onClick={() => void sendForApproval(i)}
                            disabled={sending === i.id}
                            className="text-[11px] font-medium text-brand-accent hover:underline disabled:opacity-50"
                          >
                            {sending === i.id ? "Publishing…" : "Publish"}
                          </button>
                        </span>
                      ) : (
                        <span className="flex flex-wrap items-center gap-1.5">
                          <ApprovalBadge state={approvals[i.id]} />
                          {approvals[i.id]?.canActNow && approvals[i.id]?.status === "PENDING" && !i.cancelled && !isNormalHere(i) && (
                            <>
                              <button
                                onClick={() => void decidePo(i, true)}
                                disabled={sending === i.id}
                                title="Approve this order"
                                className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => void decidePo(i, false)}
                                disabled={sending === i.id}
                                title="Reject — the order is cancelled until it's fixed and sent again"
                                className="rounded border border-rose-200 px-1.5 py-0.5 text-[10px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </span>
                      )}
                    </td>
                  )}
                  <td className="px-4 py-2.5 text-right font-medium text-gray-800">{inr(i.total)}</td>
                  {!NON_PAYMENT && (
                    <td className={`px-4 py-2.5 text-right ${i.balance > 0 ? "font-medium text-rose-600" : "text-gray-400"}`}>
                      {inr(i.balance)}
                    </td>
                  )}
                  {!NON_PAYMENT && (
                    <td className="px-4 py-2.5">
                      <StatusText status={i.status} />
                    </td>
                  )}
                  <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                    <TxnRowActions
                      docType={docType}
                      cancelled={i.cancelled}
                      hasBalance={!NON_PAYMENT && i.balance > 0}
                      label={fullInvoiceNo(i)}
                      locks={poLocks(i)}
                      viewOnly={isNormalHere(i) || (sideBillHref(i) ? "PAY" : false)}
                      handlers={{
                        onEdit: () => setEditing(i),
                        onDelete: () => remove(i),
                        onPreview: () => setViewing(i),
                        onPrint: () => printOne(i),
                        onDownload: () => downloadInvoicePdf(i, partyOf(i), items),
                        onShare: () => downloadInvoicePdf(i, partyOf(i), items),
                        onOpenPdf: () => previewInvoicePdf(i, partyOf(i), items),
                        onShareWhatsApp: () => setSharing({ inv: i, channel: "whatsapp" }),
                        onShareEmail: () => setSharing({ inv: i, channel: "email" }),
                        onHistory: () => setHistory(i),
                        onDuplicate: () => duplicate(i),
                        onCancel: () => cancel(i),
                        onReopen: () => reopen(i),
                        onConvertToReturn: () => convertToReturn(i),
                        onReceivePayment: () => setPaying(i),
                        onPreviewAsChallan: () => downloadInvoicePdf(i, partyOf(i), items),
                      }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {sharing && (
        <ShareDocDialog
          invoice={sharing.inv}
          party={partyOf(sharing.inv)}
          items={items}
          channel={sharing.channel}
          noun={noun}
          onClose={() => setSharing(null)}
        />
      )}

      {viewing && (
        <InvoiceDetail
          invoice={viewing}
          noun={noun}
          nonPayment={NON_PAYMENT}
          projectName={projects.find((p) => p.id === String(viewing.projectId))?.name ?? "—"}
          locks={poLocks(viewing)}
          approval={
            approvalType && !isNormalHere(viewing) && approvals[viewing.id] && approvals[viewing.id].status !== "CANCELLED" ? (
              <ApprovalPanel
                entityType={approvalType}
                entityId={viewing.id}
                state={approvals[viewing.id]}
                onChanged={() => {
                  void reloadApprovals();
                  load();
                }}
                allowRecall={docType === "PURCHASE_ORDER"}
                rejectHint="Rejecting cancels this document — it keeps its number, stops counting in balances and stock, and can be reopened once fixed."
              />
            ) : undefined
          }
          onClose={() => setViewing(null)}
          onEdit={isViewOnly(viewing) ? undefined : () => { setEditing(viewing); setViewing(null); }}
          onDownload={() => downloadInvoicePdf(viewing, partyOf(viewing), items)}
          onDelete={isViewOnly(viewing) ? undefined : async () => {
            const target = viewing;
            setViewing(null);
            await remove(target);
          }}
        />
      )}

      {(creating || editing) && (
        <InvoiceBuilder
          docType={docType}
          existing={editing ?? undefined}
          parties={parties}
          items={items}
          projectId={projectOverride}
          initialAttachment={uploadedBill ?? undefined}
          autoScan={scanUploaded && !!uploadedBill}
          prefill={prefill ?? undefined}
          approvalType={approvalType}
          approval={editing ? approvals[editing.id] : undefined}
          lock={editing ? poLocks(editing) : undefined}
          onShareDoc={(inv) => setSharing({ inv, channel: "whatsapp" })}
          onApprovalChanged={() => {
            void reloadApprovals();
            load();
          }}
          // An inline-created master joins the local lists immediately, so the picker shows it
          // without waiting for a round trip.
          onItemCreated={(item) => setItems((prev) => [item, ...prev])}
          onPartyCreated={(party) => setParties((prev) => [party, ...prev])}
          onClose={() => { setCreating(false); setEditing(null); setUploadedBill(null); setPrefill(null); }}
          onSaved={(again) => {
            // The uploaded bill and the carried-over award both belong to the document just
            // saved; a Save & New starts clean.
            setUploadedBill(null);
            setPrefill(null);
            // Save & New keeps the builder open for the next document.
            if (!again) {
              setCreating(false);
              setEditing(null);
            }
            load();
          }}
        />
      )}

      {uploading && (
        <UploadBillDialog
          onClose={() => setUploading(false)}
          // The uploaded file rides into the new bill as its attachment, rather than being
          // previewed and then dropped on the way to a blank form.
          onContinue={(attachment, scan) => {
            setUploadedBill(attachment);
            setScanUploaded(scan);
            setUploading(false);
            setCreating(true);
          }}
        />
      )}

      {importing && (
        <ImportDialog
          config={documentImportConfig(docType)}
          onClose={() => setImporting(false)}
          onImported={() => { setImporting(false); load(); }}
        />
      )}

      {history && <InvoiceHistoryDialog invoice={history} onClose={() => setHistory(null)} />}

      {exporting && (
        <ExportDialog
          title={`${noun} list`}
          filename={docType.toLowerCase()}
          rows={filtered}
          columns={exportColumns}
          detail={{
            label: "Include item details",
            hint: "One row per line item, with the document's own columns repeated against each — what was sold, at what rate and at what tax.",
            lines: (i: Invoice): InvoiceLine[] => i.lines,
            columns: exportLineColumns,
          }}
          onClose={() => setExporting(false)}
        />
      )}

      {paying && (
        <PaymentDrawer
          invoice={paying}
          direction={docType === "PURCHASE" ? "OUT" : "IN"}
          onClose={() => setPaying(null)}
          onSaved={() => { setPaying(null); load(); }}
        />
      )}
    </div>
  );
}

/** One tile of Purchase Bills' `Paid + Unpaid = Total` strip. */
function Tile({ label, value, tone }: { label: string; value: string; tone: "emerald" | "sky" | "amber" }) {
  const cls =
    tone === "emerald"
      ? "bg-emerald-50 text-emerald-900"
      : tone === "sky"
        ? "bg-sky-50 text-sky-900"
        : "bg-amber-50 text-amber-900";
  return (
    <div className={`min-w-[150px] rounded-xl px-5 py-3.5 ${cls}`}>
      <div className="text-xs opacity-70">{label}</div>
      <div className="mt-0.5 text-xl font-semibold">{value}</div>
    </div>
  );
}

/** Vyapar renders status as coloured text, not a pill. */
function StatusText({ status }: { status: Invoice["status"] }) {
  const cls =
    status === "Paid" ? "text-emerald-600"
      : status === "Partial" ? "text-amber-600"
        : status === "Cancelled" ? "text-gray-400 line-through"
          : "text-rose-600";
  return <span className={`text-sm font-medium ${cls}`}>{status}</span>;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-gray-500">{label}</span>
      <span className="font-medium text-gray-800">{value}</span>
    </div>
  );
}

/** Record a payment against an outstanding invoice. */
function PaymentDrawer({
  invoice,
  direction,
  onClose,
  onSaved,
}: {
  invoice: Invoice;
  direction: "IN" | "OUT";
  onClose: () => void;
  onSaved: () => void;
}) {
  const [amount, setAmount] = useState(invoice.balance);
  const [mode, setMode] = useState("Cash");
  const [description, setDescription] = useState("");
  const [paymentDate, setPaymentDate] = useState(todayIST());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setSaving(true);
    setError("");
    try {
      await vyapar.createPayment({
        direction,
        partyId: invoice.partyId,
        invoiceId: invoice.id,
        amount: Number(amount) || 0,
        mode,
        reference: null,
        notes: description.trim() || null,
        paymentDate,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't record this payment.");
      setSaving(false);
    }
  }

  return (
    <Drawer title={`Record Payment · ${fullInvoiceNo(invoice)}`} onClose={onClose} onSave={save} saveLabel={saving ? "Saving…" : "Save"}>
      <div className="space-y-4">
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}
        <div className="rounded-xl border border-gray-200 bg-gray-50/60 p-4 text-sm">
          <Row label="Invoice total" value={inr(invoice.total)} />
          <Row label="Already paid" value={inr(invoice.paidAmount)} />
          <div className="mt-2 flex items-center justify-between border-t border-gray-200 pt-2">
            <span className="font-semibold text-gray-700">Outstanding</span>
            <span className="text-lg font-semibold text-rose-600">{inr(invoice.balance)}</span>
          </div>
        </div>
        <DrawerField label="Amount" required>
          <input type="number" value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="input" />
        </DrawerField>
        <DrawerField label="Payment Date">
          <DatePicker value={paymentDate} onChange={setPaymentDate} placeholder="Payment date" />
        </DrawerField>
        <DrawerField label="Mode">
          <Select value={mode} onChange={setMode} options={PAYMENT_TYPES.map((t) => ({ value: t, label: t }))} />
        </DrawerField>
        <DrawerField label="Description">
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} className="input resize-none" placeholder="Cheque / UTR no., what it's for…" />
        </DrawerField>
      </div>
    </Drawer>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** ISO (2026-12-05) → "05 Dec 2026", as the Expenses panel shows it; anything else as-is. */
function detailDate(iso: string | null | undefined): string {
  const v = (iso ?? "").trim();
  if (!v) return "—";
  if (!/^\d{4}-\d{2}-\d{2}/.test(v)) return v;
  const [y, m, d] = v.slice(0, 10).split("-");
  return `${d} ${MONTHS[Number(m) - 1] ?? m} ${y}`;
}

/** Money comes in on these documents (sales side, and a debit note's refund from a supplier). */
const MONEY_IN: ReadonlySet<DocType> = new Set<DocType>([
  "SALE", "SALE_ORDER", "ESTIMATE", "PROFORMA", "DELIVERY_CHALLAN", "PURCHASE_RETURN",
] as DocType[]);

/**
 * ⋮ → Preview on a sale, purchase or any other document: the same read-only panel Expenses opens —
 * amount, who it's between, approval ladder, details and lines — with Edit / Download / Delete in
 * its header.
 */
function InvoiceDetail({
  invoice: v,
  noun,
  nonPayment,
  projectName,
  locks,
  approval,
  onClose,
  onEdit,
  onDownload,
  onDelete,
}: {
  invoice: Invoice;
  noun: string;
  nonPayment: boolean;
  projectName: string;
  locks?: TxnRowLocks;
  approval?: React.ReactNode;
  onClose: () => void;
  onEdit?: () => void;
  onDownload: () => void;
  onDelete?: () => void;
}) {
  const isIn = MONEY_IN.has(v.docType);
  const partyName = v.partyName || v.billingName || "Walk-in";
  const payment = v.isCash ? v.paymentType || "Cash" : "Credit";
  const party = { caption: isIn ? "Billed to" : "Supplier", name: partyName, kind: "party" as const };
  // A credit document has no account yet: say so instead of "Received in: Credit".
  const account = v.isCash || nonPayment
    ? { caption: isIn ? "Received in" : "Paid from", name: payment, kind: "account" as const }
    : { caption: "Payment", name: "On credit", kind: "account" as const };
  // Same date style as the Expenses panel: "05 Dec 2026".
  const bookDate = detailDate;
  const status = v.cancelled
    ? { label: "Cancelled", tone: "muted" as const }
    : nonPayment
      ? null
      : v.status === "Paid"
        ? { label: "Paid", tone: "good" as const }
        : v.status === "Partial"
          ? { label: `Partly paid · ${inr(v.balance)} due`, tone: "warn" as const }
          : { label: `Unpaid · ${inr(v.balance)} due`, tone: "bad" as const };
  const rows = [
    { label: "Date", value: bookDate(v.invoiceDate) },
    ...(v.dueDate ? [{ label: "Due date", value: bookDate(v.dueDate) }] : []),
    { label: "Project", value: projectName },
    { label: "Recorded by", value: v.createdByName ?? "—" },
    ...(nonPayment ? [] : [{ label: "Payment type", value: payment }]),
    ...(v.paymentReference ? [{ label: "Reference no.", value: v.paymentReference }] : []),
    ...(v.stateOfSupply ? [{ label: "State of supply", value: v.stateOfSupply }] : []),
    { label: "Sub total", value: inr(v.subTotal) },
    ...(v.discount > 0 ? [{ label: "Discount", value: inr(v.discount) }] : []),
    ...(v.taxAmount > 0 ? [{ label: "Tax", value: inr(v.taxAmount) }] : []),
    ...(v.roundOff ? [{ label: "Round off", value: inr(v.roundOff) }] : []),
    ...(nonPayment
      ? []
      : [
          { label: isIn ? "Received" : "Paid", value: inr(v.paidAmount) },
          { label: "Balance", value: inr(v.balance) },
        ]),
    { label: "Notes", value: v.description || v.notes || "—" },
  ];
  return (
    <TransactionDetailDrawer
      title={noun}
      subtitle={v.createdByName ? `entry by ${v.createdByName}` : bookDate(v.invoiceDate)}
      tone={isIn ? "in" : "out"}
      number={fullInvoiceNo(v) || null}
      amountLabel={`${noun} amount`}
      amount={v.total}
      status={status}
      from={isIn ? party : account}
      to={isIn ? account : party}
      rows={rows}
      tag={<BookTag of={v} />}
      extra={sideBillHref(v) ? <Link href={sideBillHref(v)!} className="text-sm font-medium text-brand-accent hover:underline">This bill is changed on its {v.sourceRef!.startsWith("PRIVATE:WO") ? "work order" : "machine"} →</Link> : undefined}
      linked={v.lines.map((l, i) => ({
        key: `${i}`,
        label: l.itemName || "Item",
        sub: [l.description, `${l.quantity}${l.unit ? ` ${l.unit}` : ""} × ${inr(l.rate)}`].filter(Boolean).join(" · "),
        amount: l.amount,
      }))}
      linkedTitle="Items"
      attachment={
        v.documentDataUrl
          ? { name: v.documentName || "Bill", href: v.documentDataUrl }
          : v.imageDataUrl
            ? { name: "Bill image", href: v.imageDataUrl }
            : null
      }
      approval={approval}
      onClose={onClose}
      onEdit={onEdit}
      editLabel={locks?.edit ? "View" : "Edit"}
      onDownload={locks?.output ? undefined : onDownload}
      onDelete={onDelete}
    />
  );
}
