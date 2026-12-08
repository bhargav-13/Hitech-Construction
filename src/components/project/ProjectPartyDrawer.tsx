"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Download, FileText, MapPin, Minus, Phone, Plus } from "lucide-react";
import { Drawer } from "@/components/Drawer";
import { Spinner } from "@/components/Spinner";
import { bookDate, inr } from "@/lib/format";
import { projectInitials } from "@/lib/projectHelpers";
import * as vyapar from "@/lib/vyaparApi";
import { DOC_LABEL, fullInvoiceNo } from "@/lib/vyaparApi";
import type { DocType, Invoice, Item, Party, Payment } from "@/lib/vyaparApi";
import { downloadPdf } from "@/lib/vyaparExport";
import { useCan } from "@/lib/permissions";
import { docFeature } from "@/lib/vyaparConfig";
import { InvoiceBuilder } from "@/components/vyapar/InvoiceBuilder";
import { PaymentForm } from "@/components/vyapar/PaymentWorkspace";
import { PartyTxnDetail } from "@/components/project/PartyTxnDetail";
import type { LedgerSource } from "@/components/project/PartyTxnDetail";

/**
 * Project → Party → one party, opened in place.
 *
 * The party's name used to be a link into Vyapar's Parties screen, which threw the user out of the
 * project and showed the party's position across every site. This panel stays on the project and
 * shows only what was booked against it: the bills, the payments, and the balance after each — the
 * same scope the Party tab's own balance column uses, so the closing figure here is that number.
 *
 * No opening balance: that is a company-level carry-forward and belongs to no one site.
 *
 * Laid out the way Onsite shows a party: the balance on top, totals you can filter by, one line per
 * entry reading "who › whom", and the two buttons at the bottom — pay / receive, and Create
 * Transaction — so a payment or a bill for this party is entered without leaving the project.
 */

/** Documents that add to what the party owes us; the other posted ones add to what we owe. */
const DEBIT_DOCS = new Set(["SALE", "PURCHASE_RETURN"]);
const CREDIT_DOCS = new Set(["PURCHASE", "EXPENSE", "SALE_RETURN"]);

type RowKind = "BILL" | "PAYMENT";

interface Row {
  key: string;
  kind: RowKind;
  date: string | null;
  /** Ties on a date: a document before the money that settles it, then by id. */
  order: number;
  label: string;
  number: string;
  /** The description typed on the entry — Onsite's second line. */
  note: string;
  /** Adds to what the party owes us. */
  debit: number;
  /** Adds to what we owe the party. */
  credit: number;
  balance: number;
  /** The document or payment behind the line, opened in the detail panel on click. */
  source: LedgerSource;
}

