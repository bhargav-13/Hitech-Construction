"use client";

import { useCallback, useEffect, useState } from "react";
import { Drawer } from "@/components/Drawer";
import { Spinner } from "@/components/Spinner";
import { EditCashBankEntryDialog } from "@/components/vyapar/CashBankDialogs";
import { PaymentForm } from "@/components/vyapar/PaymentWorkspace";
import { InvoiceBuilder } from "@/components/vyapar/InvoiceBuilder";
import { ExpenseForm } from "@/components/vyapar/ExpenseWorkspace";
import { DOC_APPROVAL_TYPE, useApprovalStates } from "@/lib/approvals";
import { txnHref } from "@/lib/vyaparLinks";
import * as vyapar from "@/lib/vyaparApi";
import type { CashBankTxn, Invoice, Item, Party, Payment } from "@/lib/vyaparApi";

/** A transfer or adjustment made on Cash & Bank, rather than a payment or document. */
export function isCashBankEntry(t: CashBankTxn) {
  return t.source ? t.source === "ENTRY" : !txnHref(t.type, t.id);
}

/**
 * KAN-145: the pencil on a bank or cash statement row edits that row right here, in a drawer, the
 * way Payment-In / Payment-Out edit — instead of leaving for another screen (payments, bills) or
 * turning the row into inline fields (transfers, adjustments). Same in every company: what decides
 * the form is the kind of row, not which records a company happens to have.
 *
 * - a transfer or adjustment → the Cash & Bank entry form
 * - a Payment-In / Out → the payment form, as on its own screen
 * - a bill or invoice settled through the account → the full document form
 */
export function TxnEditDrawer({ txn, onClose, onSaved }: { txn: CashBankTxn; onClose: () => void; onSaved: () => void }) {
  if (isCashBankEntry(txn)) return <EditCashBankEntryDialog txn={txn} onClose={onClose} onDone={onSaved} />;
  if (txn.source === "PAYMENT" || /^payment/i.test(txn.type)) {
    return <PaymentEditDrawer paymentId={txn.id} direction={txn.direction === "in" ? "IN" : "OUT"} onClose={onClose} onSaved={onSaved} />;
  }
  return <DocumentEditDrawer invoiceId={txn.id} label={txn.type} onClose={onClose} onSaved={onSaved} />;
}

function Loading({ title, error, onClose }: { title: string; error: string; onClose: () => void }) {
  return (
    <Drawer title={title} onClose={onClose} width="max-w-lg" guardOnClose={false}>
      {error ? (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</p>
      ) : (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-gray-400">
          <Spinner size={14} className="text-brand-accent" /> Loading…
        </div>
      )}
    </Drawer>
  );
}

/** Edit one saved payment in a drawer, wherever it was opened from. */
export function PaymentEditDrawer({
  paymentId,
  direction,
  onClose,
  onSaved,
}: {
  paymentId: number;
  direction: "IN" | "OUT";
  onClose: () => void;
  onSaved: () => void;
}) {
  const [data, setData] = useState<{ payment: Payment; parties: Party[] } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let off = false;
    // There is no single-payment read; the direction's list is what the Payment screen loads too.
    Promise.all([vyapar.getPayments(direction), vyapar.getParties()])
      .then(([payments, parties]) => {
        if (off) return;
        const payment = payments.find((p) => p.id === paymentId);
        if (!payment) setError("This payment couldn't be found — it may have been deleted.");
        else setData({ payment, parties });
      })
      .catch((e: unknown) => !off && setError(e instanceof Error ? e.message : "Couldn't open this payment."));
    return () => {
      off = true;
    };
  }, [direction, paymentId]);

  const title = direction === "IN" ? "Payment-In" : "Payment-Out";
  if (!data) return <Loading title={`Edit ${title}`} error={error} onClose={onClose} />;
  return (
    <PaymentForm
      direction={direction}
      title={`Edit ${title}`}
      parties={data.parties}
      existing={data.payment}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

/** Edit one saved bill / invoice / order in a drawer, wherever it was opened from. */
export function DocumentEditDrawer({
  invoiceId,
  label,
  onClose,
  onSaved,
}: {
  invoiceId: number;
  /** What to call it while loading — "Purchase", "Expense". */
  label: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [data, setData] = useState<{ doc: Invoice; parties: Party[]; items: Item[] } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let off = false;
    Promise.all([vyapar.getInvoice(invoiceId), vyapar.getParties(), vyapar.getItems()])
      .then(([doc, parties, items]) => !off && setData({ doc, parties, items }))
      .catch((e: unknown) => !off && setError(e instanceof Error ? e.message : `Couldn't open this ${label}.`));
    return () => {
      off = true;
    };
  }, [invoiceId, label]);

  const approvalType = data ? (DOC_APPROVAL_TYPE[data.doc.docType] ?? null) : null;
  const { states: approvals } = useApprovalStates(approvalType, data ? [data.doc.id] : []);

  if (!data) return <Loading title={`Edit ${label}`} error={error} onClose={onClose} />;
  // An expense is edited in the Expenses screen's own form. The sale/bill form called it a "Sale"
  // and, treating a part-paid expense with no party as a credit bill, refused to save it.
  if (data.doc.docType === "EXPENSE") {
    return <ExpenseEdit doc={data.doc} parties={data.parties} onClose={onClose} onSaved={onSaved} />;
  }
  return (
    <InvoiceBuilder
      docType={data.doc.docType}
      existing={data.doc}
      parties={data.parties}
      items={data.items}
      approvalType={approvalType}
      approval={approvals[data.doc.id]}
      hideSaveAndNew
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

/** An expense, in the same form the Expenses screen edits it with — category picker included. */
function ExpenseEdit({
  doc,
  parties,
  onClose,
  onSaved,
}: {
  doc: Invoice;
  parties: Party[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [categories, setCategories] = useState<string[]>([]);
  const loadCategories = useCallback(() => {
    vyapar
      .getExpenseCategories()
      .then((cs) => setCategories(cs.map((c) => c.name)))
      .catch(() => {});
  }, []);
  useEffect(() => {
    loadCategories();
  }, [loadCategories]);
  return (
    <ExpenseForm
      parties={parties}
      categories={categories}
      onCategoryAdded={loadCategories}
      existing={doc}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}
