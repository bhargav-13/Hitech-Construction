"use client";

import { useEffect, useMemo, useState } from "react";
import { TransactionDetailDrawer } from "@/components/vyapar/TransactionDetailDrawer";
import { DocumentEditDrawer, PaymentEditDrawer } from "@/components/vyapar/TxnEditDrawer";
import { PartyTransferDialog } from "@/components/vyapar/PartyTransferDialog";
import type { TxnDetailRow, TxnParty } from "@/components/vyapar/TransactionDetailDrawer";
import { ApprovalPanel } from "@/components/approval/ApprovalBadge";
import { ModuleAttachments } from "@/components/files/ModuleAttachments";
import { DOC_APPROVAL_TYPE, PAYMENT_APPROVAL_TYPE, poOutputLock, useApprovalStates } from "@/lib/approvals";
import { getApprovalChainActive, getApprovalStates, type ApprovalState } from "@/lib/api";
import { useCompanyScope } from "@/lib/companyScope";
import { inr } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import { docFeature } from "@/lib/vyaparConfig";
import { docTypeHref } from "@/lib/vyaparLinks";
import * as vyapar from "@/lib/vyaparApi";
import { DOC_LABEL, fullInvoiceNo } from "@/lib/vyaparApi";
import type { Invoice, Party, Payment } from "@/lib/vyaparApi";
import { downloadInvoicePdf, downloadPdf } from "@/lib/vyaparExport";

/**
 * One ledger line of Project → Parties → a party, opened as a receipt-style side panel: the same
 * TransactionDetailDrawer Vyapar's Payments and Expenses screens use, so a bill or a payment reads
 * the same wherever it is opened. Every kind a party ledger holds is covered: Payment-In/Out,
 * Purchase, Expense, Sale, the two returns and party transfers. A "paid with the bill" line opens
 * its bill.
 *
 * As on Onsite, the pencil edits the entry right here — the payment form or the bill form opens
 * over the panel — and the ledger behind it refreshes when it is saved or deleted.
 */
export type LedgerSource = { invoice: Invoice } | { payment: Payment };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-11-21" → "21 Nov 2026". */
function dateOf(iso: string | null | undefined): string {
  if (!iso || iso.length < 10) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1] ?? m} ${y}`;
}

/** A created-at timestamp as "21 Nov 2026, 11:30 AM" (IST, as everywhere else in the app). */
function dateTimeOf(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
  });
}

/** Documents where money comes to us: a sale, or a supplier returning what we bought. */
const MONEY_IN_DOCS = new Set(["SALE", "PURCHASE_RETURN"]);

function Tag({ children, tone = "violet" }: { children: React.ReactNode; tone?: "violet" | "slate" }) {
  const cls = tone === "violet" ? "bg-violet-50 text-violet-700" : "bg-slate-100 text-slate-600";
  return <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${cls}`}>{children}</span>;
}

export function PartyTxnDetail({
  source,
  party,
  projectName,
  onClose,
  onChanged,
}: {
  source: LedgerSource;
  party: Party;
  projectName?: string;
  onClose: () => void;
  /** The entry was edited or deleted: reload whatever list it was opened from. */
  onChanged?: () => void;
}) {
  const changed = () => {
    onChanged?.();
    onClose();
  };
  return "payment" in source ? (
    <PaymentPanel payment={source.payment} projectName={projectName} onClose={onClose} onChanged={changed} />
  ) : (
    <InvoicePanel invoice={source.invoice} party={party} projectName={projectName} onClose={onClose} onChanged={changed} />
  );
}

function useCompanyName(): string {
  return useCompanyScope((s) => s.companies.find((c) => c.id === s.companyId)?.name ?? "Hitech");
}

// ---------------------------------------------------------------------------------------------
// Payments

