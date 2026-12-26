"use client";

import { useEffect, useMemo, useState } from "react";
import { Spinner } from "@/components/Spinner";
import { bookDate, inr } from "@/lib/format";
import * as vyapar from "@/lib/vyaparApi";
import { fullInvoiceNo } from "@/lib/vyaparApi";
import type { Invoice, Payment } from "@/lib/vyaparApi";

/**
 * A party's running statement on one project — every posted document and payment in date order,
 * with a debit, a credit and the balance after each line.
 *
 * Scoped exactly as the project's Party tab scopes its balance: only what was booked against this
 * project, and no opening balance (that is a company-level carry-forward and belongs to no site).
 * The closing figure here is therefore the same number the Party tab shows for this party.
 *
 * The backend's party ledger (`/parties/{id}/ledger`) is a flat list across every project with no
 * running balance, so the statement is derived here from the same two reads the transaction lists
 * already make.
 */

export interface PartyBooks {
  invoices: Invoice[];
  payments: Payment[];
  loading: boolean;
  error: string;
}

/** Everything booked for one party — on one project when `projectId` is given. */
export function usePartyBooks(partyId: number | null | undefined, projectId?: number): PartyBooks {
  const [state, setState] = useState<PartyBooks>({ invoices: [], payments: [], loading: partyId != null, error: "" });

  useEffect(() => {
    if (partyId == null) {
      setState({ invoices: [], payments: [], loading: false, error: "" });
      return;
    }
    let off = false;
    setState((s) => ({ ...s, loading: true, error: "" }));
    Promise.all([vyapar.getInvoices(undefined, projectId), vyapar.getPayments(undefined, projectId)])
      .then(async ([inv, pay]) => {
        // The payments list carries each payment's linked *amount* but not which documents it was
        // applied to, and the statement needs that to tell a linked receipt from money taken with
        // the bill itself. Only this party's settled payments are asked for.
        const mine = await Promise.all(
          pay
            .filter((p) => p.partyId === partyId)
            .map(async (p) =>
              p.linkedAmount > 0 && !(p.links ?? []).length
                ? { ...p, links: await vyapar.getPaymentLinks(p.id).catch(() => []) }
                : p,
            ),
        );
        if (off) return;
        setState({
          invoices: inv.filter((i) => i.partyId === partyId || i.transferToPartyId === partyId),
          payments: mine,
          loading: false,
          error: "",
        });
      })
      .catch((e: unknown) => {
        if (!off) setState({ invoices: [], payments: [], loading: false, error: e instanceof Error ? e.message : "Couldn't load the ledger." });
      });
    return () => {
      off = true;
    };
  }, [partyId, projectId]);

  return state;
}

const DOC_LABEL: Record<string, string> = {
  SALE: "Sale",
  PURCHASE: "Purchase",
  SALE_RETURN: "Credit Note",
  PURCHASE_RETURN: "Debit Note",
  ESTIMATE: "Estimate",
  PROFORMA: "Proforma",
  SALE_ORDER: "Sale Order",
  PURCHASE_ORDER: "Purchase Order",
  DELIVERY_CHALLAN: "Delivery Challan",
  EXPENSE: "Expense",
  PARTY_TRANSFER: "Party Transfer",
};

export const docLabel = (docType: string) => DOC_LABEL[docType] ?? docType;

/** Documents that add to what the party owes us; the rest of the posted ones add to what we owe. */
const DEBIT_DOCS = new Set(["SALE", "PURCHASE_RETURN"]);
const CREDIT_DOCS = new Set(["PURCHASE", "EXPENSE", "SALE_RETURN"]);

export interface StatementTarget {
  kind: "INVOICE" | "PAYMENT";
  id: number;
}

interface StatementRow {
  key: string;
  date: string | null;
  /** Ties on a date: documents before the money that settles them, then by id. */
  order: number;
  label: string;
  number: string;
  debit: number;
  credit: number;
  balance: number;
  current: boolean;
  /** Listed for reference only — it moves no money (an estimate, an order, a cancelled bill). */
  memo?: string;
}

