"use client";

import { TransactionDetailDrawer, type TxnDetailRow } from "@/components/vyapar/TransactionDetailDrawer";
import { PartyStatement, docLabel, usePartyBooks } from "@/components/vyapar/PartyStatement";
import { ApprovalPanel } from "@/components/approval/ApprovalBadge";
import { ModuleAttachments } from "@/components/files/ModuleAttachments";
import type { ApprovalState } from "@/lib/api";
import { bookDate, inr, pct, qty } from "@/lib/format";
import { fullInvoiceNo } from "@/lib/vyaparApi";
import type { Invoice } from "@/lib/vyaparApi";

const PURCHASE_SIDE = new Set(["PURCHASE", "PURCHASE_RETURN", "PURCHASE_ORDER", "EXPENSE"]);
const NON_PAYMENT = new Set(["ESTIMATE", "PROFORMA", "SALE_ORDER", "PURCHASE_ORDER", "DELIVERY_CHALLAN"]);

/**
 * Read-only side panel for one document — a sale, a purchase bill, an estimate, a purchase order.
 *
 * The project's Transaction tab opens this on a row click instead of the full-screen editor: the
 * whole document on one tab (facts, line items, totals, what has been paid against it, attachments)
 * and the party's running ledger on the other, without leaving the project page. Editing is one
 * click further in, from the pencil in the header.
 */
