"use client";

import { BookTag, isNormalHere, useBookFilter } from "@/components/vyapar/BookTag";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { VyaparEmpty } from "@/components/vyapar/VyaparShell";
import { Drawer, DrawerField } from "@/components/Drawer";
import { Select } from "@/components/Select";
import { Spinner } from "@/components/Spinner";
import { DatePicker } from "@/components/DatePicker";
import { ModuleAttachments, PendingAttachmentList, usePendingAttachments } from "@/components/files/ModuleAttachments";
import { ScanButton } from "@/components/ScanButton";
import { filledNote, isoDate, matchBankAccount, matchByNameOrGstin, type ScannedPayment } from "@/lib/docScan";
import { FilterTh, useColumnFilters } from "@/components/vyapar/ColumnFilter";
import { DateRangeFilter, defaultRange, inRange, type DateRange } from "@/components/vyapar/DateRangeFilter";
import { LinkPaymentDialog } from "@/components/vyapar/LinkPaymentDialog";
import { TxnRowActions } from "@/components/vyapar/TxnRowActions";
import { ShareDocDialog, type ShareChannel } from "@/components/vyapar/ShareDocDialog";
import { TransactionDetailDrawer } from "@/components/vyapar/TransactionDetailDrawer";
import { docTypeHref } from "@/lib/vyaparLinks";
import { ApprovalBadge, ApprovalPanel } from "@/components/approval/ApprovalBadge";
import { PAYMENT_APPROVAL_TYPE, useApprovalStates } from "@/lib/approvals";
import type { ApprovalState } from "@/lib/api";
import { useTableSort } from "@/lib/useTableSort";
import { inr } from "@/lib/format";
import { usePaymentTypeOptions, useBankAccountResolver, useBankAccounts } from "@/lib/bankScope";
import { useVyaparProjectId } from "@/lib/projectScope";
import { useProjects } from "@/lib/useProjects";
import { ExportDialog, type ExportColumn } from "@/components/vyapar/ExportDialog";
import { downloadPdf, printRows } from "@/lib/vyaparExport";
import { previewFile } from "@/lib/filePreview";
import { ImportDialog } from "@/components/vyapar/ImportDialog";
import { paymentInImportConfig, paymentOutImportConfig } from "@/lib/vyaparImportConfigs";
import * as vyapar from "@/lib/vyaparApi";
import { useFormDraft } from "@/lib/formDraft";
import { DraftBanner } from "@/components/vyapar/DraftBanner";
import type { Party, Payment, PaymentLink } from "@/lib/vyaparApi";
import { Download, FileText, Link2, Plus, Search, Upload, Wallet } from "lucide-react";
import { isBackgroundRefresh, useAutoRefresh } from "@/lib/autoRefresh";
import { todayIST } from "@/lib/datetime";

/**
 * Payment-In / Payment-Out workspace. Unlike an invoice, a payment moves money directly: a
 * party-level Payment-In reduces that party's receivable (and feeds the dashboard). We deliberately
 * create it WITHOUT an invoice link — the backend would otherwise count the amount twice (once on
 * the payment, once on the settled invoice) in the party balance.
 */