function buildStatement(partyId: number, invoices: Invoice[], payments: Payment[], current?: StatementTarget): StatementRow[] {
  const rows: Omit<StatementRow, "balance">[] = [];
  const isCurrent = (kind: StatementTarget["kind"], id: number) => current?.kind === kind && current.id === id;

  // What payments have settled on each document. Whatever else a document shows as paid was taken
  // with the document itself (a cash bill) and has no payment row of its own.
  const linked = new Map<number, number>();
  for (const p of payments) for (const l of p.links ?? []) linked.set(l.invoiceId, (linked.get(l.invoiceId) ?? 0) + l.amount);

  for (const inv of invoices) {
    const type: string = inv.docType;
    const cur = isCurrent("INVOICE", inv.id);
    const base = { date: inv.invoiceDate, number: fullInvoiceNo(inv), current: cur };

    if (type === "PARTY_TRANSFER") {
      // Half a transfer moves nothing — same rule as the backend's balance.
      if (inv.cancelled || inv.transferToPartyId == null) continue;
      const incoming = inv.transferToPartyId === partyId;
      rows.push({
        ...base,
        key: `T${inv.id}`,
        order: inv.id * 2,
        label: incoming ? `Transfer in · from ${inv.partyName ?? "—"}` : `Transfer out · to ${inv.transferToPartyName ?? "—"}`,
        debit: incoming ? inv.total : 0,
        credit: incoming ? 0 : inv.total,
      });
      continue;
    }

    const posted = DEBIT_DOCS.has(type) || CREDIT_DOCS.has(type);
    if (!posted || inv.cancelled) {
      // Not money owed either way; shown only when it is the entry being looked at.
      if (cur) {
        rows.push({
          ...base,
          key: `I${inv.id}`,
          order: inv.id * 2,
          label: docLabel(type),
          debit: 0,
          credit: 0,
          memo: inv.cancelled ? `Cancelled · ${inr(inv.total)}` : `${inr(inv.total)} · not posted to the balance`,
        });
      }
      continue;
    }

    const debitSide = DEBIT_DOCS.has(type);
    rows.push({
      ...base,
      key: `I${inv.id}`,
      order: inv.id * 2,
      label: docLabel(type),
      debit: debitSide ? inv.total : 0,
      credit: debitSide ? 0 : inv.total,
    });
    const direct = Math.max(0, (inv.paidAmount ?? 0) - (linked.get(inv.id) ?? 0));
    if (direct > 0.005) {
      rows.push({
        key: `I${inv.id}-paid`,
        date: inv.invoiceDate,
        order: inv.id * 2 + 1,
        label: `${debitSide ? "Received" : "Paid"} with ${docLabel(type).toLowerCase()}${inv.paymentType ? ` · ${inv.paymentType}` : ""}`,
        number: fullInvoiceNo(inv),
        debit: debitSide ? 0 : direct,
        credit: debitSide ? direct : 0,
        current: false,
      });
    }
  }

  for (const p of payments) {
    const isIn = p.direction === "IN";
    rows.push({
      key: `P${p.id}`,
      date: p.paymentDate,
      order: 1e12 + p.id,
      label: `${isIn ? "Payment-In" : "Payment-Out"}${p.mode ? ` · ${p.mode}` : ""}`,
      number: `${isIn ? "PI" : "PO"}-${p.id}`,
      debit: isIn ? 0 : p.amount,
      credit: isIn ? p.amount : 0,
      current: isCurrent("PAYMENT", p.id),
    });
  }

  // Oldest first so the balance reads down the page; undated lines sink to the end.
  rows.sort((a, b) => {
    const da = a.date?.slice(0, 10) || "9999";
    const db = b.date?.slice(0, 10) || "9999";
    return da === db ? a.order - b.order : da < db ? -1 : 1;
  });

  let balance = 0;
  return rows.map((r) => {
    balance += r.debit - r.credit;
    return { ...r, balance };
  });
}

/** `₹1,200.00 Dr` — Dr: the party owes us; Cr: we owe the party. */
function balanceText(b: number): string {
  if (Math.abs(b) < 0.005) return inr(0);
  return `${inr(Math.abs(b))} ${b > 0 ? "Dr" : "Cr"}`;
}