export function InvoiceDetailPanel({
  invoice: inv,
  projectId,
  projectName,
  approvalType,
  approval,
  onApprovalChanged,
  onClose,
  onEdit,
  onDownload,
  onDelete,
}: {
  invoice: Invoice;
  /** Scope of the ledger tab — the project this panel was opened under. */
  projectId?: number;
  projectName: string | null;
  approvalType: string | null;
  approval?: ApprovalState;
  onApprovalChanged: () => void;
  onClose: () => void;
  onEdit?: () => void;
  onDownload?: () => void;
  onDelete?: () => void;
}) {
  const type: string = inv.docType;
  const label = docLabel(type);
  const number = fullInvoiceNo(inv);
  const purchaseSide = PURCHASE_SIDE.has(type);
  const settles = !NON_PAYMENT.has(type);
  const books = usePartyBooks(inv.partyId, projectId);

  // Payments applied to this document. Anything else it shows as paid came with the document itself.
  const settledBy = books.payments.flatMap((p) =>
    (p.links ?? [])
      .filter((l) => l.invoiceId === inv.id)
      .map((l) => ({
        key: `${p.id}`,
        label: `${p.direction === "IN" ? "Payment-In PI" : "Payment-Out PO"}-${p.id}`,
        sub: [bookDate(p.paymentDate), p.mode, p.notes || p.reference].filter(Boolean).join(" · "),
        amount: l.amount,
      })),
  );

  const status = inv.cancelled
    ? { label: "Cancelled", tone: "muted" as const }
    : !settles
      ? type === "PURCHASE_ORDER"
        ? { label: inv.poClosed ? "Closed" : "Open", tone: inv.poClosed ? ("muted" as const) : ("good" as const) }
        : null
      : inv.status === "Paid"
        ? { label: "Paid", tone: "good" as const }
        : inv.status === "Partial"
          ? { label: `Partly paid · ${inr(inv.balance)} due`, tone: "warn" as const }
          : { label: `Unpaid · ${inr(inv.balance)} due`, tone: "bad" as const };

  const text = (v: string | null | undefined) => (v && v.trim() ? v : null);
  const rows: TxnDetailRow[] = [
    { label: "Date", value: bookDate(inv.invoiceDate) },
    { label: purchaseSide ? "Supplier" : "Customer", value: inv.partyName ?? inv.billingName ?? "—" },
    { label: "Transaction", value: label },
    { label: "Project", value: projectName ?? "—" },
  ];
  const add = (l: string, v: string | null | undefined) => {
    const t = text(v);
    if (t) rows.push({ label: l, value: t });
  };
  if (settles) {
    rows.push({ label: "Payment type", value: inv.paymentType || "—" });
    add("Payment reference", inv.paymentReference);
    if (type === "PURCHASE") add("Payment for", inv.paymentCategory);
    if (inv.dueDate) rows.push({ label: "Due date", value: bookDate(inv.dueDate) });
  }
  add("Place of supply", inv.stateOfSupply);
  add("Bill to", [inv.billToName, inv.billToAddress, inv.billToGstin].filter(Boolean).join(", "));
  add("Ship to", [inv.shipToName, inv.shipToAddress, inv.shipToGstin].filter(Boolean).join(", "));
  add("Billing address", inv.billingAddress);
  add("Raised from", [inv.sourceModule, inv.sourceRef].filter(Boolean).join(" · "));
  add("Entered by", inv.createdByName);
  add("Description", inv.description);
  add("Notes", inv.notes);
  add("Terms", inv.terms);

  const legacy = [
    ...(inv.imageDataUrl ? [{ name: "Bill image", dataUrl: inv.imageDataUrl }] : []),
    ...(inv.documentDataUrl ? [{ name: inv.documentName || "Document", dataUrl: inv.documentDataUrl }] : []),
  ];

  return (
    <TransactionDetailDrawer
      title={label}
      subtitle={`${number} · ${bookDate(inv.invoiceDate)}`}
      tone={purchaseSide ? "out" : "in"}
      number={number}
      amountLabel={`${label} total`}
      amount={inv.total}
      status={status}
      rows={rows}
      width="max-w-3xl"
      approval={
        approvalType && approval && approval.status !== "CANCELLED" ? (
          <ApprovalPanel
            entityType={approvalType}
            entityId={inv.id}
            state={approval}
            onChanged={onApprovalChanged}
            allowRecall={type === "PURCHASE_ORDER"}
            rejectHint="Rejecting cancels this document — it keeps its number, stops counting in balances and stock, and can be reopened once fixed."
          />
        ) : undefined
      }
      sections={
        <>
          <div>
            <h4 className="mb-2 text-xs font-semibold tracking-wide text-gray-500 uppercase">Items ({inv.lines.length})</h4>
            <div className="overflow-x-auto rounded-lg border border-gray-200">
              <table className="w-full min-w-[520px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50 text-left text-xs text-gray-500">
                    <th className="px-3 py-2 font-medium">#</th>
                    <th className="px-3 py-2 font-medium">Item</th>
                    <th className="px-3 py-2 text-right font-medium">Qty</th>
                    <th className="px-3 py-2 text-right font-medium">Rate</th>
                    <th className="px-3 py-2 text-right font-medium">Tax</th>
                    <th className="px-3 py-2 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {inv.lines.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-gray-400">
                        No line items.
                      </td>
                    </tr>
                  )}
                  {inv.lines.map((l, n) => (
                    <tr key={l.id ?? n} className="border-b border-gray-50 align-top last:border-b-0">
                      <td className="px-3 py-2 text-gray-400">{n + 1}</td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-gray-800">{l.itemName}</div>
                        {(l.description || l.hsn || l.category) && (
                          <div className="text-xs text-gray-400">
                            {[l.description, l.hsn ? `HSN ${l.hsn}` : null, l.category].filter(Boolean).join(" · ")}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap text-gray-700">
                        {qty(l.quantity)} {l.unit ?? ""}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap text-gray-700">
                        {inr(l.rate)}
                        {l.discountAmount > 0 && <div className="text-xs text-gray-400">− {inr(l.discountAmount)} disc.</div>}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap text-gray-700">
                        {inr(l.taxAmount)}
                        <div className="text-xs text-gray-400">{l.taxCode || pct(l.taxPercent)}</div>
                      </td>
                      <td className="px-3 py-2 text-right font-medium whitespace-nowrap text-gray-800">{inr(l.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="ml-auto w-full max-w-xs space-y-1.5 text-sm">
            <Line label="Sub total" value={inr(inv.subTotal)} />
            {inv.discount > 0 && (
              <Line label={`Discount${inv.discountPercent ? ` (${pct(inv.discountPercent)})` : ""}`} value={`− ${inr(inv.discount)}`} />
            )}
            <Line label="Tax" value={inr(inv.taxAmount)} />
            {inv.roundOff !== 0 && <Line label="Round off" value={inr(inv.roundOff)} />}
            <div className="flex items-center justify-between border-t border-gray-200 pt-1.5 font-semibold text-gray-900">
              <span>Total</span>
              <span>{inr(inv.total)}</span>
            </div>
            {settles && (
              <>
                <Line label={purchaseSide ? "Paid" : "Received"} value={inr(inv.paidAmount)} tone="good" />
                <Line label="Balance" value={inr(inv.balance)} tone={inv.balance > 0 ? "bad" : undefined} />
              </>
            )}
          </div>
        </>
      }
      linked={settledBy}
      linkedTitle={purchaseSide ? "Payments made against this" : "Payments received against this"}
      extra={
        <ModuleAttachments
          module="VYAPAR"
          type={type}
          sourceId={inv.id}
          projectId={inv.projectId ?? null}
          label={`${type.replace(/_/g, " ")} ${number}`.trim()}
          party={inv.partyName ?? undefined}
          legacy={legacy}
          compact
        />
      }
      ledger={
        <PartyStatement
          partyId={inv.partyId}
          partyName={inv.partyName}
          books={books}
          current={{ kind: "INVOICE", id: inv.id }}
          projectScoped={projectId != null}
        />
      }
      onClose={onClose}
      onEdit={onEdit}
      onDownload={onDownload}
      onDelete={onDelete}
    />
  );
}

function Line({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-gray-500">{label}</span>
      <span className={`font-medium ${tone === "good" ? "text-emerald-600" : tone === "bad" ? "text-rose-600" : "text-gray-800"}`}>{value}</span>
    </div>
  );
}
