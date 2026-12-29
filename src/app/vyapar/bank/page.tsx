"use client";

import { BookTag, isNormalHere } from "@/components/vyapar/BookTag";
import { useCallback, useEffect, useMemo, useState } from "react";
import { VyaparShell, VyaparEmpty } from "@/components/vyapar/VyaparShell";
import { BankAccountDialog, CashBankEntryDialog } from "@/components/vyapar/CashBankDialogs";
import { RowMenu, RowMenuDivider, RowMenuItem } from "@/components/RowMenu";
import { type FilterColumn, FilterTh, useColumnFilters } from "@/components/vyapar/ColumnFilter";
import { Spinner } from "@/components/Spinner";
import { useTableSort } from "@/lib/useTableSort";
import { txnHref } from "@/lib/vyaparLinks";
import { useCan } from "@/lib/permissions";
import { docFeature } from "@/lib/vyaparConfig";
import { LinkedRow } from "@/components/vyapar/LinkedRow";
import { inr } from "@/lib/format";
import { exportRowsToCsv, printRows, downloadPdf, bankStatementSheet } from "@/lib/vyaparExport";
import { ExportDialog, type ExportColumn } from "@/components/vyapar/ExportDialog";
import { ImportDialog } from "@/components/vyapar/ImportDialog";
import { bankAccountImportConfig } from "@/lib/vyaparImportConfigs";
import * as vyapar from "@/lib/vyaparApi";
import { TxnEditDrawer } from "@/components/vyapar/TxnEditDrawer";
import type { BankAccount, CashBankTxn } from "@/lib/vyaparApi";
import {
  ArrowLeftRight,
  Building2,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { isBackgroundRefresh, useAutoRefresh } from "@/lib/autoRefresh";

type EntryKind = "BANK_TO_CASH" | "CASH_TO_BANK" | "BANK_TO_BANK" | "ADJUST_BANK";

/**
 * Money moving between the firm's own accounts. These are self-transfers: no counterparty, so they
 * are booked straight into `vyapar_cash_bank_txns` as a matched out/in pair.
 */
const ENTRY_LABELS: { kind: EntryKind; label: string }[] = [
  { kind: "BANK_TO_CASH", label: "Bank to Cash Transfer" },
  { kind: "CASH_TO_BANK", label: "Cash to Bank Transfer" },
  { kind: "BANK_TO_BANK", label: "Bank to Bank Transfer" },
  { kind: "ADJUST_BANK", label: "Adjust Bank Balance" },
];

// Bank to Party / Party to Bank were dropped from the Deposit/Withdraw menu at the client's request:
// paying or receiving from a party is done through Payment-Out / Payment-In, which already let you
// pick the bank account as the Payment Type.

/** Bank Accounts — Vyapar's master–detail with the Deposit/Withdraw menu. */
export default function BankAccountsPage() {
  // Bank balances are the account's real, company-wide figure for everyone — they don't follow the
  // header's project. A bank account is one pot of money however many sites pay from it, and two
  // people looking at the same account must see the same balance.
  const can = useCan();
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [txns, setTxns] = useState<CashBankTxn[]>([]);
  const [txnLoading, setTxnLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [txnSearch, setTxnSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState<BankAccount | null>(null);
  const [exporting, setExporting] = useState(false);
  const [entry, setEntry] = useState<EntryKind | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const load = useCallback(async () => {
    if (!isBackgroundRefresh()) setLoading(true);
    setError("");
    try {
      const list = await vyapar.getBankAccounts();
      setAccounts(list);
      setSelectedId((cur) => (list.some((a) => a.id === cur) ? cur : list[0]?.id ?? null));
    } catch {
      // Endpoint not live yet — show the empty state rather than an error.
      setAccounts([]);
    } finally {
      setLoading(false);
    }
  }, []);
  useAutoRefresh(load);

  useEffect(() => {
    load();
  }, [load]);

  const [txnVersion, setTxnVersion] = useState(0);
  useEffect(() => {
    if (selectedId == null) return;
    let cancelled = false;
    setTxnLoading(true);
    vyapar
      .getAccountTxns(selectedId)
      .then((r) => !cancelled && setTxns(r))
      .catch(() => !cancelled && setTxns([]))
      .finally(() => !cancelled && setTxnLoading(false));
    return () => {
      cancelled = true;
    };
  }, [selectedId, txnVersion]);

  /** After a ledger change: the balances on the left and this account's statement. */
  const refreshAll = useCallback(() => {
    void load();
    setTxnVersion((v) => v + 1);
  }, [load]);

  async function removeTxn(t: CashBankTxn) {
    setError("");
    try {
      if (!(await deleteStatementRow(t))) return;
      refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete this entry.");
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter((a) => [a.name, a.bankName, a.accountNumber].some((f) => f?.toLowerCase().includes(q)));
  }, [accounts, search]);

  const selected = accounts.find((a) => a.id === selectedId) ?? null;

  const rows = useMemo(() => {
    const q = txnSearch.trim().toLowerCase();
    if (!q) return txns;
    return txns.filter((t) => [t.type, t.name, t.date].some((f) => f?.toLowerCase().includes(q)));
  }, [txns, txnSearch]);

  const bankExportColumns: ExportColumn<BankAccount>[] = [
    { key: "name", label: "Account", value: (a) => a.name },
    { key: "bankName", label: "Bank", value: (a) => a.bankName ?? "" },
    { key: "accountNumber", label: "Account No", value: (a) => a.accountNumber ?? "" },
    { key: "ifsc", label: "IFSC", value: (a) => a.ifsc ?? "" },
    { key: "accountHolder", label: "Account Holder", value: (a) => a.accountHolder ?? "" },
    { key: "upiId", label: "UPI ID", value: (a) => a.upiId ?? "" },
    { key: "openingBalance", label: "Opening Balance", value: (a) => a.openingBalance },
    { key: "openingDate", label: "Opening Date", value: (a) => a.openingDate ?? "" },
    { key: "balance", label: "Balance", value: (a) => a.balance },
    { key: "isActive", label: "Active", value: (a) => (a.isActive ? "Yes" : "No") },
  ];

  const total = accounts.reduce((s, a) => s + a.balance, 0);
  const head = ["Type", "Name", "Date", "Amount"];
  /** The selected account's statement as a PDF, in Vyapar's bank-statement layout. */
  const statementPdf = () => {
    if (!selected) return;
    const sheet = bankStatementSheet(selected.name, rows, selected.balance);
    void downloadPdf(sheet.title, sheet.head, sheet.rows, { subtitle: sheet.subtitle, ...sheet.extras });
  };
  const data = rows.map((r) => [r.type, r.name ?? "", r.date ?? "", r.amount]);

  async function remove(a: BankAccount) {
    if (!confirm(`Delete ${a.name}? This can't be undone.`)) return;
    try {
      await vyapar.deleteBankAccount(a.id);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete this account.");
    }
  }

  return (
    <VyaparShell>
      <div className="animate-fade-in space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-gray-800">Banks</h2>
            <p className="mt-0.5 text-sm text-gray-500">
              {accounts.length} accounts · Total balance <span className="font-medium text-gray-700">{inr(total)}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <RowMenu align="right" buttonLabel="Bank export">
              {(close) => (
                <>
                  <RowMenuItem
                    icon={FileSpreadsheet}
                    label="Export accounts"
                    onClick={() => { close(); setExporting(true); }}
                  />
                  <RowMenuItem
                    icon={FileText}
                    iconClassName="text-rose-600"
                    label="Download PDF"
                    onClick={() => {
                      close();
                      downloadPdf("Bank Accounts", ["Account", "Bank", "Account No", "Balance"], accounts.map((a) => [a.name, a.bankName ?? "", a.accountNumber ?? "", inr(a.balance)]), { rightAlignFrom: 3 });
                    }}
                  />
                  <RowMenuItem
                    icon={Printer}
                    label="Print"
                    onClick={() => {
                      close();
                      printRows("Bank Accounts", ["Account", "Bank", "Account No", "Balance"], accounts.map((a) => [a.name, a.bankName ?? "", a.accountNumber ?? "", inr(a.balance)]));
                    }}
                  />
                </>
              )}
            </RowMenu>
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
              <Plus size={15} /> Add Bank
            </button>
          </div>
        </div>

        {error && <div className="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-600">{error}</div>}

        {loading ? (
          <div className="flex min-h-[300px] items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white text-sm text-gray-400">
            <Spinner size={16} className="text-brand-accent" /> Loading accounts…
          </div>
        ) : accounts.length === 0 ? (
          <VyaparEmpty
            icon={Building2}
            title="No bank accounts yet"
            hint="Add the accounts you receive and make payments from."
            action={
              <button onClick={() => setCreating(true)} className="rounded-lg bg-brand-accent px-4 py-2 text-sm font-medium text-white transition-all duration-150 hover:opacity-90 active:scale-95">
                + Add Bank
              </button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
            {/* Accounts list — kept in view and sized to the screen while the account's transactions scroll. */}
            <div className="overflow-hidden rounded-xl border border-gray-200 bg-white lg:sticky lg:top-0 lg:flex lg:max-h-[calc(100dvh-7.5rem)] lg:flex-col lg:self-start">
              <div className="border-b border-gray-100 p-3">
                <div className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 transition-colors duration-150 focus-within:border-cyan-500">
                  <Search size={15} className="text-gray-400" />
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by Account/Amount" className="w-full bg-transparent text-sm outline-none" />
                </div>
              </div>
              <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 px-3 py-1.5 text-[11px] font-medium tracking-wide text-gray-500 uppercase">
                <span>Account Name</span>
                <span>Amount</span>
              </div>
              <div className="max-h-[560px] overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1">
                {filtered.map((a) => {
                  const active = a.id === selectedId;
                  return (
                    <button
                      key={a.id}
                      onClick={() => setSelectedId(a.id)}
                      className={`flex w-full items-center justify-between gap-2 border-b border-gray-50 px-3 py-2.5 text-left transition-colors duration-150 last:border-b-0 ${active ? "bg-cyan-50" : "hover:bg-gray-50"}`}
                    >
                      <span className="min-w-0">
                        <span className={`block truncate text-sm ${active ? "font-medium text-brand-accent" : "text-gray-700"}`}>{a.name} <BookTag of={a} quiet /></span>
                        {a.bankName && <span className="block truncate text-[11px] text-gray-400">{a.bankName}</span>}
                      </span>
                      <span className={`shrink-0 text-sm ${a.balance < 0 ? "text-rose-600" : a.balance > 0 ? "text-emerald-600" : "text-gray-400"}`}>
                        {inr(Math.abs(a.balance))}
                      </span>
                    </button>
                  );
                })}
                {filtered.length === 0 && <div className="px-3 py-10 text-center text-sm text-gray-400">No accounts match.</div>}
              </div>
            </div>

            {/* Detail */}
            {selected ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate text-lg font-semibold text-gray-800">{selected.name}</h3>
                      <BookTag of={selected} />
                      <button hidden={isNormalHere(selected)} onClick={() => setEditing(selected)} title="Edit account" className="rounded-md p-1 text-gray-400 transition-colors duration-150 hover:bg-cyan-50 hover:text-brand-accent">
                        <Pencil size={14} />
                      </button>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                      {selected.bankName && <Meta label="Bank" value={selected.bankName} />}
                      {selected.accountNumber && <Meta label="A/C" value={selected.accountNumber} mono />}
                      {selected.ifsc && <Meta label="IFSC" value={selected.ifsc} mono />}
                      {selected.upiId && <Meta label="UPI" value={selected.upiId} />}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <div className="text-right">
                      <div className="text-[11px] tracking-wide text-gray-400 uppercase">Balance</div>
                      <div className={`text-xl font-semibold ${selected.balance < 0 ? "text-rose-600" : "text-gray-900"}`}>{inr(selected.balance)}</div>
                    </div>
                    {/* Deposit / Withdraw split menu */}
                    <div className="relative">
                      <button
                        onClick={() => setMenuOpen((o) => !o)}
                        className="flex items-center gap-1.5 rounded-lg border border-rose-300 px-3 py-2 text-sm font-medium text-rose-600 transition-all duration-150 hover:bg-rose-50 active:scale-95"
                      >
                        <ArrowLeftRight size={14} /> Deposit / Withdraw
                        <ChevronDown size={13} />
                      </button>
                      {menuOpen && (
                        <>
                          <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} />
                          <div className="animate-menu-pop absolute right-0 top-11 z-40 w-56 origin-top-right rounded-xl border border-gray-100 bg-white p-1 shadow-xl ring-1 ring-black/[0.03]">
                            {ENTRY_LABELS.map((e) => (
                              <button
                                key={e.kind}
                                onClick={() => {
                                  setMenuOpen(false);
                                  setEntry(e.kind);
                                }}
                                className="block w-full rounded-lg px-3 py-2 text-left text-sm text-gray-700 transition-colors duration-150 hover:bg-cyan-50 hover:text-brand-accent"
                              >
                                {e.label}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                    <RowMenu align="right" buttonLabel={`Actions for ${selected.name}`}>
                      {(close) => (
                        <>
                          {!isNormalHere(selected) && <RowMenuItem icon={Pencil} label="Edit account" onClick={() => { close(); setEditing(selected); }} />}
                          <RowMenuItem icon={FileSpreadsheet} label="Export statement" onClick={() => { close(); exportRowsToCsv(`${selected.name}-statement`, head, data); }} />
                          <RowMenuItem
                            icon={FileText}
                            iconClassName="text-rose-600"
                            label="Download PDF"
                            onClick={() => { close(); statementPdf(); }}
                          />
                          {!isNormalHere(selected) && <><RowMenuDivider />
                          <RowMenuItem icon={Trash2} label="Delete account" tone="danger" onClick={() => { close(); remove(selected); }} /></>}
                        </>
                      )}
                    </RowMenu>
                  </div>
                </div>

                <TxnTable
                  rows={rows}
                  loading={txnLoading}
                  canEdit={can("VYAPAR_CASH_BANK:EDIT")}
                  onSaved={refreshAll}
                  onDelete={can("VYAPAR_CASH_BANK:DELETE") ? (t) => void removeTxn(t) : undefined}
                  search={txnSearch}
                  onSearch={setTxnSearch}
                  onExport={() => exportRowsToCsv(`${selected.name}-statement`, head, data)}
                  onPdf={() => statementPdf()}
                />
              </div>
            ) : (
              <VyaparEmpty icon={Building2} title="Select an account" hint="Pick one on the left to see its statement." />
            )}
          </div>
        )}
      </div>

      {(creating || editing) && (
        <BankAccountDialog
          existing={editing ?? undefined}
          onClose={() => { setCreating(false); setEditing(null); }}
          onSaved={() => { setCreating(false); setEditing(null); load(); }}
        />
      )}
      {entry && (
        <CashBankEntryDialog
          kind={entry}
          accounts={accounts}
          currentAccountId={selectedId}
          currentBalance={selected?.balance}
          onClose={() => setEntry(null)}
          onDone={() => { setEntry(null); refreshAll(); }}
        />
      )}
      {exporting && (
        <ExportDialog
          title="bank accounts"
          filename="bank-accounts"
          rows={accounts}
          columns={bankExportColumns}
          onClose={() => setExporting(false)}
        />
      )}

      {importing && (
        <ImportDialog
          config={bankAccountImportConfig}
          onClose={() => setImporting(false)}
          onImported={() => { setImporting(false); load(); }}
        />
      )}
    </VyaparShell>
  );
}

/** The document type behind a statement row's label. */
const ROW_DOC: Record<string, string> = {
  Sale: "SALE", Purchase: "PURCHASE", "Credit Note": "SALE_RETURN", "Debit Note": "PURCHASE_RETURN", Expense: "EXPENSE",
};

const TXN_FILTERS: Record<string, FilterColumn<CashBankTxn>> = {
  type: { get: (t) => t.type, type: "select" },
  name: { get: (t) => t.name },
  date: { get: (t) => t.date, type: "date" },
  amount: { get: (t) => t.amount, type: "number" },
};

/**
 * Deletes the record behind a statement row — a transfer, a payment, or the bill / invoice / expense
 * itself — after saying plainly what else goes with it. False when the person backs out.
 */
export async function deleteStatementRow(t: CashBankTxn): Promise<boolean> {
  const label = `${t.type}${t.name ? ` (${t.name})` : ""} of ${inr(t.amount)}`;
  const what =
    t.source === "DOC"
      ? `Delete this ${label}?\n\nThis removes the whole ${t.type} document, not only its line here: it leaves the party's balance, stock and reports too.`
      : t.source === "PAYMENT"
        ? `Delete this ${label}? The payment itself is deleted and the party's balance changes.`
        : /transfer|withdrawal|deposit/i.test(t.type)
          ? `Delete this ${label}? Both sides of the transfer are removed.`
          : `Delete this ${label}?`;
  if (!confirm(`${what}\n\nThis can't be undone.`)) return false;
  if (t.source === "DOC") await vyapar.deleteInvoice(t.id);
  else if (t.source === "PAYMENT") await vyapar.deletePayment(t.id);
  else await vyapar.deleteCashBankEntry(t.id);
  return true;
}

/** Shared statement table for bank and cash screens. */
export function TxnTable({
  rows,
  loading,
  search,
  onSearch,
  onExport,
  onPdf,
  canEdit,
  onSaved,
  onDelete,
}: {
  rows: CashBankTxn[];
  loading: boolean;
  search: string;
  onSearch: (v: string) => void;
  onExport: () => void;
  onPdf: () => void;
  /**
   * Show the edit button. Every row — transfer, adjustment, payment, bill — is edited in a drawer
   * on this screen (KAN-145), not in its row and not by leaving for another screen.
   */
  canEdit?: boolean;
  /** Called after a row's edit is saved, so balances and the statement reload. */
  onSaved?: () => void;
  /** Delete the record behind a row; see {@link deleteStatementRow}. */
  onDelete?: (t: CashBankTxn) => void;
}) {
  const can = useCan();
  const showActions = !!(canEdit || onDelete);
  /** The row open in the edit drawer. */
  const [editing, setEditing] = useState<CashBankTxn | null>(null);
  const { filtered, filters, setFilter, options, clearAll } = useColumnFilters(rows, TXN_FILTERS);
  const { sorted, sortKey, sortDir, toggle } = useTableSort<CashBankTxn>(
    filtered,
    {
      type: (t) => t.type,
      name: (t) => t.name,
      date: (t) => t.date,
      amount: (t) => (t.direction === "in" ? t.amount : -t.amount),
    },
    { key: "date", dir: "desc" },
  );
  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
        <h4 className="text-sm font-semibold text-gray-800">Transactions</h4>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 transition-colors duration-150 focus-within:border-cyan-500">
            <Search size={13} className="text-gray-400" />
            <input value={search} onChange={(e) => onSearch(e.target.value)} placeholder="Search" className="w-28 bg-transparent text-sm outline-none" />
          </div>
          <button onClick={onPdf} title="Download PDF" className="rounded-lg p-1.5 text-rose-600 transition-colors duration-150 hover:bg-rose-50">
            <FileText size={15} />
          </button>
          <button onClick={onExport} title="Export to Excel" className="rounded-lg p-1.5 text-emerald-600 transition-colors duration-150 hover:bg-emerald-50">
            <FileSpreadsheet size={15} />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex min-h-[150px] items-center justify-center gap-2 text-sm text-gray-400">
          <Spinner size={14} className="text-brand-accent" /> Loading…
        </div>
      ) : rows.length === 0 ? (
        <div className="px-4 py-12 text-center text-sm text-gray-400">No transactions yet.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50 text-left text-gray-500">
                <FilterTh label="Type" sortKey="type" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="type" type="select" options={options.type} filter={filters.type} onApply={setFilter} />
                <FilterTh label="Name" sortKey="name" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="name" type="text" filter={filters.name} onApply={setFilter} />
                <FilterTh label="Date" sortKey="date" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="date" type="date" filter={filters.date} onApply={setFilter} />
                <FilterTh label="Amount" sortKey="amount" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" filterKey="amount" type="number" filter={filters.amount} onApply={setFilter} />
                {showActions && <th className="w-20 px-3 py-2 text-right font-medium">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {sorted.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-gray-400">
                    Nothing matches the filter. <button type="button" onClick={clearAll} className="font-medium text-brand-accent hover:underline">Clear filters</button>
                  </td>
                </tr>
              )}
              {sorted.map((t) => (
                <LinkedRow
                  // The ledger merges three tables — manual entries, payments and documents — and
                  // each keeps its own id so the row can still deep-link to the record behind it.
                  // That means ids collide across sources (payment 378 and sale 378 are different
                  // rows), so the row's identity is the pair, not the number. Same pair `txnHref`
                  // uses below.
                  key={`${t.type}-${t.id}`}
                  href={txnHref(t.type, t.id)}
                  title={`Open ${t.type}`}
                  className="border-b border-gray-50 transition-colors duration-150 last:border-b-0 even:bg-gray-50/40 hover:bg-cyan-50/40"
                >
                  <td className="px-4 py-2.5 font-medium text-gray-700">{t.type} <BookTag of={t} /></td>
                  <td className="px-4 py-2.5 text-gray-600">{t.name ?? "—"}</td>
                  <td className="px-4 py-2.5 text-gray-600">{t.date ?? "—"}</td>
                  <td className={`px-4 py-2.5 text-right font-medium ${t.direction === "in" ? "text-emerald-600" : "text-rose-600"}`}>
                    {inr(t.amount)}
                    {/* The bill can be for more than went through this account (KAN-197). */}
                    {t.docTotal != null && Math.abs(t.docTotal - t.amount) >= 0.01 && (
                      <span className="block text-[11px] font-normal text-gray-500">
                        {t.direction === "in" ? "received" : "paid"} of {inr(t.docTotal)} {t.type.toLowerCase()} · {inr(t.docTotal - t.amount)} left
                      </span>
                    )}
                  </td>
                  {showActions && (
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">
                      {canEdit && !isNormalHere(t) && (
                        <button
                          type="button"
                          title="Edit"
                          aria-label={`Edit ${t.type}`}
                          onClick={() => setEditing(t)}
                          className="rounded-md p-1.5 text-gray-400 transition-colors duration-150 hover:bg-cyan-50 hover:text-brand-accent"
                        >
                          <Pencil size={14} />
                        </button>
                      )}
                      {onDelete && !isNormalHere(t) && (t.source !== "DOC" || can(`${docFeature(ROW_DOC[t.type] ?? "SALE")}:DELETE`)) && (
                        <button
                          type="button"
                          title="Delete"
                          aria-label={`Delete ${t.type}`}
                          onClick={() => onDelete(t)}
                          className="rounded-md p-1.5 text-gray-400 transition-colors duration-150 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </td>
                  )}
                </LinkedRow>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <TxnEditDrawer
          txn={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onSaved?.();
          }}
        />
      )}
    </div>
  );
}

function Meta({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[11px] tracking-wide text-gray-400 uppercase">{label}</span>
      <span className={`text-gray-700 ${mono ? "font-mono text-xs" : ""}`}>{value}</span>
    </div>
  );
}
