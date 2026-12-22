"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { VyaparShell, VyaparEmpty } from "@/components/vyapar/VyaparShell";
import { PartyDialog } from "@/components/vyapar/PartyDialog";
import { PartyImportDialog } from "@/components/vyapar/PartyImportDialog";
import { DeletePartyDialog } from "@/components/vyapar/DeletePartyDialog";
import { FilterTh, useColumnFilters } from "@/components/vyapar/ColumnFilter";
import { RowMenu, RowMenuDivider, RowMenuItem } from "@/components/RowMenu";
import { Spinner } from "@/components/Spinner";
import { Select } from "@/components/Select";
import { inr, bookDate } from "@/lib/format";
import { useTableSort } from "@/lib/useTableSort";
import { partyLedgerHref } from "@/lib/vyaparLinks";
import { LinkedRow } from "@/components/vyapar/LinkedRow";
import { exportRowsToCsv, printRows, downloadPdf } from "@/lib/vyaparExport";
import { partyStatementSheet } from "@/lib/partyStatementSheet";
import { ExportDialog, type ExportColumn } from "@/components/vyapar/ExportDialog";
import { DateRangeFilter, defaultRange, inRange, type DateRange } from "@/components/vyapar/DateRangeFilter";
import * as vyapar from "@/lib/vyaparApi";
import type { Party, PartyLedgerRow } from "@/lib/vyaparApi";
import * as api from "@/lib/api";
import type { UserResponse } from "@/lib/api";
import { StaffLedgerPanel } from "@/components/vyapar/StaffLedgerPanel";
import { getAllLoans, getAllReimbursements, type PayrollLoan, type PayrollReimbursement } from "@/lib/payrollClient";
import { staffBalance } from "@/lib/staffLedger";
import { usePartySettings } from "@/lib/usePartySettings";
import { useVyaparProjectId } from "@/lib/projectScope";
import {
  ArrowUpDown,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Layers,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Printer,
  Search,
  Settings,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import { isBackgroundRefresh, useAutoRefresh } from "@/lib/autoRefresh";

type Tab = "details" | "groups";

/**
 * Parties — a single page with two tabs. "Details" is Vyapar's master–detail layout (party list +
 * selected party's profile and ledger); "Groups" rolls the same parties up by their group. Party
 * Settings lives under the main Settings hub, so Parties is a flat nav link with no sub-menu.
 */
export default function PartiesPage() {
  const { settings } = usePartySettings();
  const [tab, setTab] = useState<Tab>("details");
  const [parties, setParties] = useState<Party[]>([]);
  // Our own members show alongside customers/suppliers so a person and their money live in one place.
  const [members, setMembers] = useState<UserResponse[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<number | null>(null);
  const [ledger, setLedger] = useState<PartyLedgerRow[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"All" | vyapar.PartyType | "STAFF">("All");
  const [groupFilter, setGroupFilter] = useState<string>("All");
  const [sortMode, setSortMode] = useState<"receivable" | "payable">("receivable");
  const [editing, setEditing] = useState<Party | null>(null);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [ledgerSearch, setLedgerSearch] = useState("");
  // Same default as every other transaction list in the module, so the ledger opens on the current
  // year rather than on everything ever recorded.
  const [range, setRange] = useState<DateRange>(() => defaultRange("This Year"));
  const projectId = useVyaparProjectId();

  // A member's money lives in the payroll-service. Loaded in bulk so the list can show each staff
  // member's net balance without a call per row (manager-gated; a non-payroll user just sees none).
  const [loans, setLoans] = useState<PayrollLoan[]>([]);
  const [reimbursements, setReimbursements] = useState<PayrollReimbursement[]>([]);
  const loansOf = useCallback((id: number) => loans.filter((l) => l.userId === id), [loans]);
  const reimbursementsOf = useCallback((id: number) => reimbursements.filter((r) => r.userId === id), [reimbursements]);
  const memberBalance = useCallback(
    (id: number) => staffBalance(loansOf(id), reimbursementsOf(id)),
    [loansOf, reimbursementsOf]
  );

  const load = useCallback(async () => {
    if (!isBackgroundRefresh()) setLoading(true);
    setError("");
    try {
      // Staff ledgers are the company's payroll money, which never enters the private books — they
      // start with no staff at all, like every other list in them.
      const priv = api.isPrivateBooks();
      const [list, users, loanList, reimbList] = await Promise.all([
        vyapar.getParties(undefined, projectId, true),
        priv ? ([] as UserResponse[]) :
        // An inactive member is hidden everywhere until made Active again.
        api.getUsers(0, 500).then((r) => r.content.filter((u) => !u.isInactive)).catch(() => [] as UserResponse[]),
        priv ? ([] as PayrollLoan[]) : getAllLoans().catch(() => [] as PayrollLoan[]),
        priv ? ([] as PayrollReimbursement[]) : getAllReimbursements().catch(() => [] as PayrollReimbursement[]),
      ]);
      setParties(list);
      setMembers(users);
      setLoans(loanList);
      setReimbursements(reimbList);
      // ?open=<id> (from a report row) wins over the default first party.
      const wanted = Number(new URLSearchParams(window.location.search).get("open"));
      const opened = wanted && list.some((p) => p.id === wanted) ? wanted : null;
      setSelectedId((cur) => opened ?? cur ?? list[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load parties.");
    } finally {
      setLoading(false);
    }
  }, [projectId]);
  useAutoRefresh(load);

  useEffect(() => {
    load();
  }, [load]);

  // Open the Groups tab when arrived at via ?tab=groups (e.g. the old /parties/groups redirect).
  // Read once on mount from window rather than useSearchParams, to keep this page statically
  // renderable (useSearchParams at page level would opt the whole route out).
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "groups") setTab("groups");
  }, []);

  // Pull the selected party's ledger. Falls back to empty if the endpoint isn't live yet.
  useEffect(() => {
    if (selectedId == null) return;
    let cancelled = false;
    setLedgerLoading(true);
    vyapar
      .getPartyLedger(selectedId)
      .then((rows) => !cancelled && setLedger(rows))
      .catch(() => !cancelled && setLedger([]))
      .finally(() => !cancelled && setLedgerLoading(false));
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = parties.filter((p) => {
      if (typeFilter !== "All" && p.partyType !== typeFilter) return false;
      if (groupFilter !== "All" && (p.partyGroup?.trim() || "Ungrouped") !== groupFilter) return false;
      if (!q) return true;
      return [p.name, p.phone, p.gstin, p.partyGroup].some((f) => f?.toLowerCase().includes(q));
    });
    if (sortMode === "payable") {
      return [...list].sort((a, b) => a.balance - b.balance);
    }
    return [...list].sort((a, b) => b.balance - a.balance);
  }, [parties, search, typeFilter, groupFilter, sortMode]);

  const filteredMembers = useMemo(() => {
    // Members aren't customers/suppliers, so hide them under those type filters; a party-group
    // filter is party-only too.
    if (typeFilter === "CUSTOMER" || typeFilter === "SUPPLIER" || groupFilter !== "All") return [];
    const q = search.trim().toLowerCase();
    const list = members.filter((m) =>
      !q ? true : [m.fullName, m.phoneNumber, m.email, m.role.name].some((f) => f?.toLowerCase().includes(q))
    );
    // Members always A→Z; balance sort applies only to parties.
    return [...list].sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [members, search, typeFilter, groupFilter, sortMode]);

  const selected = parties.find((p) => p.id === selectedId) ?? null;
  const selectedMember = selectedMemberId != null ? members.find((m) => m.id === selectedMemberId) ?? null : null;

  const ledgerRows = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return ledger.filter((r) => {
      if (!inRange(r.date, range)) return false;
      if (!q) return true;
      return [r.type, r.number, r.date].some((f) => f?.toLowerCase().includes(q));
    });
  }, [ledger, ledgerSearch, range]);

  // Vyapar puts a funnel on every ledger column, not just a sort arrow.
  const ledgerColumns = useMemo(
    () => ({
      type: { get: (r: PartyLedgerRow) => r.type, type: "text" as const },
      number: { get: (r: PartyLedgerRow) => r.number ?? "", type: "text" as const },
      date: { get: (r: PartyLedgerRow) => r.date ?? "", type: "text" as const },
      total: { get: (r: PartyLedgerRow) => r.total, type: "number" as const },
      balance: { get: (r: PartyLedgerRow) => r.balance, type: "number" as const },
      status: {
        get: (r: PartyLedgerRow) => r.status ?? "",
        type: "select" as const,
        options: ["Paid", "Unpaid", "Cancelled", "Used", "Partially Used", "Unused"],
      },
    }),
    []
  );
  const { filtered: ledgerFiltered, filters: ledgerFilters, setFilter: setLedgerFilter, clearAll: clearLedgerFilters } =
    useColumnFilters(ledgerRows, ledgerColumns);

  // Sortable ledger. Type/Number/Date sort as text; Total/Balance numerically.
  const { sorted: sortedLedger, sortKey, sortDir, toggle } = useTableSort<PartyLedgerRow>(
    ledgerFiltered,
    {
      type: (r) => r.type,
      number: (r) => r.number,
      date: (r) => r.date,
      total: (r) => r.total,
      balance: (r) => r.balance,
      status: (r) => r.status,
    },
  );

  const totals = useMemo(() => {
    let receivable = parties.filter((p) => p.balance > 0).reduce((s, p) => s + p.balance, 0);
    let payable = parties.filter((p) => p.balance < 0).reduce((s, p) => s + Math.abs(p.balance), 0);
    // Staff loans are a receivable; unpaid reimbursements are a payable.
    for (const m of members) {
      const b = memberBalance(m.id);
      if (b > 0) receivable += b;
      else if (b < 0) payable += -b;
    }
    return { receivable, payable };
  }, [parties, members, memberBalance]);

  // Groups rollup — the "Groups" tab.
  const groups = useMemo(() => {
    const map = new Map<string, Party[]>();
    for (const p of parties) {
      const key = p.partyGroup?.trim() || "Ungrouped";
      map.set(key, [...(map.get(key) ?? []), p]);
    }
    return [...map.entries()]
      .map(([name, members]) => ({
        name,
        members,
        receivable: members.filter((m) => m.balance > 0).reduce((s, m) => s + m.balance, 0),
        payable: members.filter((m) => m.balance < 0).reduce((s, m) => s + Math.abs(m.balance), 0),
      }))
      .sort((a, b) => b.members.length - a.members.length);
  }, [parties]);

  // Delete goes through a pop-up that first shows everything linked to the party.
  const [deleting, setDeleting] = useState<Party | null>(null);
  function remove(p: Party) {
    setDeleting(p);
  }

  /** Jump from a group card into the Details tab, pre-filtered to that group. */
  function openGroup(name: string) {
    setGroupFilter(name);
    setTab("details");
  }

  /** Every field on the party master, offered to the export picker; all of it ticked by default. */
  const partyExportColumns: ExportColumn<Party>[] = [
    { key: "name", label: "Name", value: (p) => p.name },
    { key: "type", label: "Type", value: (p) => p.partyType },
    { key: "phone", label: "Phone", value: (p) => p.phone ?? "" },
    { key: "email", label: "Email", value: (p) => p.email ?? "" },
    { key: "gstin", label: "GSTIN", value: (p) => p.gstin ?? "" },
    { key: "gstType", label: "GST Type", value: (p) => p.gstType ?? "" },
    { key: "state", label: "State", value: (p) => p.state ?? "" },
    { key: "city", label: "City", value: (p) => p.city ?? "" },
    { key: "billingAddress", label: "Billing Address", value: (p) => p.billingAddress ?? "" },
    { key: "shippingAddress", label: "Shipping Address", value: (p) => p.shippingAddress ?? "" },
    { key: "group", label: "Group", value: (p) => p.partyGroup ?? "" },
    { key: "openingBalance", label: "Opening Balance", value: (p) => p.openingBalance },
    { key: "openingDate", label: "Opening Date", value: (p) => p.openingDate ?? "" },
    { key: "creditLimit", label: "Credit Limit", value: (p) => p.creditLimit ?? "" },
    { key: "balance", label: "Balance", value: (p) => p.balance },
    { key: "field1", label: "Field 1", value: (p) => p.field1 ?? "" },
    { key: "field2", label: "Field 2", value: (p) => p.field2 ?? "" },
    { key: "field3", label: "Field 3", value: (p) => p.field3 ?? "" },
    { key: "field4", label: "Field 4", value: (p) => p.field4 ?? "" },
    { key: "isActive", label: "Active", value: (p) => (p.isActive ? "Yes" : "No") },
  ];

  /**
   * The identity block the ledger export carries above its table — the same facts the PDF prints
   * in its header. Without it an exported statement is a bare grid of numbers with no way to tell
   * whose account it is once the file has been renamed or emailed on.
   */
  const ledgerHeading = selected
    ? {
        title: `${selected.name} — Statement`,
        meta: [
          ["Party", selected.name],
          ["Type", selected.partyType === "SUPPLIER" ? "Supplier" : "Customer"],
          ["Phone", selected.phone ?? ""],
          ["Email", selected.email ?? ""],
          ["GSTIN", selected.gstin ?? ""],
          ["GST Type", selected.gstType ?? ""],
          ["State", selected.state ?? ""],
          ["City", selected.city ?? ""],
          ["Billing Address", selected.billingAddress ?? ""],
          ["Group", selected.partyGroup ?? ""],
          ["Credit Limit", selected.creditLimit ?? ""],
          ["Opening Balance", selected.openingBalance],
          ["Closing Balance", selected.balance],
          ["Period", range.from || range.to ? `${range.from || "start"} to ${range.to || "today"}` : "All dates"],
          ["Generated", new Date().toLocaleString("en-IN")],
        ] as [string, string | number][],
      }
    : undefined;

  /**
   * The party list on paper, as Vyapar's "Party Report": numbered, the balance split into what is
   * receivable and what is payable, a grey Total row, and no letterhead.
   */
  const partyReport = {
    title: "Party Report",
    head: ["", "Name", "Phone No.", "GSTIN", "Receivable Balance", "Payable Balance"],
    rows: parties.map((p, i) => [
      i + 1,
      p.name,
      p.phone ?? "",
      p.gstin ?? "",
      p.balance >= 0 ? inr(p.balance) : "",
      p.balance < 0 ? inr(Math.abs(p.balance)) : "",
    ]),
    extras: {
      rightAlignFrom: 4,
      letterhead: false,
      totals: [["", "Total", "", "", inr(totals.receivable), inr(totals.payable)]],
    },
  };

  /**
   * One party's ledger on paper, as Vyapar's "Party statement": the party and contact number under
   * the title, then the period, then Date · Txn Type · Ref No. · Payment Status · Total · Txn
   * Balance, closed by what the party owes or is owed.
   */
  const statement = selected
    ? {
        title: "Party statement",
        subtitle: [
          `Party name: ${selected.name}`,
          selected.phone ? `~Contact No.: ${selected.phone}` : null,
          selected.gstin ? `~GSTIN: ${selected.gstin}` : null,
          range.from || range.to ? `Duration: From ${range.from ? bookDate(range.from) : "the start"} to ${range.to ? bookDate(range.to) : "today"}` : null,
        ]
          .filter(Boolean)
          .join("\n"),
        head: ["Date", "Txn Type", "Ref No.", "Payment Status", "Total", "Txn Balance"],
        rows: sortedLedger.map((r) => [bookDate(r.date), r.type, r.number ?? "", r.status ?? "", inr(r.total), inr(r.balance)]),
        extras: {
          rightAlignFrom: 4,
          grandTotal:
            selected.balance === 0 ? undefined : `${selected.balance > 0 ? "Receivable" : "Payable"} Balance: ${inr(Math.abs(selected.balance))}`,
        },
      }
    : null;

  /**
   * Print or download the selected party's statement in Vyapar's full layout — beginning balance,
   * each bill with its items, running Receivable / Payable balance. If the books behind it cannot be
   * read, the plain ledger above goes out instead, so the button never does nothing.
   */
  async function statementOut(kind: "print" | "pdf") {
    if (!selected || !statement) return;
    // The print window is opened straight away, while the click still counts as the user's: one
    // opened after the data has loaded is a pop-up the browser blocks.
    const target = kind === "print" ? window.open("", "_blank", "width=980,height=720") : null;
    const sheet = await partyStatementSheet(selected, range, projectId).catch(() => statement);
    if (kind === "print") await printRows(sheet.title, sheet.head, sheet.rows, sheet.subtitle, { ...sheet.extras, target });
    else await downloadPdf(sheet.title, sheet.head, sheet.rows, { subtitle: sheet.subtitle, ...sheet.extras });
  }

  const ledgerHead = ["Type", "Number", "Date", "Total", "Balance/Unused", "Status"];
  const ledgerData = sortedLedger.map((r) => [
    r.type,
    r.number ?? "",
    r.date ?? "",
    r.total,
    r.balance,
    r.status ?? "",
  ]);

  return (
    <VyaparShell>
      <div className="animate-fade-in space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-gray-800">Parties</h2>
            <p className="mt-0.5 text-sm text-gray-500">
              {parties.length} parties · {members.length} staff · To collect{" "}
              <span className="font-medium text-emerald-600">{inr(totals.receivable)}</span> · To pay{" "}
              <span className="font-medium text-rose-600">{inr(totals.payable)}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setImporting(true)}
              className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 transition-all duration-150 hover:bg-gray-50 active:scale-95"
            >
              <Upload size={14} /> Import from Excel
            </button>
            <RowMenu align="right" buttonLabel="Party reports and export">
              {(close) => (
                <>
                  <RowMenuItem
                    icon={FileSpreadsheet}
                    label="Export all parties"
                    onClick={() => { close(); setExporting(true); }}
                  />
                  <RowMenuItem
                    icon={FileText}
                    iconClassName="text-rose-600"
                    label="Download PDF"
                    onClick={() => {
                      close();
                      downloadPdf(partyReport.title, partyReport.head, partyReport.rows, partyReport.extras);
                    }}
                  />
                  <RowMenuItem
                    icon={Printer}
                    label="Print"
                    onClick={() => {
                      close();
                      printRows(partyReport.title, partyReport.head, partyReport.rows, undefined, partyReport.extras);
                    }}
                  />
                  <RowMenuDivider />
                  <RowMenuItem icon={FileText} label="Party Statement (Report)" onClick={() => { close(); window.location.href = "/vyapar/reports?r=party"; }} />
                  <RowMenuItem icon={Users} label="All Parties (Report)" onClick={() => { close(); window.location.href = "/vyapar/reports?r=all-parties"; }} />
                  <RowMenuDivider />
                  <RowMenuItem icon={Settings} label="Party Settings" onClick={() => { close(); window.location.href = "/vyapar/parties/settings"; }} />
                </>
              )}
            </RowMenu>
            <button
              onClick={() => setCreating(true)}
              className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-sm font-semibold text-white transition-all duration-150 hover:bg-rose-700 active:scale-95"
            >
              <Plus size={15} /> Add Party
            </button>
          </div>
        </div>

        {/* Tabs — Details and Groups on one page. */}
        <div className="flex items-center gap-1 border-b border-gray-200">
          {([["details", "Party Details", Users], ["groups", "Groups", Layers]] as const).map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors duration-150 ${
                tab === key
                  ? "border-brand-accent text-brand-accent"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              <Icon size={14} /> {label}
              {key === "groups" && (
                <span className="rounded-full bg-gray-100 px-1.5 text-[10px] font-semibold text-gray-500">{groups.length}</span>
              )}
            </button>
          ))}

          {/* Period filter, on the same line as the tabs — the transaction lists put theirs in the
              same place, and it only bites on the Details tab's ledger. */}
          {tab === "details" && (
            <div className="ml-auto pb-1">
              <DateRangeFilter value={range} onChange={setRange} />
            </div>
          )}
        </div>

        {error && <div className="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-600">{error}</div>}

        {loading ? (
          <div className="flex min-h-[300px] items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white text-sm text-gray-400">
            <Spinner size={16} className="text-brand-accent" /> Loading parties…
          </div>
        ) : parties.length === 0 ? (
          <VyaparEmpty
            icon={Users}
            title="No parties yet"
            hint="Add your customers and suppliers, or import them from an Excel sheet."
            action={
              <button
                onClick={() => setCreating(true)}
                className="rounded-lg bg-brand-accent px-4 py-2 text-sm font-medium text-white transition-all duration-150 hover:opacity-90 active:scale-95"
              >
                + Add Party
              </button>
            }
          />
        ) : tab === "groups" ? (
          /* ---- Groups tab ---- */
          <div className="space-y-4">
            {!settings.partyGrouping && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
                <span>Party Grouping is off, so every party shows as “Ungrouped”.</span>
                <Link
                  href="/vyapar/parties/settings"
                  className="flex items-center gap-1 font-medium text-amber-900 underline-offset-2 hover:underline"
                >
                  <Settings size={13} /> Turn it on
                </Link>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {groups.map((g) => (
                <button
                  key={g.name}
                  onClick={() => openGroup(g.name)}
                  className="group rounded-xl border border-gray-200 bg-white p-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-brand-accent hover:shadow-md active:scale-[0.99]"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="truncate text-sm font-semibold text-gray-800">{g.name}</h3>
                    <span className="flex items-center gap-1 text-[11px] font-medium text-gray-500">
                      <span className="rounded-full bg-gray-100 px-2 py-0.5">{g.members.length}</span>
                      <ChevronRight size={13} className="text-gray-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-brand-accent" />
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <div className="text-[11px] tracking-wide text-gray-400 uppercase">To Collect</div>
                      <div className="font-medium text-emerald-600">{inr(g.receivable)}</div>
                    </div>
                    <div>
                      <div className="text-[11px] tracking-wide text-gray-400 uppercase">To Pay</div>
                      <div className="font-medium text-rose-600">{inr(g.payable)}</div>
                    </div>
                  </div>
                  <div className="mt-3 border-t border-gray-100 pt-2 text-xs text-gray-500">
                    {g.members.slice(0, 3).map((m) => m.name).join(", ")}
                    {g.members.length > 3 && ` +${g.members.length - 3} more`}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* ---- Details tab ---- */
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
            {/* ---- Master list ----
                Sized to the screen and kept in view while a long ledger scrolls; stretched to the
                ledger's height it left an empty white column under the list. */}
            <div className="overflow-hidden rounded-xl border border-gray-200 bg-white lg:sticky lg:top-0 lg:flex lg:max-h-[calc(100dvh-7.5rem)] lg:flex-col lg:self-start">
              <div className="space-y-2 border-b border-gray-100 p-3">
                <div className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 transition-colors duration-150 focus-within:border-cyan-500">
                  <Search size={15} className="text-gray-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search Party Name"
                    className="w-full bg-transparent text-sm outline-none"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Select
                    value={typeFilter}
                    onChange={(v) => setTypeFilter(v as typeof typeFilter)}
                    size="sm"
                    className="flex-1"
                    options={[
                      { value: "All", label: "All" },
                      { value: "CUSTOMER", label: "Customers" },
                      { value: "SUPPLIER", label: "Suppliers" },
                      { value: "STAFF", label: "Staff" },
                    ]}
                  />
                  <button
                    onClick={() =>
                      setSortMode((m) => (m === "receivable" ? "payable" : "receivable"))
                    }
                    title={
                      sortMode === "receivable"
                        ? "Sort by highest payable"
                        : "Sort by highest to collect"
                    }
                    className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition-all duration-150 ${
                      sortMode === "receivable"
                        ? "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        : "border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                    }`}
                  >
                    <ArrowUpDown size={13} />
                    {sortMode === "receivable" ? "To Collect" : "To Pay"}
                  </button>
                </div>
                {settings.partyGrouping && groups.length > 1 && (
                  <Select
                    value={groupFilter}
                    onChange={setGroupFilter}
                    size="sm"
                    className="w-full"
                    options={[{ value: "All", label: "All groups" }, ...groups.map((g) => ({ value: g.name, label: `${g.name} (${g.members.length})` }))]}
                  />
                )}
              </div>

              <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 px-3 py-1.5 text-[11px] font-medium tracking-wide text-gray-500 uppercase">
                <span>Party Name</span>
                <span>Amount</span>
              </div>

              <div className="max-h-[560px] overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1">
                {filtered.map((p) => {
                  const active = p.id === selectedId && selectedMemberId == null;
                  return (
                    <button
                      key={`party-${p.id}`}
                      onClick={() => {
                        setSelectedId(p.id);
                        setSelectedMemberId(null);
                      }}
                      className={`flex w-full items-center justify-between gap-2 border-b border-gray-50 px-3 py-2.5 text-left transition-colors duration-150 last:border-b-0 ${
                        active ? "bg-cyan-50" : "hover:bg-gray-50"
                      }`}
                    >
                      <span className="min-w-0">
                        <span className={`block truncate text-sm ${active ? "font-medium text-brand-accent" : "text-gray-700"}`}>
                          {p.name}
                        </span>
                        {(p.partyGroup || p.userId != null) && (
                          <span className="block truncate text-[11px] text-gray-400">{p.partyGroup ?? "Staff"}</span>
                        )}
                      </span>
                      <span
                        className={`shrink-0 text-sm ${
                          p.balance > 0 ? "text-emerald-600" : p.balance < 0 ? "text-rose-600" : "text-gray-400"
                        }`}
                      >
                        {inr(Math.abs(p.balance))}
                      </span>
                    </button>
                  );
                })}

                {filteredMembers.length > 0 && (
                  <div className="border-b border-gray-100 bg-gray-50/70 px-3 py-1 text-[10px] font-semibold tracking-wide text-gray-400 uppercase">
                    Staff
                  </div>
                )}
                {filteredMembers.map((m) => {
                  const active = m.id === selectedMemberId;
                  const bal = memberBalance(m.id);
                  return (
                    <button
                      key={`member-${m.id}`}
                      onClick={() => setSelectedMemberId(m.id)}
                      className={`flex w-full items-center justify-between gap-2 border-b border-gray-50 px-3 py-2.5 text-left transition-colors duration-150 last:border-b-0 ${
                        active ? "bg-cyan-50" : "hover:bg-gray-50"
                      }`}
                    >
                      <span className="min-w-0">
                        <span className={`block truncate text-sm ${active ? "font-medium text-brand-accent" : "text-gray-700"}`}>
                          {m.fullName}
                        </span>
                        <span className="block truncate text-[11px] text-gray-400">{m.role.name}</span>
                      </span>
                      <span
                        className={`shrink-0 text-sm ${bal > 0 ? "text-emerald-600" : bal < 0 ? "text-rose-600" : "text-gray-400"}`}
                      >
                        {bal ? inr(Math.abs(bal)) : "—"}
                      </span>
                    </button>
                  );
                })}

                {filtered.length === 0 && filteredMembers.length === 0 && (
                  <div className="px-3 py-10 text-center text-sm text-gray-400">No parties match your filters.</div>
                )}
              </div>
            </div>

            {/* ---- Detail ---- */}
            {selectedMember ? (
              <StaffLedgerPanel
                member={selectedMember}
                loans={loansOf(selectedMember.id)}
                reimbursements={reimbursementsOf(selectedMember.id)}
              />
            ) : selected && selectedMemberId == null ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-gray-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-lg font-semibold text-gray-800">{selected.name}</h3>
                        <button
                          onClick={() => setEditing(selected)}
                          title="Edit party"
                          className="rounded-md p-1 text-gray-400 transition-colors duration-150 hover:bg-cyan-50 hover:text-brand-accent"
                        >
                          <Pencil size={14} />
                        </button>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                            selected.partyType === "CUSTOMER" ? "bg-cyan-50 text-brand-accent" : "bg-indigo-50 text-indigo-600"
                          }`}
                        >
                          {selected.partyType === "CUSTOMER" ? "Customer" : "Supplier"}
                        </span>
                        {selected.userId != null && (
                          <Link
                            href={`/payroll/staff/${selected.userId}`}
                            title="This party is a staff member's payroll ledger — salary, advances, claims and loans post here automatically"
                            className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 hover:underline"
                          >
                            Staff · Payroll profile →
                          </Link>
                        )}
                      </div>
                      <div className="mt-2 grid grid-cols-1 gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
                        <Meta label="GSTIN" value={selected.gstin} mono />
                        <Meta label="GST Type" value={selected.gstType} />
                        <Meta label="Phone" value={selected.phone} icon={Phone} />
                        <Meta label="Email" value={selected.email} icon={Mail} />
                        <Meta label="State" value={selected.state} />
                        {settings.partyGrouping && <Meta label="Group" value={selected.partyGroup} />}
                      </div>
                      {selected.billingAddress && (
                        <div className="mt-2 flex items-start gap-1.5 text-sm text-gray-600">
                          <MapPin size={14} className="mt-0.5 shrink-0 text-gray-400" />
                          <span>{selected.billingAddress}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <ContactActions phone={selected.phone} name={selected.name} />
                      <div className="text-right">
                        <div className="text-[11px] tracking-wide text-gray-400 uppercase">
                          {selected.balance >= 0 ? "You'll Collect" : "You'll Pay"}
                        </div>
                        <div className={`text-xl font-semibold ${selected.balance >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                          {inr(Math.abs(selected.balance))}
                        </div>
                      </div>
                      {selected.creditLimit != null && (
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                            selected.balance > selected.creditLimit ? "bg-rose-50 text-rose-600" : "bg-gray-100 text-gray-500"
                          }`}
                        >
                          Limit {inr(selected.creditLimit)}
                          {selected.balance > selected.creditLimit ? " · exceeded" : ""}
                        </span>
                      )}
                      <RowMenu align="right" buttonLabel={`Actions for ${selected.name}`}>
                        {(close) => (
                          <>
                            <RowMenuItem icon={Pencil} label="Edit party" onClick={() => { close(); setEditing(selected); }} />
                            <RowMenuItem
                              icon={FileSpreadsheet}
                              label="Export ledger"
                              onClick={() => { close(); exportRowsToCsv(`${selected.name}-ledger`, ledgerHead, ledgerData, ledgerHeading); }}
                            />
                            <RowMenuItem
                              icon={Printer}
                              label="Print"
                              onClick={() => {
                                close();
                                void statementOut("print");
                              }}
                            />
                            <RowMenuDivider />
                            <RowMenuItem icon={Trash2} label="Delete party" tone="danger" onClick={() => { close(); remove(selected); }} />
                          </>
                        )}
                      </RowMenu>
                    </div>
                  </div>

                  {settings.fieldsEnabled.some(Boolean) && (
                    <div className="mt-3 flex flex-wrap gap-x-8 gap-y-1 border-t border-gray-100 pt-3 text-sm">
                      {[selected.field1, selected.field2, selected.field3, selected.field4].map((v, i) =>
                        settings.fieldsEnabled[i] && v ? (
                          <Meta key={i} label={settings.fieldNames[i] || `Field ${i + 1}`} value={v} />
                        ) : null
                      )}
                    </div>
                  )}
                </div>

                {/* Ledger */}
                <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
                    <h4 className="text-sm font-semibold text-gray-800">Transactions</h4>
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 transition-colors duration-150 focus-within:border-cyan-500">
                        <Search size={13} className="text-gray-400" />
                        <input
                          value={ledgerSearch}
                          onChange={(e) => setLedgerSearch(e.target.value)}
                          placeholder="Search"
                          className="w-28 bg-transparent text-sm outline-none"
                        />
                      </div>
                      <button
                        onClick={() => void statementOut("print")}
                        title="Print"
                        className="rounded-lg p-1.5 text-gray-400 transition-colors duration-150 hover:bg-gray-100 hover:text-gray-600"
                      >
                        <Printer size={15} />
                      </button>
                      <button
                        onClick={() => void statementOut("pdf")}
                        title="Download PDF"
                        className="rounded-lg p-1.5 text-rose-600 transition-colors duration-150 hover:bg-rose-50"
                      >
                        <FileText size={15} />
                      </button>
                      <button
                        onClick={() => exportRowsToCsv(`${selected.name}-ledger`, ledgerHead, ledgerData, ledgerHeading)}
                        title="Export to Excel"
                        className="rounded-lg p-1.5 text-emerald-600 transition-colors duration-150 hover:bg-emerald-50"
                      >
                        <FileSpreadsheet size={15} />
                      </button>
                    </div>
                  </div>

                  {ledgerLoading ? (
                    <div className="flex min-h-[160px] items-center justify-center gap-2 text-sm text-gray-400">
                      <Spinner size={14} className="text-brand-accent" /> Loading ledger…
                    </div>
                  ) : ledger.length === 0 ? (
                    <div className="px-4 py-12 text-center text-sm text-gray-400">
                      No transactions for this party yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[600px] border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-gray-100 bg-gray-50 text-left text-gray-500">
                            <FilterTh label="Type" sortKey="type" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="type" type="text" filter={ledgerFilters.type} onApply={setLedgerFilter} />
                            <FilterTh label="Number" sortKey="number" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="number" type="text" filter={ledgerFilters.number} onApply={setLedgerFilter} />
                            <FilterTh label="Date" sortKey="date" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="date" type="text" filter={ledgerFilters.date} onApply={setLedgerFilter} />
                            <FilterTh label="Total" sortKey="total" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" filterKey="total" type="number" filter={ledgerFilters.total} onApply={setLedgerFilter} />
                            {/* Vyapar labels this "Balance/Unused": an invoice shows what's still
                                owed, a payment shows how much of it hasn't been linked yet. */}
                            <FilterTh label="Balance/Unused" sortKey="balance" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" filterKey="balance" type="number" filter={ledgerFilters.balance} onApply={setLedgerFilter} />
                            <FilterTh label="Status" sortKey="status" activeKey={sortKey} dir={sortDir} onSort={toggle} filterKey="status" type="select" options={["Paid", "Unpaid", "Cancelled", "Used", "Partially Used", "Unused"]} filter={ledgerFilters.status} onApply={setLedgerFilter} />
                          </tr>
                        </thead>
                        <tbody>
                          {/* KAN-127: a filter that matches nothing keeps the header so it can be cleared. */}
                          {sortedLedger.length === 0 && (
                            <tr>
                              <td colSpan={10} className="px-4 py-10 text-center">
                                <div className="text-sm text-gray-500">No transactions match this search, date or filter.</div>
                                <button
                                  onClick={() => {
                                    clearLedgerFilters();
                                    setLedgerSearch("");
                                  }}
                                  className="mt-3 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-600 hover:border-brand-accent hover:text-brand-accent"
                                >
                                  Clear filters
                                </button>
                              </td>
                            </tr>
                          )}
                          {sortedLedger.map((r) => {
                            const href = partyLedgerHref(r);
                            return (
                              <LinkedRow
                                key={`${r.kind}-${r.id}`}
                                href={href}
                                title={href ? `Open ${r.type} ${r.number ?? ""}`.trim() : undefined}
                                className="border-b border-gray-50 transition-colors duration-150 last:border-b-0 even:bg-gray-50/40 hover:bg-cyan-50/40"
                              >
                                <td className="px-4 py-2.5">
                                  {href ? (
                                    <Link href={href} className="font-medium text-brand-accent underline-offset-2 hover:underline">
                                      {r.type}
                                    </Link>
                                  ) : (
                                    <span className="text-gray-700">{r.type}</span>
                                  )}
                                </td>
                                <td className="px-4 py-2.5 font-mono text-xs text-gray-500">
                                  {href ? (
                                    <Link href={href} className="hover:text-brand-accent">
                                      {r.number ?? "—"}
                                    </Link>
                                  ) : (
                                    (r.number ?? "—")
                                  )}
                                </td>
                                <td className="px-4 py-2.5 text-gray-600">{r.date ?? "—"}</td>
                                <td className="px-4 py-2.5 text-right text-gray-800">{inr(r.total)}</td>
                                <td className={`px-4 py-2.5 text-right ${r.balance > 0 ? "text-rose-600" : "text-gray-400"}`}>
                                  {r.balance ? inr(r.balance) : "—"}
                                </td>
                                <td className="px-4 py-2.5">
                                  <LedgerStatus status={r.status} />
                                </td>
                              </LinkedRow>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <VyaparEmpty icon={Users} title="Select a party" hint="Pick someone on the left to see their details and ledger." />
            )}
          </div>
        )}
      </div>

      {(creating || editing) && (
        <PartyDialog
          existing={editing ?? undefined}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={(saved, again) => {
            load();
            setSelectedId(saved.id);
            if (!again) {
              setCreating(false);
              setEditing(null);
            }
          }}
        />
      )}

      {deleting && (
        <DeletePartyDialog
          party={deleting}
          onClose={() => setDeleting(null)}
          onDone={(deleted) => {
            if (deleted && selectedId === deleting.id) setSelectedId(null);
            load();
          }}
        />
      )}

      {importing && (
        <PartyImportDialog
          onClose={() => setImporting(false)}
          onImported={() => {
            setImporting(false);
            load();
          }}
        />
      )}

      {exporting && (
        <ExportDialog
          title="parties"
          filename="all-parties"
          rows={parties}
          columns={partyExportColumns}
          onClose={() => setExporting(false)}
        />
      )}
    </VyaparShell>
  );
}

/**
 * Vyapar's three round buttons on the party card: SMS, WhatsApp, Call.
 *
 * Each opens the relevant app with a pre-addressed, empty message — nothing is ever sent from
 * here. Greyed out when the party has no phone number on file.
 */
function ContactActions({ phone, name }: { phone: string | null; name: string }) {
  // wa.me needs bare digits; India numbers are stored locally, so default to +91 when there's no
  // country code already.
  const digits = (phone ?? "").replace(/\D/g, "");
  const wa = digits.length === 10 ? `91${digits}` : digits;

  if (!digits) {
    return (
      <span className="text-[11px] text-gray-300" title="No phone number on file">
        No phone number
      </span>
    );
  }

  const btn =
    "flex h-8 w-8 items-center justify-center rounded-full transition-all duration-150 active:scale-90";
  return (
    <div className="flex items-center gap-1.5">
      <a href={`sms:${phone}`} title={`Message ${name}`} aria-label={`Message ${name}`} className={`${btn} bg-cyan-50 text-brand-accent hover:bg-cyan-100`}>
        <MessageSquare size={14} />
      </a>
      <a
        href={`https://wa.me/${wa}`}
        target="_blank"
        rel="noopener noreferrer"
        title={`WhatsApp ${name}`}
        aria-label={`WhatsApp ${name}`}
        className={`${btn} bg-emerald-50 text-emerald-600 hover:bg-emerald-100`}
      >
        <MessageCircle size={14} />
      </a>
      <a href={`tel:${phone}`} title={`Call ${name}`} aria-label={`Call ${name}`} className={`${btn} bg-indigo-50 text-indigo-600 hover:bg-indigo-100`}>
        <Phone size={14} />
      </a>
    </div>
  );
}

/**
 * Ledger status, coloured the way Vyapar colours it. Documents read Paid/Unpaid/Cancelled;
 * payments read Used / Partially Used / Unused, where "Unused" means the receipt hasn't been
 * linked to a bill yet.
 */
function LedgerStatus({ status }: { status?: string | null }) {
  if (!status) return <span className="text-gray-300">—</span>;
  const cls =
    status === "Paid" || status === "Used"
      ? "text-emerald-600"
      : status === "Partially Used"
        ? "text-amber-600"
        : status === "Cancelled"
          ? "text-gray-400 line-through"
          : "text-rose-600";
  return <span className={`text-sm font-medium ${cls}`}>{status}</span>;
}

function Meta({
  label,
  value,
  mono,
  icon: Icon,
}: {
  label: string;
  value: string | null | undefined;
  mono?: boolean;
  icon?: React.ComponentType<{ size?: number; className?: string }>;
}) {
  if (!value) return null;
  return (
    <div className="flex items-center gap-1.5">
      <span className="shrink-0 text-[11px] tracking-wide text-gray-400 uppercase">{label}</span>
      {Icon && <Icon size={12} className="shrink-0 text-gray-300" />}
      <span className={`truncate text-gray-700 ${mono ? "font-mono text-xs" : ""}`}>{value}</span>
    </div>
  );
}