export function PartyStatement({
  partyId,
  partyName,
  books,
  current,
  projectScoped,
}: {
  partyId: number | null;
  partyName: string | null;
  books: PartyBooks;
  /** The entry this statement was opened from — highlighted. */
  current?: StatementTarget;
  projectScoped: boolean;
}) {
  const rows = useMemo(
    () => (partyId == null ? [] : buildStatement(partyId, books.invoices, books.payments, current)),
    // `current` is a fresh object each render; its two fields are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [partyId, books.invoices, books.payments, current?.kind, current?.id],
  );
  if (partyId == null) {
    return <div className="py-12 text-center text-sm text-gray-400">This entry has no saved party, so there is no ledger to show.</div>;
  }
  if (books.loading) {
    return (
      <div className="flex min-h-[160px] items-center justify-center gap-2 text-sm text-gray-400">
        <Spinner size={14} className="text-brand-accent" /> Loading ledger…
      </div>
    );
  }
  if (books.error) return <div className="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-600">{books.error}</div>;

  const debit = rows.reduce((s, r) => s + r.debit, 0);
  const credit = rows.reduce((s, r) => s + r.credit, 0);
  const closing = debit - credit;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50/70 px-4 py-3">
        <div className="min-w-0">
          <div className="text-xs font-medium tracking-wide text-gray-500 uppercase">Party ledger</div>
          <div className="truncate text-sm font-semibold text-gray-900">{partyName ?? "—"}</div>
          <div className="text-xs text-gray-400">{projectScoped ? "Entries booked on this project only" : "All entries"}</div>
        </div>
        <div className="text-right">
          <div className="text-xs text-gray-500">Closing balance</div>
          <div className={`text-lg font-bold ${closing > 0.005 ? "text-emerald-600" : closing < -0.005 ? "text-rose-600" : "text-gray-500"}`}>
            {inr(Math.abs(closing))}
            <span className="ml-1 text-xs font-normal text-gray-400">
              {closing > 0.005 ? "to collect" : closing < -0.005 ? "to pay" : "settled"}
            </span>
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="py-12 text-center text-sm text-gray-400">Nothing is booked for this party{projectScoped ? " on this project" : ""} yet.</div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200">
          <table className="w-full min-w-[520px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50 text-left text-xs text-gray-500">
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 font-medium">Particulars</th>
                <th className="px-3 py-2 text-right font-medium">Debit</th>
                <th className="px-3 py-2 text-right font-medium">Credit</th>
                <th className="px-3 py-2 text-right font-medium">Balance</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.key}
                  className={`border-b border-gray-50 last:border-b-0 ${
                    r.current ? "bg-amber-50 ring-2 ring-amber-300 ring-inset" : "even:bg-gray-50/40"
                  }`}
                >
                  <td className="px-3 py-2 whitespace-nowrap text-gray-600">{bookDate(r.date)}</td>
                  <td className="px-3 py-2">
                    <div className="font-medium text-gray-800">
                      {r.label}
                      {r.current && (
                        <span className="ml-2 rounded-full bg-amber-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">This entry</span>
                      )}
                    </div>
                    <div className="font-mono text-xs text-gray-400">{r.number || "—"}</div>
                    {r.memo && <div className="text-xs text-gray-400">{r.memo}</div>}
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap text-gray-800">{r.debit ? inr(r.debit) : "—"}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap text-gray-800">{r.credit ? inr(r.credit) : "—"}</td>
                  <td
                    className={`px-3 py-2 text-right font-medium whitespace-nowrap ${
                      r.balance > 0.005 ? "text-emerald-700" : r.balance < -0.005 ? "text-rose-600" : "text-gray-400"
                    }`}
                  >
                    {balanceText(r.balance)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-gray-200 bg-gray-50 font-semibold text-gray-800">
                <td className="px-3 py-2" colSpan={2}>
                  Total
                </td>
                <td className="px-3 py-2 text-right whitespace-nowrap">{inr(debit)}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap">{inr(credit)}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap">{balanceText(closing)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="text-xs text-gray-400">Dr — the party owes you. Cr — you owe the party.</p>
    </div>
  );
}