export function PaymentWorkspace({
  direction,
  title,
  projectId: projectOverride,
}: {
  direction: "IN" | "OUT";
  title: string;
  /** Pin to one project — set by the Project workspace, which embeds this surface. */
  projectId?: number;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const projectId = useVyaparProjectId(projectOverride);
  const isIn = direction === "IN";
  const [payments, setPayments] = useState<Payment[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  // Re-linking a payment that's already saved — Vyapar reopens the same dialog from the row menu.
  const [relinking, setRelinking] = useState<Payment | null>(null);
  // KAN-116: edit the payment itself (date, amount, type…) — separate from re-linking bills.
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  // The receipt view. Clicking a row opens this; editing (the links) is one step further in.
  const [viewing, setViewing] = useState<Payment | null>(null);
  const [sharing, setSharing] = useState<{ pay: Payment; channel: ShareChannel } | null>(null);
  const paymentIds = useMemo(() => payments.map((p) => p.id), [payments]);
  const { states: approvals, reload: reloadApprovals } = useApprovalStates(PAYMENT_APPROVAL_TYPE, paymentIds);
  const [range, setRange] = useState<DateRange>(() => defaultRange("This Year"));
  const [exporting, setExporting] = useState(false);
  const { projects } = useProjects();

  const load = useCallback(async () => {
    if (!isBackgroundRefresh()) setLoading(true);
    setError("");
    try {
      const [pays, pty] = await Promise.all([
        vyapar.getPayments(direction, projectId),
        vyapar.getParties(undefined, projectId),
      ]);
      setPayments(pays);
      setParties(pty);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load payments.");
    } finally {
      setLoading(false);
    }
  }, [direction, projectId]);
  useAutoRefresh(load);

  useEffect(() => {
    load();
  }, [load]);

  // ?new= opens the create form. The flag is stripped from the URL as soon as it's consumed:
  // leaving it there means the next Alt+<key> press (or another click on "Add Sale") pushes an
  // identical URL, `params` never changes, this effect never re-runs, and the shortcut looks dead.
  // `?account=<name>` additionally preselects the Payment Type — how the Bank screen's
  // "Bank to Party" / "Party to Bank" shortcuts hand the account over to this form.
  const [presetAccount, setPresetAccount] = useState<string | null>(null);
  useEffect(() => {
    if (!params?.get("new")) return;
    setPresetAccount(params.get("account"));
    setCreating(true);
    const rest = new URLSearchParams(params.toString());
    rest.delete("new");
    rest.delete("account");
    const qs = rest.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [params, router, pathname]);

  // ?open=<id> — payments have no editor, so we highlight and scroll to the row instead. This is
  // how a party ledger's Payment-In/Out row links back here.
  const openId = params?.get("open");
  const highlightRef = useRef<HTMLTableRowElement>(null);

  const { shown: ofBook, control: bookFilter } = useBookFilter(payments);
  const searched = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ofBook.filter((p) => {
      if (!inRange(p.paymentDate, range)) return false;
      if (!q) return true;
      return [p.partyName, p.notes, p.reference, p.paymentDate, p.mode].some((f) => f?.toLowerCase().includes(q));
    });
  }, [ofBook, search, range]);

  // Vyapar-style per-column funnels, stacked on the search and date range — the same filters the
  // sale and purchase lists have. Totals, count, PDF and export all follow what is filtered.
  const filterColumns = useMemo(
    () => ({
      // Match what the table shows (18 Nov 2026) as well as the stored ISO date (2026-11-18).
      date: { get: (p: Payment) => p.paymentDate, type: "date" as const },
      party: { get: (p: Payment) => p.partyName ?? "", type: "text" as const },
      // A payment type is a bank / cash account name, so the choices come from the rows themselves.
      mode: { get: (p: Payment) => p.mode, type: "select" as const },
      reference: { get: (p: Payment) => descOf(p), type: "text" as const },
      amount: { get: (p: Payment) => p.amount, type: "number" as const },
      unused: { get: (p: Payment) => p.unusedAmount, type: "number" as const },
    }),
    []
  );
  const { filtered: rows, filters, setFilter, clearAll, options: filterOptions } = useColumnFilters(searched, filterColumns);

  const { sorted, sortKey, sortDir, toggle } = useTableSort(
    rows,
    {
      date: (p) => p.paymentDate,
      party: (p) => p.partyName,
      mode: (p) => p.mode,
      reference: (p) => descOf(p),
      amount: (p) => p.amount,
      unused: (p) => p.unusedAmount,
    },
    { key: "date", dir: "desc" },
  );

  // Once the highlighted payment is on screen, bring it into view.
  useEffect(() => {
    if (openId) highlightRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [openId, sorted]);

  const total = useMemo(() => rows.reduce((s, p) => s + p.amount, 0), [rows]);

  async function remove(p: Payment) {
    if (!confirm(`Delete this payment of ${inr(p.amount)}? The party balance will be restored.`)) return;
    try {
      await vyapar.deletePayment(p.id);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete this payment.");
    }
  }

  /** Download one receipt as a PDF, the same way the list's PDF renders a row. */
  function printOne(p: Payment) {
    downloadPdf(
      `${title} · ${p.partyName ?? "—"}`,
      ["Date", "Party", "Payment Type", "Description", "Amount"],
      [[formatDate(p.paymentDate), p.partyName ?? "", p.mode, descOf(p), inr(p.amount)]],
      { rightAlignFrom: 4 }
    );
  }

  /** Print one receipt — the same content as its PDF, opened in the browser's print dialog. */
  /** The same receipt PDF the Download button saves, as a Blob for sharing. */
  async function receiptBlob(p: Payment): Promise<Blob> {
    const doc = await downloadPdf(
      `${title} · ${p.partyName ?? "—"}`,
      ["Date", "Party", "Payment Type", "Description", "Amount"],
      [[formatDate(p.paymentDate), p.partyName ?? "", p.mode, descOf(p), inr(p.amount)]],
      { rightAlignFrom: 4, preview: true }
    );
    return (doc as unknown as { output: (t: "blob") => Blob }).output("blob");
  }

  /** ⋮ → Open PDF: shows the receipt here, as invoices do; Download is its own button. */
  async function openReceipt(p: Payment) {
    try {
      const blob = await receiptBlob(p);
      previewFile({ name: `${title}-${p.partyName ?? p.id}.pdf`, url: URL.createObjectURL(blob), contentType: "application/pdf" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't open this receipt.");
    }
  }

  function printReceipt(p: Payment) {
    void printRows(
      `${title} · ${p.partyName ?? "—"}`,
      ["Date", "Party", "Payment Type", "Description", "Amount"],
      [[formatDate(p.paymentDate), p.partyName ?? "", p.mode, descOf(p), inr(p.amount)]],
      undefined,
      { rightAlignFrom: 4 }
    );
  }

  /**
   * The receipt's full field set for the export picker. The settled-documents detail matters most
   * here: a receipt that cleared four bills exported as one anonymous amount, with no way to see
   * which invoices it had been applied to.
   */
  const exportColumns: ExportColumn<Payment>[] = useMemo(() => {
    const partyOf = (p: Payment) => parties.find((x) => x.id === p.partyId);
    return [
      { key: "date", label: "Date", value: (p) => p.paymentDate ?? "" },
      { key: "party", label: "Party", value: (p) => p.partyName ?? "" },
      { key: "partyPhone", label: "Party Phone", value: (p) => partyOf(p)?.phone ?? "" },
      { key: "partyGstin", label: "Party GSTIN", value: (p) => partyOf(p)?.gstin ?? "" },
      { key: "amount", label: "Amount", value: (p) => p.amount },
      { key: "mode", label: "Payment Type", value: (p) => p.mode },
      { key: "linked", label: "Settled Amount", value: (p) => p.linkedAmount },
      { key: "unused", label: "Unused / Advance", value: (p) => p.unusedAmount },
      { key: "project", label: "Project", value: (p) => projects.find((x) => x.id === String(p.projectId))?.name ?? "" },
      { key: "notes", label: "Description", value: (p) => descOf(p) },
    ];
  }, [parties, projects]);

  const exportLinkColumns: ExportColumn<PaymentLink>[] = useMemo(
    () => [
      { key: "invoiceNo", label: "Settled Document", value: (l) => l.invoiceNo ?? "" },
      { key: "docType", label: "Document Type", value: (l) => l.docType ?? "" },
      { key: "linkAmount", label: "Applied Amount", value: (l) => l.amount },
    ],
    []
  );

  return (
    <div className="animate-fade-in space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-gray-800">{title}</h2>
        <div className="flex gap-2">
          <button
            onClick={() => setExporting(true)}
            disabled={rows.length === 0}
            className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 transition-all duration-150 hover:bg-gray-50 active:scale-95 disabled:opacity-50"
          >
            <Download size={14} /> Export
          </button>
          <button
            onClick={() =>
              downloadPdf(
                title,
                ["Date", "Party", "Payment Type", "Description", "Amount"],
                rows.map((p) => [formatDate(p.paymentDate), p.partyName ?? "", p.mode, descOf(p), inr(p.amount)]),
                { rightAlignFrom: 4 }
              )
            }
            disabled={rows.length === 0}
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
            <Plus size={15} /> Add {title}
          </button>
        </div>
      </div>

      <DateRangeFilter value={range} onChange={setRange} />

      {/* Summary — mirrors Vyapar's "Total Amount / Received" card */}
      <div className="inline-flex flex-wrap gap-6 rounded-xl border border-gray-200 bg-white px-5 py-4">
        <div>
          <div className="text-xs text-gray-500">Total Amount</div>
          <div className="mt-1 text-2xl font-semibold text-gray-800">{inr(total)}</div>
        </div>
        <div className="border-l border-gray-100 pl-6 text-sm">
          <div className="text-gray-500">
            {isIn ? "Received" : "Paid"}: <span className="font-medium text-emerald-600">{inr(total)}</span>
          </div>
          <div className="mt-1 text-gray-500">
            Count: <span className="font-medium text-gray-700">{rows.length}</span>
          </div>
        </div>
      </div>

      {/* Filter */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 transition-colors duration-150 focus-within:border-cyan-500">
          <Search size={15} className="text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search party, reference or mode…"
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>
        {bookFilter}
      </div>

      {error && <div className="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-600">{error}</div>}

      {loading ? (
        <div className="flex min-h-[240px] items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white text-sm text-gray-400">
          <Spinner size={16} className="text-brand-accent" /> Loading…
        </div>
      ) : searched.length === 0 ? (
        <VyaparEmpty
          icon={Wallet}
          title={payments.length === 0 ? `No ${title.toLowerCase()} yet` : "Nothing matches"}
          hint={payments.length === 0 ? "Record a payment to update the party's balance." : "Try a different search."}
          action={
            payments.length === 0 ? (
              <button onClick={() => setCreating(true)} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700">
                + Add {title}
              </button>
            ) : null
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50 text-left text-gray-500">
                <FilterTh label="Date" sortKey="date" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="date" type="date" filter={filters.date} onApply={setFilter} />
                <FilterTh label="Party Name" sortKey="party" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="party" type="text" filter={filters.party} onApply={setFilter} />
                <FilterTh label="Payment Type" sortKey="mode" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="mode" type="select" options={filterOptions.mode} filter={filters.mode} onApply={setFilter} />
                <FilterTh label="Description" sortKey="reference" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="reference" type="text" filter={filters.reference} onApply={setFilter} />
                <FilterTh label="Amount" sortKey="amount" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" filterKey="amount" type="number" filter={filters.amount} onApply={setFilter} />
                {/* What's still sitting unapplied against any bill. */}
                <FilterTh label="Unused" sortKey="unused" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" filterKey="unused" type="number" filter={filters.unused} onApply={setFilter} />
                <th className="w-32 px-4 py-2 text-left font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {/* A filter that matches nothing keeps the header (and its filters) on screen, so it
                  can be changed or cleared instead of the whole table vanishing. */}
              {sorted.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center">
                    <div className="text-sm font-medium text-gray-600">Nothing matches</div>
                    <div className="mt-1 text-xs text-gray-400">No payments for this search or filter.</div>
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
              {sorted.map((p) => {
                const highlighted = openId != null && String(p.id) === openId;
                // The whole row opens the receipt, as it does on the document lists — only the
                // actions cell is carved out so its menu doesn't also navigate.
                return (
                <tr
                  key={p.id}
                  ref={highlighted ? highlightRef : undefined}
                  onClick={() => setViewing(p)}
                  className={`cursor-pointer border-b border-gray-50 transition-colors duration-150 last:border-b-0 even:bg-gray-50/40 hover:bg-cyan-50/40 ${
                    highlighted ? "bg-amber-50 ring-2 ring-inset ring-amber-300" : ""
                  }`}
                >

                  <td className="px-4 py-2.5 whitespace-nowrap text-gray-600">{formatDate(p.paymentDate)}</td>
                  <td className="px-4 py-2.5 font-medium text-gray-800">
                    <span className="flex items-center gap-2">
                      {p.partyName ?? "—"}
                      <BookTag of={p} />
                      <ApprovalBadge state={approvals[p.id]} />
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-gray-600">{p.mode}</td>
                  <td className="max-w-[260px] truncate px-4 py-2.5 text-gray-500">{descOf(p) || "—"}</td>
                  <td className={`px-4 py-2.5 text-right font-semibold ${isIn ? "text-emerald-600" : "text-rose-600"}`}>
                    {inr(p.amount)}
                  </td>
                  <td className={`px-4 py-2.5 text-right ${p.unusedAmount > 0 ? "font-medium text-amber-600" : "text-gray-400"}`}>
                    {p.unusedAmount > 0 ? inr(p.unusedAmount) : "—"}
                  </td>
                  <td className="px-4 py-2.5" onClick={(ev) => ev.stopPropagation()}>
                    <TxnRowActions
                      kind="PAYMENT"
                      viewOnly={isNormalHere(p)}
                      label={descOf(p) || `${title} ${p.id}`}
                      handlers={{
                        onEdit: () => setEditingPayment(p),
                        onLink: () => setRelinking(p),
                        onDelete: () => remove(p),
                        onDownload: () => printOne(p),
                        onPrint: () => printReceipt(p),
                        onShare: () => printOne(p),
                        onOpenPdf: () => void openReceipt(p),
                        onShareWhatsApp: () => setSharing({ pay: p, channel: "whatsapp" }),
                        onShareEmail: () => setSharing({ pay: p, channel: "email" }),
                      }}
                    />
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {viewing && (
        <PaymentDetail
          payment={viewing}
          approval={isNormalHere(viewing) ? undefined : approvals[viewing.id]}
          onApprovalChanged={() => void reloadApprovals()}
          projectName={projects.find((x) => x.id === String(viewing.projectId))?.name ?? null}
          onClose={() => setViewing(null)}
          onEdit={isNormalHere(viewing) ? undefined : () => { setEditingPayment(viewing); setViewing(null); }}
          onDownload={() => printOne(viewing)}
          onDelete={isNormalHere(viewing) ? undefined : async () => {
            setViewing(null);
            await remove(viewing);
          }}
        />
      )}

      {creating && (
        <PaymentForm
          direction={direction}
          title={title}
          parties={parties}
          initialMode={presetAccount}
          onClose={() => { setCreating(false); setPresetAccount(null); }}
          onSaved={() => { setCreating(false); load(); }}
        />
      )}

      {editingPayment && (
        <PaymentForm
          direction={direction}
          title={`Edit ${title}`}
          parties={parties}
          existing={editingPayment}
          onClose={() => setEditingPayment(null)}
          onSaved={() => { setEditingPayment(null); load(); }}
        />
      )}

      {importing && (
        <ImportDialog
          config={isIn ? paymentInImportConfig : paymentOutImportConfig}
          onClose={() => setImporting(false)}
          onImported={() => { setImporting(false); load(); }}
        />
      )}

      {exporting && (
        <ExportDialog
          title={title}
          filename={`payment-${direction.toLowerCase()}`}
          rows={rows}
          columns={exportColumns}
          detail={{
            label: "Include settled documents",
            hint: "One row per document this receipt was applied to, with the receipt's own columns repeated against each.",
            lines: (p: Payment): PaymentLink[] => p.links,
            columns: exportLinkColumns,
          }}
          onClose={() => setExporting(false)}
        />
      )}

      {sharing && (
        <ShareDocDialog
          doc={{
            id: sharing.pay.id,
            no: descOf(sharing.pay) || `${title} ${sharing.pay.id}`,
            date: formatDate(sharing.pay.paymentDate),
            total: sharing.pay.amount,
            projectId: sharing.pay.projectId ?? null,
            partyName: sharing.pay.partyName ?? null,
            sourceType: "SHARED_PDF",
          }}
          buildPdf={() => receiptBlob(sharing.pay)}
          party={parties.find((x) => x.id === sharing.pay.partyId)}
          channel={sharing.channel}
          noun={title}
          onClose={() => setSharing(null)}
        />
      )}

      {relinking && relinking.partyId != null && (
        <LinkPaymentDialog
          partyId={relinking.partyId}
          partyName={relinking.partyName ?? "—"}
          received={relinking.amount}
          paymentId={relinking.id}
          onClose={() => setRelinking(null)}
          onDone={async (links) => {
            try {
              await vyapar.relinkPayment(relinking.id, links);
              setRelinking(null);
              load();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Couldn't update the links.");
              setRelinking(null);
            }
          }}
        />
      )}
    </div>
  );
}

/** Record a standalone party payment (no invoice link — see the note on PaymentWorkspace). */
export function PaymentForm({
  direction,
  title,
  parties,
  initialMode,
  initialPartyId,
  initialProjectId,
  existing,
  onClose,
  onSaved,
}: {
  direction: "IN" | "OUT";
  title: string;
  parties: Party[];
  /** Opened from a party's own panel: the party (and the project it was opened on) come filled in. */
  initialPartyId?: number | null;
  initialProjectId?: number | null;
  /** Payment Type to open on — the bank account a "Bank to Party" shortcut came from. */
  initialMode?: string | null;
  /** Given = edit this saved payment (KAN-116). Party and bill links stay as they are. */
  existing?: Payment | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [partyId, setPartyId] = useState(
    existing?.partyId != null ? String(existing.partyId) : initialPartyId != null ? String(initialPartyId) : ""
  );
  const [amount, setAmount] = useState(existing?.amount ?? 0);
  const [mode, setMode] = useState(existing?.mode || initialMode || "Cash");
  // Vyapar-21: a free-text Description replaces Reference No. on payments (saved as `notes`).
  const [description, setDescription] = useState(existing ? (existing.notes ?? existing.reference ?? "") : "");
  const [paymentDate, setPaymentDate] = useState(existing?.paymentDate?.slice(0, 10) || todayIST());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const projectId = useVyaparProjectId();
  const { projects } = useProjects();
  const [selectedProjectId, setSelectedProjectId] = useState(
    existing
      ? existing.projectId != null ? String(existing.projectId) : ""
      : initialProjectId != null ? String(initialProjectId) : projectId != null ? String(projectId) : ""
  );
  const paymentTypeOptions = usePaymentTypeOptions();
  const bankAccountFor = useBankAccountResolver();
  const { accounts } = useBankAccounts();
  // Which bills this receipt settles. Empty = the whole amount sits as an advance ("Unused").
  const [links, setLinks] = useState<{ invoiceId: number; amount: number }[]>([]);
  const [linking, setLinking] = useState(false);

  // Vyapar-10: survives being closed midway, like the document forms.
  const draft = useFormDraft(
    `vyapar.PAYMENT_${direction}`,
    { partyId, amount, mode, description, paymentDate, selectedProjectId },
    !existing && (Boolean(partyId) || amount > 0 || Boolean(description))
  );
  // KAN-103: the receipt / screenshot behind the payment.
  const pendingFiles = usePendingAttachments("VYAPAR_PAYMENT", { type: `PAYMENT_${direction}`, label: title });
  function restoreDraft() {
    const d = draft.offered?.data;
    if (!d) return;
    setPartyId(d.partyId); setAmount(d.amount); setMode(d.mode); setDescription(d.description);
    setPaymentDate(d.paymentDate); setSelectedProjectId(d.selectedProjectId);
    draft.dismiss();
  }

  const selectedParty = parties.find((p) => String(p.id) === partyId) ?? null;
  const linkedTotal = links.reduce((s, l) => s + l.amount, 0);
  const unused = Math.max(0, amount - linkedTotal);

  async function save() {
    if (!partyId) {
      setError("Select a party.");
      return;
    }
    if (!amount || amount <= 0) {
      setError("Enter an amount greater than zero.");
      return;
    }
    if (!selectedProjectId) {
      setError("Select a project.");
      return;
    }
    setSaving(true);
    setError("");
    if (existing) {
      try {
        await vyapar.updatePayment(existing.id, {
          paymentDate,
          amount: Number(amount) || 0,
          mode,
          bankAccountId: bankAccountFor(mode),
          notes: description.trim() || null,
          projectId: selectedProjectId ? Number(selectedProjectId) : null,
        });
        onSaved();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't save this payment.");
        setSaving(false);
      }
      return;
    }
    try {
      const created = await vyapar.createPayment({
        direction,
        partyId: Number(partyId),
        // Links replace the old single invoiceId. Whatever isn't linked stays as an advance, and
        // the backend counts only that unlinked part against the party balance.
        invoiceId: null,
        links,
        amount: Number(amount) || 0,
        mode,
        // The account behind the chosen Payment Type. Without it the receipt is invisible to that
        // account's balance and statement, both of which key off bankAccountId. See bankScope.
        bankAccountId: bankAccountFor(mode),
        reference: null,
        notes: description.trim() || null,
        paymentDate,
        projectId: selectedProjectId ? Number(selectedProjectId) : null,
      });
      try {
        await pendingFiles.flush(created.id, selectedProjectId ? Number(selectedProjectId) : null);
      } catch {
        // The payment is saved; a failed upload can be retried from Edit.
      }
      draft.clear();
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't record this payment.");
      setSaving(false);
    }
  }

  const isIn = direction === "IN";

  /**
   * Fill from a UPI screenshot, transfer advice, cheque or cash voucher. Values only — the party,
   * amount and account are checked by the user before Save.
   */
  function applyPayment(r: ScannedPayment) {
    const filled: string[] = [];
    const extra: string[] = [];
    // Money in: the party is who paid us. Money out: who we paid.
    const partyName = isIn ? r.payerName : r.payeeName;
    if (!partyId && partyName) {
      const p = matchByNameOrGstin(parties, partyName);
      if (p) {
        setPartyId(String(p.id));
        filled.push("party");
      } else extra.push(`“${partyName}” isn't a saved party — pick or add it.`);
    }
    if (r.amount && r.amount > 0) {
      setAmount(r.amount);
      filled.push("amount");
    }
    const d = isoDate(r.date) ?? isoDate(r.chequeDate);
    if (d) {
      setPaymentDate(d);
      filled.push("date");
    }
    const ref = r.reference ?? (r.chequeNo ? `Cheque ${r.chequeNo}` : null);
    if (ref && !description.trim()) {
      setDescription(ref);
      filled.push("description");
    }
    if (r.mode && /^cash$/i.test(r.mode)) {
      setMode("Cash");
      filled.push("payment type");
    } else if (r.mode) {
      const ours = matchBankAccount(accounts, isIn ? r.payeeAccountLast4 : r.payerAccountLast4, r.bankName);
      if (ours) {
        setMode(ours.name);
        filled.push("account");
      } else extra.push(`Paid by ${r.mode} — pick the account it went through.`);
    }
    return filledNote(filled, r.uncertainFields, extra.join(" "));
  }

  return (
    <Drawer
      title={title}
      onClose={onClose}
      onSave={save}
      saveLabel={saving ? "Saving…" : "Save"}
      dirty={Boolean(partyId) || amount > 0 || Boolean(description) || links.length > 0}
      width="max-w-4xl"
    >
      <div className="space-y-4">
        {draft.offered && (
          <DraftBanner what={title.toLowerCase()} savedAt={draft.offered.savedAt} onRestore={restoreDraft} onDiscard={draft.clear} />
        )}
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}

        <ScanButton kind="PAYMENT" hint="UPI screenshot, bank advice, cheque or receipt" onResult={applyPayment} />

        {/* Vyapar's Payment-In/Out layout (Vyapar-24): who and how on the left, the date (Vyapar-27)
            and the amount on the right. */}
        <div className="grid grid-cols-1 gap-x-8 gap-y-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-4">
            <DrawerField label="Project" required>
              <Select
                value={selectedProjectId}
                onChange={setSelectedProjectId}
                placeholder="Select project"
                options={[{ value: "", label: "Select project" }, ...projects.map((p) => ({ value: p.id, label: p.name }))]}
              />
            </DrawerField>

            <div>
              <DrawerField label="Party" required>
                <Select
                  value={partyId}
                  onChange={setPartyId}
                  disabled={!!existing}
                  placeholder="Search by name"
                  options={[
                    { value: "", label: "Select party" },
                    // Deactivated parties are hidden unless this entry already uses one.
                    ...vyapar.partiesForProject(parties, selectedProjectId)
                      .filter((p) => p.isActive !== false || String(p.id) === partyId)
                      .map((p) => ({ value: String(p.id), label: p.name })),
                  ]}
                />
              </DrawerField>
              {selectedParty && (
                <div className={`mt-1 text-xs font-medium ${selectedParty.balance >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                  Bal: {inr(Math.abs(selectedParty.balance))} {selectedParty.balance >= 0 ? "to receive" : "to pay"}
                </div>
              )}
            </div>

            <DrawerField label="Payment Type">
              <Select value={mode} onChange={setMode} options={paymentTypeOptions} />
            </DrawerField>

            <DrawerField label="Description">
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                className="input resize-none"
                placeholder="What this payment is for — cheque / UTR no., bill details…"
              />
            </DrawerField>
          </div>

          <div className="space-y-4">
            <DrawerField label="Date">
              <DatePicker value={paymentDate} onChange={setPaymentDate} placeholder="Payment date" />
            </DrawerField>
            <DrawerField label={isIn ? "Received" : "Paid"} required>
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="input text-right text-lg font-semibold"
                autoFocus
              />
            </DrawerField>
          </div>
        </div>

        {/* Vyapar reveals LINK PAYMENT once a party is chosen — this is where a lump sum gets
            spread across the bills it settles. */}
        {selectedParty && !existing && (
          <div className="rounded-xl border border-gray-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-gray-700">Link Payment</div>
                <p className="mt-0.5 text-xs text-gray-400">
                  {links.length === 0
                    ? "Not linked — the full amount stays as an advance."
                    : `Linked to ${links.length} transaction${links.length > 1 ? "s" : ""} · ${inr(linkedTotal)}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLinking(true)}
                disabled={!amount || amount <= 0}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white transition-all duration-150 hover:bg-emerald-700 active:scale-95 disabled:opacity-40"
              >
                <Link2 size={14} /> Link Payment
              </button>
            </div>
            {links.length > 0 && (
              <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-2 text-sm">
                <span className="text-gray-500">Unused Amount</span>
                <span className={`font-medium ${unused > 0 ? "text-amber-600" : "text-emerald-600"}`}>{inr(unused)}</span>
              </div>
            )}
          </div>
        )}

        <div className="rounded-xl border border-gray-200 p-4">
          {existing ? (
            <ModuleAttachments
              module="VYAPAR_PAYMENT"
              type={`PAYMENT_${direction}`}
              sourceId={existing.id}
              projectId={existing.projectId ?? null}
              label={`${isIn ? "Payment In" : "Payment Out"} ${isIn ? "PI" : "PO"}-${existing.id}`}
              party={existing.partyName ?? undefined}
            />
          ) : (
            <PendingAttachmentList pending={pendingFiles} />
          )}
        </div>

        {selectedParty && amount > 0 && !existing && (
          <div className="rounded-xl border border-gray-200 bg-gray-50/60 p-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-gray-500">{selectedParty.name}&apos;s balance after this {isIn ? "receipt" : "payment"}</span>
              <span className="font-semibold text-gray-800">
                {inr(Math.abs(selectedParty.balance - (isIn ? amount : -amount)))}
              </span>
            </div>
          </div>
        )}
      </div>

      {linking && selectedParty && (
        <LinkPaymentDialog
          partyId={selectedParty.id}
          partyName={selectedParty.name}
          received={amount}
          onClose={() => setLinking(false)}
          onDone={(next, received) => {
            setLinks(next);
            setAmount(received);
            setLinking(false);
          }}
        />
      )}
    </Drawer>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** The receipt view of one payment — who paid whom, what it settled, and what is still unapplied. */
function PaymentDetail({
  payment: p,
  projectName,
  approval,
  onApprovalChanged,
  onClose,
  onEdit,
  onDownload,
  onDelete,
}: {
  payment: Payment;
  projectName: string | null;
  approval?: ApprovalState;
  onApprovalChanged: () => void;
  onClose: () => void;
  onEdit?: () => void;
  onDownload: () => void;
  onDelete?: () => void;
}) {
  const isIn = p.direction === "IN";
  const account = { caption: isIn ? "Received in" : "Paid by", name: p.mode || "—", kind: "account" as const };
  const party = { caption: isIn ? "Received from" : "Paid to", name: p.partyName ?? "—", kind: "party" as const };
  const status =
    p.unusedAmount <= 0
      ? { label: "Fully settled", tone: "good" as const }
      : p.linkedAmount > 0
        ? { label: `Partly settled · ${inr(p.unusedAmount)} unused`, tone: "warn" as const }
        : { label: "Advance · not linked to a bill", tone: "muted" as const };

  return (
    <TransactionDetailDrawer
      title={isIn ? "Payment In" : "Payment Out"}
      subtitle={formatDate(p.paymentDate)}
      tone={isIn ? "in" : "out"}
      tag={<BookTag of={p} />}
      number={`${isIn ? "PI" : "PO"}-${p.id}`}
      amountLabel={isIn ? "Amount received" : "Amount paid"}
      amount={p.amount}
      status={status}
      from={isIn ? party : account}
      to={isIn ? account : party}
      rows={[
        { label: "Date", value: formatDate(p.paymentDate) },
        { label: "Project", value: projectName ?? "—" },
        { label: "Payment type", value: p.mode || "—" },
        { label: "Settled", value: inr(p.linkedAmount) },
        { label: "Unused / advance", value: p.unusedAmount > 0 ? inr(p.unusedAmount) : "—" },
        // Older payments kept this in Reference No. before Description replaced it.
        { label: "Description", value: p.notes || p.reference || "—" },
      ]}
      linked={p.links.map((l) => ({
        key: `${l.invoiceId}`,
        label: l.invoiceNo || `Document ${l.invoiceId}`,
        sub: l.docType ? l.docType.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : undefined,
        amount: l.amount,
        href: docTypeHref(l.docType, l.invoiceId),
      }))}
      approval={
        approval && approval.status !== "CANCELLED" ? (
          <ApprovalPanel
            entityType={PAYMENT_APPROVAL_TYPE}
            entityId={p.id}
            state={approval}
            onChanged={onApprovalChanged}
            rejectHint="Rejecting marks this payment rejected; it doesn't reverse money already moved."
          />
        ) : undefined
      }
      extra={
        <ModuleAttachments
          module="VYAPAR_PAYMENT"
          type={`PAYMENT_${p.direction}`}
          sourceId={p.id}
          projectId={p.projectId ?? null}
          label={`${isIn ? "Payment In" : "Payment Out"} ${isIn ? "PI" : "PO"}-${p.id}`}
          party={p.partyName ?? undefined}
          compact
        />
      }
      onClose={onClose}
      onEdit={onEdit}
      editLabel="Edit"
      onDownload={onDownload}
      onDelete={onDelete}
    />
  );
}

/** Description, falling back to the Reference No. older payments were saved with. */
function descOf(p: Payment): string {
  return p.notes?.trim() || p.reference?.trim() || "";
}

function formatDate(iso: string | null): string {
  if (!iso || iso.length < 10) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d} ${MONTHS[Number(m) - 1] ?? m} ${y}`;
}
