"use client";

import { useState } from "react";
import { SortTh } from "@/components/vyapar/SortTh";
import { Spinner } from "@/components/Spinner";
import { useTableSort } from "@/lib/useTableSort";
import { txnHref } from "@/lib/vyaparLinks";
import { LinkedRow } from "@/components/vyapar/LinkedRow";
import { inr } from "@/lib/format";
import { TxnEditDrawer } from "@/components/vyapar/TxnEditDrawer";
import type { CashBankTxn } from "@/lib/vyaparApi";
import { FileSpreadsheet, FileText, Pencil, Search, Trash2 } from "lucide-react";

/** Shared statement table for the bank and cash screens (moved out of the page: Next.js pages may only export the page). */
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
  /** Delete a transfer / adjustment or a payment. Bills and invoices are deleted on their own screen. */
  onDelete?: (t: CashBankTxn) => void;
}) {
  const showActions = !!(canEdit || onDelete);
  /** The row open in the edit drawer. */
  const [editing, setEditing] = useState<CashBankTxn | null>(null);
  const { sorted, sortKey, sortDir, toggle } = useTableSort<CashBankTxn>(
    rows,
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
                <SortTh label="Type" sortKey="type" activeKey={sortKey} dir={sortDir} onSort={toggle} />
                <SortTh label="Name" sortKey="name" activeKey={sortKey} dir={sortDir} onSort={toggle} />
                <SortTh label="Date" sortKey="date" activeKey={sortKey} dir={sortDir} onSort={toggle} />
                <SortTh label="Amount" sortKey="amount" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" />
                {showActions && <th className="w-20 px-3 py-2 text-right font-medium">Actions</th>}
              </tr>
            </thead>
            <tbody>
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
                  <td className="px-4 py-2.5 font-medium text-gray-700">{t.type}</td>
                  <td className="px-4 py-2.5 text-gray-600">{t.name ?? "—"}</td>
                  <td className="px-4 py-2.5 text-gray-600">{t.date ?? "—"}</td>
                  <td className={`px-4 py-2.5 text-right font-medium ${t.direction === "in" ? "text-emerald-600" : "text-rose-600"}`}>
                    {inr(t.amount)}
                  </td>
                  {showActions && (
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">
                      {canEdit && (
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
                      {onDelete && t.source !== "DOC" && (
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