function PaymentPanel({
  payment: p,
  projectName,
  onClose,
  onChanged,
}: {
  payment: Payment;
  projectName?: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const can = useCan();
  const { states, reload } = useApprovalStates(PAYMENT_APPROVAL_TYPE, [p.id]);
  const approval = states[p.id];
  const isIn = p.direction === "IN";
  const no = `${isIn ? "PI" : "PO"}-${p.id}`;
  const account: TxnParty = { caption: isIn ? "Received in" : "Paid by", name: p.mode || "—", kind: "account" };
  const counter: TxnParty = { caption: isIn ? "Received from" : "Paid to", name: p.partyName ?? "—", kind: "party" };
  const status =
    approval?.status === "PENDING"
      ? { label: "Waiting for approval", tone: "warn" as const }
      : approval?.status === "REJECTED"
        ? { label: "Rejected", tone: "bad" as const }
        : approval?.status === "APPROVED"
          ? { label: "Approved", tone: "good" as const }
          : p.unusedAmount <= 0
            ? { label: "Fully settled", tone: "good" as const }
            : p.linkedAmount > 0
              ? { label: `Partly settled · ${inr(p.unusedAmount)} unused`, tone: "warn" as const }
              : { label: "Advance · not linked to a bill", tone: "muted" as const };

  const rows: TxnDetailRow[] = [
    { label: "Date & time", value: [dateOf(p.paymentDate), dateTimeOf(p.createdAt)?.split(", ").slice(-1)[0]].filter(Boolean).join(", ") },
    { label: "Project", value: projectName ?? "—" },
    { label: "Recorded by", value: p.createdByName ?? "—" },
    { label: "Payment type", value: p.mode || "—" },
    ...(p.reference?.trim() && p.notes?.trim() ? [{ label: "Reference no.", value: p.reference }] : []),
    { label: "Settled", value: inr(p.linkedAmount) },
    { label: "Unused / advance", value: p.unusedAmount > 0 ? inr(p.unusedAmount) : "—" },
    { label: "Notes", value: p.notes?.trim() || p.reference?.trim() || "—" },
  ];

  if (editing) {
    return <PaymentEditDrawer paymentId={p.id} direction={p.direction} onClose={() => setEditing(false)} onSaved={onChanged} />;
  }
  return (
    <TransactionDetailDrawer
      title={isIn ? "Payment In" : "Payment Out"}
      subtitle={p.createdByName ? `entry by ${p.createdByName}` : dateOf(p.paymentDate)}
      tone={isIn ? "in" : "out"}
      number={no}
      amountLabel={isIn ? "Amount received" : "Amount paid"}
      amount={p.amount}
      status={status}
      from={isIn ? counter : account}
      to={isIn ? account : counter}
      rows={rows}
      linked={(p.links ?? []).map((l) => ({
        key: `${l.invoiceId}`,
        label: l.invoiceNo || `Document ${l.invoiceId}`,
        sub: l.docType ? (DOC_LABEL as Record<string, string>)[l.docType] ?? l.docType : undefined,
        amount: l.amount,
        href: docTypeHref(l.docType, l.invoiceId),
      }))}
      approval={
        approval && approval.status !== "CANCELLED" ? (
          <ApprovalPanel entityType={PAYMENT_APPROVAL_TYPE} entityId={p.id} state={approval} onChanged={() => void reload()} />
        ) : undefined
      }
      extra={
        <ModuleAttachments
          module="VYAPAR_PAYMENT"
          type={`PAYMENT_${p.direction}`}
          sourceId={p.id}
          projectId={p.projectId ?? null}
          label={`${isIn ? "Payment In" : "Payment Out"} ${no}`}
          party={p.partyName ?? undefined}
          canEdit={false}
          compact
        />
      }
      onClose={onClose}
      onEdit={can("VYAPAR_PAYMENT:EDIT") ? () => setEditing(true) : undefined}
      onDelete={
        can("VYAPAR_PAYMENT:DELETE")
          ? () => {
              if (!window.confirm(`Delete this payment of ${inr(p.amount)}? Any bills it settled go back to unpaid.`)) return;
              vyapar.deletePayment(p.id).then(onChanged).catch((e: unknown) => window.alert(e instanceof Error ? e.message : "Couldn't delete it."));
            }
          : undefined
      }
      onDownload={() =>
        void downloadPdf(
          `${isIn ? "Payment In" : "Payment Out"} · ${p.partyName ?? "—"}`,
          ["Date", "Party", "Payment Type", "Description", "Amount"],
          [[dateOf(p.paymentDate), p.partyName ?? "", p.mode, p.notes?.trim() || p.reference?.trim() || "", inr(p.amount)]],
          { rightAlignFrom: 4 },
        )
      }
    />
  );
}

// ---------------------------------------------------------------------------------------------
// Bills: purchase, expense, sale, returns, party transfer

function InvoicePanel({
  invoice: listed,
  party,
  projectName,
  onClose,
  onChanged,
}: {
  invoice: Invoice;
  party: Party;
  projectName?: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const can = useCan();
  const company = useCompanyName();
  // The list may leave out heavy fields (lines, attached photos); read the full document.
  const [inv, setInv] = useState<Invoice>(listed);
  useEffect(() => {
    let live = true;
    vyapar.getInvoice(listed.id).then((full) => { if (live) setInv(full); }).catch(() => {});
    return () => { live = false; };
  }, [listed.id]);

  const type = inv.docType as string;
  // The same feature the Vyapar screen for this kind of document checks.
  const feature = docFeature(type);
  const approvalType = DOC_APPROVAL_TYPE[type] ?? null;
  const { states, reload } = useApprovalStates(approvalType, [inv.id]);
  const approval = states[inv.id];
  const label = (DOC_LABEL as Record<string, string>)[type] ?? type.replace(/_/g, " ").toLowerCase();
  const isTransfer = type === "PARTY_TRANSFER";
  const moneyIn = MONEY_IN_DOCS.has(type);
  const category = inv.paymentCategory?.trim() || null;

  const { from, to } = useMemo((): { from: TxnParty; to: TxnParty } => {
    if (isTransfer) {
      return {
        from: { caption: "Transfer from", name: inv.partyName ?? "—", kind: "party" },
        to: { caption: "Transfer to", name: inv.transferToPartyName ?? "—", kind: "party" },
      };
    }
    const them: TxnParty = { caption: moneyIn ? "Billed to" : "Bill from", name: inv.partyName ?? category ?? "—", kind: "party" };
    const us: TxnParty = { caption: moneyIn ? "Billed by" : "Billed to", name: company, kind: "account" };
    return moneyIn ? { from: us, to: them } : { from: them, to: us };
  }, [isTransfer, moneyIn, inv.partyName, inv.transferToPartyName, category, company]);

  const status = inv.cancelled
    ? { label: "Cancelled", tone: "muted" as const }
    : approval?.status === "PENDING"
      ? { label: "Waiting for approval", tone: "warn" as const }
      : approval?.status === "REJECTED"
        ? { label: "Rejected", tone: "bad" as const }
        : isTransfer
          ? approval?.status === "APPROVED" ? { label: "Approved", tone: "good" as const } : null
          : inv.status === "Paid"
            ? { label: moneyIn ? "Received in full" : "Paid in full", tone: "good" as const }
            : inv.status === "Partial"
              ? { label: `Partly ${moneyIn ? "received" : "paid"} · ${inr(inv.balance)} due`, tone: "warn" as const }
              : { label: `${moneyIn ? "Not received" : "Unpaid"} · ${inr(inv.balance)} due`, tone: "bad" as const };

  const time = dateTimeOf(inv.createdAt)?.split(", ").slice(-1)[0];
  const rows: TxnDetailRow[] = [
    { label: "Date & time", value: [dateOf(inv.invoiceDate), time].filter(Boolean).join(", ") },
    ...(inv.dueDate && !isTransfer ? [{ label: "Due date", value: dateOf(inv.dueDate) }] : []),
    { label: "Project", value: projectName ?? "—" },
    { label: "Recorded by", value: inv.createdByName ?? "—" },
    ...(category ? [{ label: "Cost code", value: <Tag>{category}</Tag> }] : []),
    ...(!isTransfer
      ? [
          { label: moneyIn ? "Received" : "Paid", value: inr(inv.paidAmount ?? 0) },
          { label: "Balance due", value: inv.balance > 0 ? inr(inv.balance) : "—" },
          { label: "Payment type", value: inv.paymentType || "—" },
        ]
      : []),
    ...(inv.paymentReference?.trim() ? [{ label: "Reference no.", value: inv.paymentReference }] : []),
    ...(inv.taxAmount > 0 ? [{ label: "Tax", value: inr(inv.taxAmount) }] : []),
    { label: "Notes", value: inv.description?.trim() || inv.notes?.trim() || "—" },
  ];

  const legacy = [
    ...(inv.imageDataUrl ? [{ name: "Bill image", dataUrl: inv.imageDataUrl }] : []),
    ...(inv.documentDataUrl ? [{ name: inv.documentName || "Document", dataUrl: inv.documentDataUrl }] : []),
  ];

  if (editing && isTransfer) {
    return <TransferEdit transfer={inv} onClose={() => setEditing(false)} onSaved={onChanged} />;
  }
  if (editing) {
    return <DocumentEditDrawer invoiceId={inv.id} label={label} onClose={() => setEditing(false)} onSaved={onChanged} />;
  }
  return (
    <TransactionDetailDrawer
      title={isTransfer ? "Party Transfer" : label}
      subtitle={inv.createdByName ? `entry by ${inv.createdByName}` : dateOf(inv.invoiceDate)}
      tone={moneyIn ? "in" : "out"}
      number={fullInvoiceNo(inv) || null}
      amountLabel={isTransfer ? "Amount transferred" : moneyIn ? "Bill amount" : "Amount"}
      amount={inv.total}
      status={status}
      from={from}
      to={to}
      rows={rows}
      linkedTitle="Items"
      linked={(inv.lines ?? []).map((l, i) => ({
        key: `${l.id ?? i}`,
        label: l.itemName || category || label,
        sub: [l.description, `${l.quantity}${l.unit ? ` ${l.unit}` : ""} × ${inr(l.rate)}`].filter(Boolean).join(" · "),
        amount: l.amount,
      }))}
      approval={
        approvalType && approval && approval.status !== "CANCELLED" ? (
          <ApprovalPanel entityType={approvalType} entityId={inv.id} state={approval} onChanged={() => void reload()} />
        ) : undefined
      }
      extra={
        <ModuleAttachments
          module="VYAPAR"
          type={type}
          sourceId={inv.id}
          projectId={inv.projectId ?? null}
          label={`${label} ${fullInvoiceNo(inv)}`.trim()}
          party={inv.partyName ?? undefined}
          legacy={legacy}
          canEdit={false}
          compact
        />
      }
      onClose={onClose}
      // A transfer is edited and deleted like any other entry (client ask: a cash-holder's ledger is
      // mostly transfers, and none of them had a pencil). It has no printable form, so no download.
      onEdit={!can(`${feature}:EDIT`) ? undefined : () => setEditing(true)}
      onDelete={
        !can(`${feature}:DELETE`)
          ? undefined
          : () => {
              if (!window.confirm(`Delete this ${label.toLowerCase()} of ${inr(inv.total)}?`)) return;
              vyapar.deleteInvoice(inv.id).then(onChanged).catch((e: unknown) => window.alert(e instanceof Error ? e.message : "Couldn't delete it."));
            }
      }
      onDownload={
        isTransfer
          ? undefined
          : async () => {
              if (inv.docType === "PURCHASE_ORDER") {
                const [states, chain] = await Promise.all([getApprovalStates("PURCHASE_ORDER", [inv.id]), getApprovalChainActive("PURCHASE_ORDER")]).catch(() => [{}, { active: false }] as const);
                const why = poOutputLock((states as Record<number, ApprovalState>)[inv.id], !!chain?.active);
                if (why) return window.alert(why);
              }
              void downloadInvoicePdf(inv, party);
            }
      }
    />
  );
}

/** A party-to-party transfer, in the form Vyapar's own transfer screen edits it with. */
function TransferEdit({ transfer, onClose, onSaved }: { transfer: Invoice; onClose: () => void; onSaved: () => void }) {
  const [parties, setParties] = useState<Party[] | null>(null);
  useEffect(() => {
    let live = true;
    vyapar.getParties().then((ps) => { if (live) setParties(ps); }).catch(() => { if (live) setParties([]); });
    return () => { live = false; };
  }, []);
  if (!parties) return null;
  return (
    <PartyTransferDialog
      existing={transfer}
      parties={parties}
      onPartyCreated={(created) => setParties((prev) => [created, ...(prev ?? [])])}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}