function buildRows(partyId: number, partyName: string, invoices: Invoice[], payments: Payment[]): Row[] {
  const rows: Omit<Row, "balance">[] = [];
  const label = (t: string) => (DOC_LABEL as Record<string, string>)[t] ?? t;

  // What separate payments have settled on each document; anything else a document shows as paid
  // was taken with the document itself (a cash bill) and has no payment row of its own.
  const linked = new Map<number, number>();
  for (const p of payments) for (const l of p.links ?? []) linked.set(l.invoiceId, (linked.get(l.invoiceId) ?? 0) + l.amount);

  for (const inv of invoices) {
    const type: string = inv.docType;
    if (inv.cancelled) continue;

    if (type === "PARTY_TRANSFER") {
      if (inv.transferToPartyId == null) continue;
      const incoming = inv.transferToPartyId === partyId;
      rows.push({
        key: `T${inv.id}`,
        kind: "BILL",
        date: inv.invoiceDate,
        order: inv.id * 2,
        label: incoming ? `Transfer in · from ${inv.partyName ?? "—"}` : `Transfer out · to ${inv.transferToPartyName ?? "—"}`,
        number: fullInvoiceNo(inv),
        note: inv.description?.trim() || inv.notes?.trim() || "",
        debit: incoming ? inv.total : 0,
        credit: incoming ? 0 : inv.total,
        source: { invoice: inv },
      });
      continue;
    }

    // Estimates, orders and challans move no money, so they are not part of a balance.
    if (!DEBIT_DOCS.has(type) && !CREDIT_DOCS.has(type)) continue;
    const debitSide = DEBIT_DOCS.has(type);
    rows.push({
      key: `I${inv.id}`,
      kind: "BILL",
      date: inv.invoiceDate,
      order: inv.id * 2,
      label: label(type),
      number: fullInvoiceNo(inv),
      note: inv.description?.trim() || inv.notes?.trim() || "",
      debit: debitSide ? inv.total : 0,
      credit: debitSide ? 0 : inv.total,
      source: { invoice: inv },
    });
    const direct = Math.max(0, (inv.paidAmount ?? 0) - (linked.get(inv.id) ?? 0));
    if (direct > 0.005) {
      rows.push({
        key: `I${inv.id}-paid`,
        kind: "PAYMENT",
        date: inv.invoiceDate,
        order: inv.id * 2 + 1,
        label: `${debitSide ? "Received" : "Paid"} with ${label(type).toLowerCase()}${inv.paymentType ? ` · ${inv.paymentType}` : ""}`,
        number: fullInvoiceNo(inv),
        note: "",
        debit: debitSide ? 0 : direct,
        credit: debitSide ? direct : 0,
        source: { invoice: inv },
      });
    }
  }

  for (const p of payments) {
    const isIn = p.direction === "IN";
    rows.push({
      key: `P${p.id}`,
      kind: "PAYMENT",
      date: p.paymentDate,
      order: 1e12 + p.id,
      // Who paid whom, as Onsite writes it: "Cash › Jayant Steel Co".
      label: isIn ? `${partyName} › ${p.mode || "Cash"}` : `${p.mode || "Cash"} › ${partyName}`,
      number: `${isIn ? "Payment-In" : "Payment-Out"} · ${isIn ? "PI" : "PO"}-${p.id}`,
      note: p.notes?.trim() || p.reference?.trim() || "",
      debit: isIn ? 0 : p.amount,
      credit: isIn ? p.amount : 0,
      source: { payment: p },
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

/** "₹1,200.00 to collect" / "to pay" — the words the Party tab itself uses. */
function balanceWords(b: number): string {
  if (Math.abs(b) < 0.005) return "Settled";
  return b > 0 ? "to collect" : "to pay";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The date block down the left of each line: day, month, year stacked. */
function DateBlock({ iso }: { iso: string | null }) {
  const ok = iso && /^\d{4}-\d{2}-\d{2}/.test(iso);
  const [y, m, d] = ok ? iso.slice(0, 10).split("-") : ["", "", ""];
  return (
    <div className="w-12 shrink-0 border-r border-slate-200 pr-3 text-center leading-tight">
      {ok ? (
        <>
          <div className="text-sm font-semibold text-slate-800">{d}</div>
          <div className="text-[11px] text-slate-500">{MONTHS[Number(m) - 1]}</div>
          <div className="text-[11px] text-slate-400">{y}</div>
        </>
      ) : (
        <div className="text-xs text-slate-400">—</div>
      )}
    </div>
  );
}

/** What "Create Transaction" can start for a party, by which side of the books it sits on. */
type NewEntry = { kind: "PAYMENT"; direction: "IN" | "OUT" } | { kind: "DOC"; docType: DocType };

const SUPPLIER_ENTRIES: { label: string; entry: NewEntry }[] = [
  { label: "Payment Out", entry: { kind: "PAYMENT", direction: "OUT" } },
  { label: "Purchase Bill", entry: { kind: "DOC", docType: "PURCHASE" } },
  { label: "Purchase Order", entry: { kind: "DOC", docType: "PURCHASE_ORDER" } },
  { label: "Purchase Return", entry: { kind: "DOC", docType: "PURCHASE_RETURN" } },
  { label: "Payment In (refund)", entry: { kind: "PAYMENT", direction: "IN" } },
];
const CUSTOMER_ENTRIES: { label: string; entry: NewEntry }[] = [
  { label: "Payment In", entry: { kind: "PAYMENT", direction: "IN" } },
  { label: "Sale Invoice", entry: { kind: "DOC", docType: "SALE" } },
  { label: "Sale Return", entry: { kind: "DOC", docType: "SALE_RETURN" } },
  { label: "Payment Out (refund)", entry: { kind: "PAYMENT", direction: "OUT" } },
];

export function ProjectPartyDrawer({
  party,
  projectId,
  projectName,
  onClose,
  onChanged,
}: {
  party: Party;
  projectId: number;
  projectName?: string;
  onClose: () => void;
  /** An entry was added, edited or deleted here: the Party tab's balances are stale. */
  onChanged?: () => void;
}) {
  const can = useCan();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"ALL" | RowKind>("ALL");
  const [exporting, setExporting] = useState(false);
  // The ledger line opened in the transaction side panel.
  const [opened, setOpened] = useState<Row | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  // A new entry being written for this party, and the lists its form needs.
  const [creating, setCreating] = useState<NewEntry | null>(null);
  const [masters, setMasters] = useState<{ parties: Party[]; items: Item[] } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    let off = false;
    setError("");
    Promise.all([vyapar.getInvoices(undefined, projectId), vyapar.getPayments(undefined, projectId)])
      .then(async ([inv, pay]) => {
        // The payments list carries how much of each payment is linked, not to which documents —
        // and that is what tells a linked receipt from money taken with the bill itself.
        const mine = await Promise.all(
          pay
            .filter((p) => p.partyId === party.id)
            .map(async (p) =>
              p.linkedAmount > 0 && !(p.links ?? []).length
                ? { ...p, links: await vyapar.getPaymentLinks(p.id).catch(() => []) }
                : p,
            ),
        );
        if (off) return;
        setRows(
          buildRows(
            party.id,
            party.name,
            inv.filter((i) => i.partyId === party.id || i.transferToPartyId === party.id),
            mine,
          ),
        );
      })
      .catch((e: unknown) => {
        if (!off) setError(e instanceof Error ? e.message : "Couldn't load this party's entries.");
      });
    return () => {
      off = true;
    };
  }, [party.id, party.name, projectId, reloadKey]);

  // The forms need the party and item lists; fetched the first time one is opened.
  useEffect(() => {
    if (!creating || masters) return;
    let off = false;
    Promise.all([vyapar.getParties(), vyapar.getItems()])
      .then(([parties, items]) => !off && setMasters({ parties, items }))
      .catch(() => !off && setMasters({ parties: [party], items: [] }));
    return () => {
      off = true;
    };
  }, [creating, masters, party]);

  function changed() {
    setReloadKey((k) => k + 1);
    onChanged?.();
  }

  const totals = useMemo(() => {
    const all = rows ?? [];
    const bills = all.filter((r) => r.kind === "BILL");
    const pays = all.filter((r) => r.kind === "PAYMENT");
    const sum = (list: Row[], k: "debit" | "credit") => list.reduce((n, r) => n + r[k], 0);
    return {
      billed: sum(bills, "debit") + sum(bills, "credit"),
      paid: sum(pays, "debit") + sum(pays, "credit"),
      debit: sum(all, "debit"),
      credit: sum(all, "credit"),
      closing: all.length ? all[all.length - 1].balance : 0,
    };
  }, [rows]);

  const shown = useMemo(() => {
    const list = (rows ?? []).filter((r) => tab === "ALL" || r.kind === tab);
    // Newest first on screen; the PDF keeps book order so the balance reads down the page.
    return [...list].reverse();
  }, [rows, tab]);

  const isCustomer = party.partyType === "CUSTOMER";
  const address = [party.billingAddress, party.city, party.state].filter(Boolean).join(", ");
  // Each entry is a Vyapar document or payment, so it needs that feature's Create — the server
  // refuses the save otherwise.
  const entries = (isCustomer ? CUSTOMER_ENTRIES : SUPPLIER_ENTRIES).filter((e) =>
    can(`${e.entry.kind === "PAYMENT" ? "VYAPAR_PAYMENT" : docFeature(e.entry.docType)}:CREATE`),
  );
  // The quick button is the party's usual payment; gone when the role can't record payments.
  const quick = entries.find((e) => e.entry.kind === "PAYMENT");

  const tabs: { key: "ALL" | RowKind; label: string; amount: number | null }[] = [
    { key: "ALL", label: "All entries", amount: null },
    { key: "PAYMENT", label: isCustomer ? "Received" : "Party Received", amount: totals.paid },
    { key: "BILL", label: isCustomer ? "Billed" : "Material Purchase", amount: totals.billed },
  ];

  async function download() {
    if (!rows) return;
    setExporting(true);
    try {
      const head = ["Date", "Particulars", "Ref. No.", "Debit", "Credit", "Balance"];
      const body = rows.map((r) => [
        bookDate(r.date),
        r.note ? `${r.label}\n${r.note}` : r.label,
        r.number,
        r.debit ? inr(r.debit) : "",
        r.credit ? inr(r.credit) : "",
        `${inr(Math.abs(r.balance))} ${Math.abs(r.balance) < 0.005 ? "" : r.balance > 0 ? "Dr" : "Cr"}`.trim(),
      ]);
      const lines = [
        `Party: ${party.name}`,
        projectName ? `Project: ${projectName}` : null,
        party.gstin ? `~GSTIN: ${party.gstin}` : null,
        party.phone && party.phone !== "0" ? `~Phone: ${party.phone}` : null,
        address ? `~${address}` : null,
      ].filter(Boolean) as string[];
      await downloadPdf("Party Statement", head, body, {
        subtitle: lines.join("\n"),
        rightAlignFrom: 3,
        totals: [["", "Total", "", totals.debit ? inr(totals.debit) : "", totals.credit ? inr(totals.credit) : "", ""]],
        grandTotal: `Balance on this project: ${inr(Math.abs(totals.closing))} ${balanceWords(totals.closing)}`,
      });
    } finally {
      setExporting(false);
    }
  }

  const footer = entries.length === 0 ? undefined : (
    <>
      {quick && (
        <button
          onClick={() => setCreating(quick.entry)}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 ${
            isCustomer ? "bg-emerald-600" : "bg-rose-600"
          }`}
        >
          {isCustomer ? <Plus size={15} /> : <Minus size={15} />} {quick.label}
        </button>
      )}
      <div className="relative">
        <button
          onClick={() => setMenuOpen((o) => !o)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-accent px-3.5 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
        >
          <Plus size={15} /> Create Transaction <ChevronDown size={14} />
        </button>
        {menuOpen && (
          <>
            <button aria-label="Close menu" className="fixed inset-0 z-10 cursor-default" onClick={() => setMenuOpen(false)} />
            <div role="menu" className="absolute right-0 bottom-full z-20 mb-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
              {entries.map((e) => (
                <button
                  key={e.label}
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setCreating(e.entry);
                  }}
                  className="block w-full px-3.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                >
                  {e.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );

  return (
    <Drawer title="Party on this project" onClose={onClose} guardOnClose={false} width="max-w-2xl" footer={footer}>
      <div className="space-y-5">
        {/* Who */}
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-500 to-sky-600 text-sm font-bold text-white">
            {projectInitials(party.name)}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-base font-semibold text-slate-900">{party.name}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span className={`rounded-md px-2 py-0.5 font-medium ${isCustomer ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                {party.partyGroup?.trim() || (isCustomer ? "Customer" : "Supplier")}
              </span>
              {party.phone && party.phone !== "0" && (
                <span className="inline-flex items-center gap-1">
                  <Phone size={12} className="text-slate-400" /> {party.phone}
                </span>
              )}
              {party.gstin && (
                <span className="inline-flex items-center gap-1 font-mono">
                  <FileText size={12} className="text-slate-400" /> {party.gstin}
                </span>
              )}
            </div>
            {address && (
              <div className="mt-1 flex items-start gap-1 text-xs text-slate-500">
                <MapPin size={12} className="mt-0.5 shrink-0 text-slate-400" /> {address}
              </div>
            )}
          </div>
          <button
            onClick={() => void download()}
            disabled={!rows || rows.length === 0 || exporting}
            title="Download this statement as a PDF"
            aria-label="Download statement as PDF"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            {exporting ? <Spinner size={14} /> : <Download size={16} />}
          </button>
        </div>

        {error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50/60 px-4 py-8 text-center text-sm text-rose-700">{error}</div>
        ) : !rows ? (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        ) : (
          <>
            {/* Where it stands */}
            <div className="text-center">
              <div
                className={`text-2xl font-semibold tracking-tight ${
                  totals.closing > 0.005 ? "text-emerald-600" : totals.closing < -0.005 ? "text-rose-600" : "text-slate-800"
                }`}
              >
                {inr(Math.abs(totals.closing))}
              </div>
              <div className="text-xs text-slate-500">
                {Math.abs(totals.closing) < 0.005 ? "Settled on this project" : `${balanceWords(totals.closing)} on this project`}
              </div>
            </div>

            {/* Totals that double as the filter */}
            <div className="flex gap-1 rounded-xl border border-slate-200 bg-white px-2 shadow-sm">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  aria-pressed={tab === t.key}
                  className={`-mb-px flex-1 border-b-[3px] px-2 py-2.5 text-left transition-colors ${
                    tab === t.key ? "border-brand-accent" : "border-transparent hover:border-slate-200"
                  }`}
                >
                  <div className={`text-xs ${tab === t.key ? "font-medium text-brand-accent" : "text-slate-500"}`}>{t.label}</div>
                  <div className={`mt-0.5 text-sm font-semibold ${tab === t.key ? "text-brand-accent" : "text-slate-800"}`}>
                    {t.amount == null ? `${(rows ?? []).length} ${(rows ?? []).length === 1 ? "entry" : "entries"}` : inr(t.amount)}
                  </div>
                </button>
              ))}
            </div>

            {/* What makes it up */}
            <div>
              {shown.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-400">Nothing booked for this party on this project yet.</div>
              ) : (
                <ul className="space-y-2">
                  {shown.map((r) => {
                    const amount = r.debit || r.credit;
                    return (
                      <li
                        key={r.key}
                        role="button"
                        tabIndex={0}
                        onClick={() => setOpened(r)}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpened(r); } }}
                        title="View details"
                        className="flex cursor-pointer items-center gap-3 rounded-xl bg-slate-50 px-3 py-2.5 transition-colors hover:bg-slate-100 focus:bg-slate-100 focus:outline-none"
                      >
                        <DateBlock iso={r.date} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-slate-800">{r.label}</div>
                          <div className="truncate text-xs text-slate-500">{r.note || r.number}</div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="text-sm font-semibold text-slate-900">{inr(amount)}</div>
                          {tab === "ALL" && (
                            <div className="text-[11px] text-slate-400">
                              Bal. {inr(Math.abs(r.balance))} {Math.abs(r.balance) < 0.005 ? "" : r.balance > 0 ? "Dr" : "Cr"}
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="mt-2 text-[11px] text-slate-400">
                Only entries booked on this project. Click an entry to see it, edit it or delete it. Dr — the party owes us; Cr — we owe the party.
              </p>
            </div>
          </>
        )}
      </div>

      {opened && (
        <PartyTxnDetail
          source={opened.source}
          party={party}
          projectName={projectName}
          onClose={() => setOpened(null)}
          onChanged={changed}
        />
      )}

      {creating && !masters && (
        <Drawer title="Opening…" onClose={() => setCreating(null)} guardOnClose={false} width="max-w-lg">
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        </Drawer>
      )}
      {creating && masters && creating.kind === "PAYMENT" && (
        <PaymentForm
          direction={creating.direction}
          title={creating.direction === "IN" ? "Payment-In" : "Payment-Out"}
          parties={masters.parties}
          initialPartyId={party.id}
          initialProjectId={projectId}
          onClose={() => setCreating(null)}
          onSaved={() => {
            setCreating(null);
            changed();
          }}
        />
      )}
      {creating && masters && creating.kind === "DOC" && (
        <InvoiceBuilder
          docType={creating.docType}
          parties={masters.parties}
          items={masters.items}
          projectId={projectId}
          initialParty={{ id: party.id, name: party.name }}
          hideSaveAndNew
          onClose={() => setCreating(null)}
          onSaved={() => {
            setCreating(null);
            changed();
          }}
        />
      )}
    </Drawer>
  );
}
