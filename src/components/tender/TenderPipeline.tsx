"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { SortTh } from "@/components/vyapar/SortTh";
import { RowMenu, RowMenuItem, RowMenuDivider } from "@/components/RowMenu";
import { Select } from "@/components/Select";
import { DatePicker } from "@/components/DatePicker";
import { useTableSort } from "@/lib/useTableSort";
import { useTenderStore } from "@/lib/tenderStore";
import { useTenderPrefs, DENSITY_CLASS, type AppliedOutcome } from "@/lib/tenderPrefs";
import { useCompanyProfile, bidFlags, worstFlag, FLAG_TONE_CLASS } from "@/lib/tenderProfile";
import {
  STAGE_META,
  STATUS_META,
  SOURCE_META,
  PRIORITY_META,
  EMD_MODE_META,
  EMD_STATE_META,
  type Tender,
  type TenderStage,
  type TenderStatus,
  type TenderSource,
} from "@/lib/tenderTypes";
import {
  FOLLOWUP_TONE_CLASS,
  followUpLabel,
  followUpTone,
  DUE_TONE_CLASS,
  dueHint,
  dueTone,
  tdate,
  today,
  tparse,
  tmoney,
  tval,
} from "@/lib/tenderHelpers";
import { exposure } from "@/lib/tenderMetrics";
import { exportTenders } from "@/lib/tenderExcel";
import { transitionsFor } from "@/lib/tenderStateMachine";
import { TenderDetailDrawer } from "@/components/tender/TenderDetailDrawer";
import { TenderForm } from "@/components/tender/TenderForm";
import { ImportDrawer } from "@/components/tender/ImportDrawer";
import { LossReasonModal } from "@/components/tender/LossReasonModal";
import { ConfirmDialog } from "@/components/tender/ConfirmDialog";
import { useCan } from "@/lib/permissions";
import { TenderHealthChip } from "@/components/tender/TenderHealthChip";
import { HandoffDialog } from "@/components/tender/HandoffDialog";
import { type HandoffOptions } from "@/lib/projectBoqStore";
import { handoffTenderToProject } from "@/lib/tenderProjectHandoff";
import { findAnalysis, useAnalysisStore } from "@/lib/tenderAnalysisStore";
import { analysisTotals } from "@/lib/tenderAnalysisCalc";
import { TenderEmpty } from "@/components/tender/TenderShell";
import {
  ArrowRight,
  ClipboardList,
  ArrowUpRight,
  Bookmark,
  Building2,
  CheckCircle2,
  Check,
  Download,
  ExternalLink,
  FolderPlus,
  Hourglass,
  Pencil,
  Trash2,
  Plus,
  Rows3,
  Search,
  Send,
  SlidersHorizontal,
  Undo2,
  Upload,
  X,
  XCircle,
} from "lucide-react";

export type PipelineVariant = "research" | "sorting" | "applied";

type Col = {
  key: string;
  label: string;
  align?: "right";
  sort: (t: Tender) => string | number | null | undefined;
  cell: (t: Tender) => React.ReactNode;
};

/**
 * The bid verdict, as a sortable column.
 *
 * <p>Sorting reads the analysis store imperatively because column definitions are module-level
 * data, not components — the cell itself subscribes properly, so the chip still updates live.
 * Un-analysed tenders sort last, which is what `null` does in useTableSort.
 */
const healthCol: Col = {
  key: "health",
  label: "Health",
  sort: (t) => {
    const a = findAnalysis(useAnalysisStore.getState().analyses, t);
    return a && a.boqLines.length > 0 ? analysisTotals(a).profitPctAtBid : null;
  },
  cell: (t) => <TenderHealthChip tender={t} showBid={false} />,
};

/**
 * A tender whose move is parked for approval still sits in its old stage, so the row says so —
 * otherwise it looks like the button did nothing, and the approver has no way to spot it here.
 */
const nameCell = (t: Tender) => (
  <span className="flex max-w-[460px] items-center gap-2">
    <span className="truncate" title={t.nameOfWork ?? ""}>
      {tval(t.nameOfWork)}
    </span>
    {t.pendingStage && (
      <span
        title={t.approval?.awaitingRoleNames ? `Waiting on ${t.approval.awaitingRoleNames}` : "Awaiting approval"}
        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ring-1 ring-inset ${
          t.canActNow ? "bg-rose-50 text-rose-700 ring-rose-600/20" : "bg-amber-50 text-amber-700 ring-amber-600/20"
        }`}
      >
        <Hourglass size={10} />
        {t.canActNow ? "Your approval" : "Pending"} → {STAGE_META[t.pendingStage].label}
      </span>
    )}
  </span>
);

/** Plain date cell — the deadline no longer carries an overdue badge; urgency lives on Next Follow Up. */
const dateCell = (value?: string | null) => <span className="whitespace-nowrap">{tdate(value)}</span>;

/**
 * Next follow-up — editable inline from the table, so a chase date can be set or changed without
 * opening the tender. The colour-coded badge (<5 red, 5–15 yellow, >15 green) sits beside it. The
 * wrapper swallows the click so picking a date doesn't also open the row's detail drawer.
 */
function FollowUpCell({ t }: { t: Tender }) {
  const updateTender = useTenderStore((s) => s.updateTender);
  const tone = followUpTone(t.nextFollowUp);
  return (
    <div className="flex items-center gap-1.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
      <DatePicker
        value={t.nextFollowUp ?? ""}
        onChange={(v) => updateTender(t.id, { nextFollowUp: v || null })}
        placeholder="Set date"
        className="py-1"
      />
      {tone !== "none" && (
        <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${FOLLOWUP_TONE_CLASS[tone]}`}>
          {followUpLabel(t.nextFollowUp)}
        </span>
      )}
    </div>
  );
}

/** A long free-text cell — one line, the whole text on hover. */
const textCell = (value: string | number | null | undefined, width = 200) => (
  <span className="block truncate" style={{ maxWidth: width }} title={value == null ? "" : String(value)}>
    {tval(value)}
  </span>
);

/** The client's folder label, opening the Drive folder when there is one. */
const docLinkCell = (t: Tender) =>
  t.viewDocumentsUrl ? (
    <a
      href={t.viewDocumentsUrl}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
      title={t.viewDocuments ?? undefined}
      className="block max-w-[180px] truncate text-brand-accent hover:underline"
    >
      {t.viewDocuments ?? "Open folder"}
    </a>
  ) : (
    textCell(t.viewDocuments, 180)
  );

/** EMD TYPE as the client's sheet has it: the instrument, plus whether it is paid/released. */
const emdTypeCell = (t: Tender) =>
  t.emdMode ? (
    <span className="whitespace-nowrap">
      {EMD_MODE_META[t.emdMode].label}
      {t.emdState && t.emdState !== "PENDING" && (
        <span className="ml-1 text-[10px] text-gray-400">· {EMD_STATE_META[t.emdState].label}</span>
      )}
    </span>
  ) : (
    tval(t.emdType)
  );

/**
 * Sorting and Research, column for column in the order of the client's own tender sheet:
 * S.No. (a fixed column, rendered first in the table), Department, Tender ID, Name of Work, Estimated Cost, Deadline, Duration, Pre-bid Info,
 * Validity, Fee, EMD, EMD Type, Office Address, Hardcopy Due, Tech Open, Price Open, PQ Criteria,
 * Class, GST, Lab Test, Price Escalation, Deposit Details, DLP, Stage Documents, View Documents,
 * Remarks. The app's own additions (Health, Priority, Next Follow Up) follow, and any column can be
 * hidden from the Columns menu.
 */
const SHEET_ORDER_COLS: Col[] = [
  { key: "department", label: "Department", sort: (t) => t.department, cell: (t) => textCell(t.department, 180) },
  { key: "tenderId", label: "Tender ID", sort: (t) => t.tenderId, cell: (t) => tval(t.tenderId) },
  { key: "nameOfWork", label: "Name of Work", sort: (t) => t.nameOfWork, cell: nameCell },
  { key: "estimatedCost", label: "Estimated Cost", align: "right", sort: (t) => t.estimatedCost, cell: (t) => tmoney(t.estimatedCost) },
  { key: "deadline", label: "Deadline", sort: (t) => t.deadline, cell: (t) => dateCell(t.deadline) },
  { key: "duration", label: "Duration", sort: (t) => t.durationMonths ?? t.duration, cell: (t) => textCell(t.duration, 110) },
  { key: "preBidInfo", label: "Pre-bid Info", sort: (t) => t.preBidDate ?? t.preBidInfo, cell: (t) => textCell(t.preBidInfo ?? (t.preBidDate ? tdate(t.preBidDate) : null), 160) },
  { key: "validity", label: "Validity", sort: (t) => t.validityDays ?? (t.validity == null ? null : String(t.validity)), cell: (t) => textCell(t.validity, 110) },
  { key: "fee", label: "Fee", align: "right", sort: (t) => t.fee, cell: (t) => tmoney(t.fee) },
  { key: "emd", label: "EMD", align: "right", sort: (t) => t.emd, cell: (t) => tmoney(t.emd) },
  { key: "emdType", label: "EMD Type", sort: (t) => t.emdMode ?? t.emdType, cell: emdTypeCell },
  { key: "officeAddress", label: "Office Address", sort: (t) => t.officeAddress, cell: (t) => textCell(t.officeAddress, 200) },
  { key: "hardcopyDue", label: "Hardcopy Due", sort: (t) => t.hardcopyDue, cell: (t) => dateCell(t.hardcopyDue) },
  { key: "techOpen", label: "Tech Open", sort: (t) => t.techOpen, cell: (t) => dateCell(t.techOpen) },
  { key: "priceOpen", label: "Price Open", sort: (t) => t.priceOpen, cell: (t) => dateCell(t.priceOpen) },
  { key: "pqCriteria", label: "PQ Criteria", sort: (t) => t.pqCriteria, cell: (t) => textCell(t.pqCriteria) },
  { key: "classReq", label: "Class", sort: (t) => t.classReq, cell: (t) => textCell(t.classReq, 140) },
  { key: "gst", label: "GST", sort: (t) => t.gst, cell: (t) => tval(t.gst) },
  { key: "labTest", label: "Lab Test", sort: (t) => t.labTest, cell: (t) => textCell(t.labTest, 160) },
  { key: "priceEscalation", label: "Price Escalation", sort: (t) => t.priceEscalation, cell: (t) => textCell(t.priceEscalation, 160) },
  { key: "depositDetails", label: "Deposit Details", sort: (t) => t.depositDetails, cell: (t) => textCell(t.depositDetails, 180) },
  { key: "dlp", label: "DLP", sort: (t) => t.dlp, cell: (t) => textCell(t.dlp, 110) },
  { key: "stageDocuments", label: "Stage Documents", sort: (t) => t.stageDocuments, cell: (t) => textCell(t.stageDocuments, 180) },
  { key: "viewDocuments", label: "View Documents", sort: (t) => t.viewDocuments, cell: docLinkCell },
  { key: "remarks", label: "Remarks", sort: (t) => t.remarks, cell: (t) => textCell(t.remarks, 220) },
  healthCol,
  {
    key: "priority",
    label: "Priority",
    sort: (t) => t.priority,
    cell: (t) =>
      t.priority ? (
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${PRIORITY_META[t.priority].chip}`}>
          {PRIORITY_META[t.priority].label}
        </span>
      ) : (
        "—"
      ),
  },
  { key: "nextFollowUp", label: "Next Follow Up", sort: (t) => t.nextFollowUp, cell: (t) => <FollowUpCell t={t} /> },
];

const COLS: Record<PipelineVariant, Col[]> = {
  research: SHEET_ORDER_COLS,
  sorting: SHEET_ORDER_COLS,
  applied: [
    { key: "department", label: "Department", sort: (t) => t.department, cell: (t) => tval(t.department) },
    { key: "tenderId", label: "Tender ID", sort: (t) => t.tenderId, cell: (t) => tval(t.tenderId) },
    { key: "nameOfWork", label: "Name of Work", sort: (t) => t.nameOfWork, cell: nameCell },
    healthCol,
    { key: "estimatedCost", label: "Est. Cost", align: "right", sort: (t) => t.estimatedCost, cell: (t) => tmoney(t.estimatedCost) },
    { key: "contractValue", label: "Contract Value", align: "right", sort: (t) => t.contractValue, cell: (t) => tmoney(t.contractValue) },
    { key: "variancePct", label: "Var %", align: "right", sort: (t) => t.variancePct, cell: (t) => (t.variancePct == null ? "—" : `${t.variancePct.toFixed(2)}%`) },
    { key: "submissionDate", label: "Submitted", sort: (t) => t.submissionDate, cell: (t) => tdate(t.submissionDate) },
    { key: "nextFollowUp", label: "Next Follow Up", sort: (t) => t.nextFollowUp, cell: (t) => <FollowUpCell t={t} /> },
    { key: "emdState", label: "EMD", sort: (t) => t.emdState, cell: (t) => <EmdCell t={t} /> },
    {
      key: "status",
      label: "Status",
      sort: (t) => t.status,
      cell: (t) =>
        t.status ? (
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_META[t.status].chip}`}>
            {t.statusLabel ?? STATUS_META[t.status].label}
          </span>
        ) : (
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${STAGE_META[t.stage].chip}`}>
            {STAGE_META[t.stage].label}
          </span>
        ),
    },
  ],
};

const VARIANT_STAGES: Record<PipelineVariant, TenderStage[]> = {
  sorting: ["SORTING"],
  research: ["RESEARCH"],
  applied: ["APPLIED", "WON", "LOST"],
};

/** New tenders created from a pipeline page start at that page's stage. */
const VARIANT_STAGE: Record<PipelineVariant, TenderStage> = {
  sorting: "SORTING",
  research: "RESEARCH",
  applied: "APPLIED",
};

const HEADING: Record<PipelineVariant, { title: string; sub: string; empty: string }> = {
  sorting: { title: "Sorting", sub: "First pass — every incoming tender is analysed and sorted here. Move promising ones to Research.", empty: "No tenders in sorting." },
  research: { title: "Research", sub: "Deep-dive on shortlisted tenders. Apply to bid, or close as lost.", empty: "No tenders in research." },
  applied: { title: "Applied", sub: "Submitted bids and their outcomes. Won tenders become projects.", empty: "No applied tenders yet." },
};

/**
 * Sorting and Research are deadline-driven; Applied is a historical record, so it sorts by date.
 * Latest deadline first, because most rows have lapsed and the live tenders must not end up last.
 */
const DEFAULT_SORT: Record<PipelineVariant, { key: string; dir: "asc" | "desc" }> = {
  sorting: { key: "deadline", dir: "desc" },
  research: { key: "deadline", dir: "desc" },
  applied: { key: "submissionDate", dir: "desc" },
};

/** Past its deadline with no decision recorded. A tender with no date is treated as live. */
const isLapsed = (t: Tender) => {
  const d = tparse(t.deadline);
  return d != null && d < today();
};

export function TenderPipeline({ variant }: { variant: PipelineVariant }) {
  const params = useSearchParams();
  const router = useRouter();
  const tenders = useTenderStore((s) => s.tenders);
  const setStage = useTenderStore((s) => s.setStage);
  const setStatus = useTenderStore((s) => s.setStatus);
  const setStageBulk = useTenderStore((s) => s.setStageBulk);
  const lastUndo = useTenderStore((s) => s.lastUndo);
  const removeTender = useTenderStore((s) => s.removeTender);
  // Deleting a tender wipes its whole history, so it follows Roles & Access → Tenders → Delete
  // (KAN-82: the role had Delete ticked but the menu only ever showed for Super Admin).
  const can = useCan();
  const canDelete = can("TENDER_TENDERS:DELETE");
  const [deletePrompt, setDeletePrompt] = useState<Tender | null>(null);
  const undo = useTenderStore((s) => s.undo);
  const clearUndo = useTenderStore((s) => s.clearUndo);

  const profile = useCompanyProfile();
  const density = useTenderPrefs((s) => s.density);
  const setDensity = useTenderPrefs((s) => s.setDensity);
  const views = useTenderPrefs((s) => s.views);
  const saveView = useTenderPrefs((s) => s.saveView);
  const removeView = useTenderPrefs((s) => s.removeView);
  const pad = DENSITY_CLASS[density];

  const [source, setSource] = useState<"ALL" | TenderSource>("ALL");
  const [search, setSearch] = useState("");
  const [dept, setDept] = useState("ALL");
  const [cls, setCls] = useState("ALL");
  // Applied-only outcome filter — this is where Won and Lost tenders are isolated.
  // Sorting and Research: the client hides lapsed tenders in the sheet rather than closing them.
  // Sorting opens on the live ones: a shortlisted tender past its deadline is noise until asked for.
  const defaultLapsed: "ALL" | "LIVE" = variant === "sorting" ? "LIVE" : "ALL";
  const [lapsed, setLapsed] = useState<"ALL" | "LIVE" | "LAPSED">(() => {
    const asked = params?.get("lapsed");
    if (asked === "ALL" || asked === "LIVE" || asked === "LAPSED") return asked;
    // A deep link to one tender must find its row, lapsed or not.
    return params?.get("open") ? "ALL" : defaultLapsed;
  });
  const [outcome, setOutcome] = useState<AppliedOutcome>((params?.get("outcome") as AppliedOutcome | null) ?? "ALL");
  // The open drawer is tracked by id and resolved against the live store, so a transition made
  // inside the drawer is reflected immediately. `deepLinkDismissed` lets ?open=<id> be closed
  // without the URL re-opening it on the next render.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deepLinkDismissed, setDeepLinkDismissed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Tender | null>(null);
  const [importing, setImporting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // Set after a conversion so the toast can offer a jump straight into the new project.
  const [createdProjectId, setCreatedProjectId] = useState<number | null>(null);

  // Bulk selection. `anchor` is the last row clicked, so shift-click can select a range.
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<number | null>(null);

  // Prompts that must resolve before a mutation lands.
  const [lossPrompt, setLossPrompt] = useState<{ tender: Tender; to: TenderStage; status?: TenderStatus; label: string } | null>(null);
  const [projectPrompt, setProjectPrompt] = useState<Tender | null>(null);
  const [bulkPrompt, setBulkPrompt] = useState<{ stage: TenderStage; status?: TenderStatus; label: string } | null>(null);

  // Keyboard focus row (j/k). Kept separate from the drawer so arrowing never opens anything.
  const [focus, setFocus] = useState(-1);

  // Select the whole (stable) map, then derive — returning `?? []` straight from the selector would
  // hand back a new array each render and trip React's "getSnapshot should be cached" loop.
  const hiddenMap = useTenderPrefs((s) => s.hiddenCols);
  const hidden = useMemo(() => hiddenMap[variant] ?? [], [hiddenMap, variant]);

  const openId = params?.get("open");
  const highlightRef = useRef<HTMLTableRowElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const cols = COLS[variant];
  const stages = VARIANT_STAGES[variant];
  // Name of Work is the anchor column and can't be hidden; everything else is customisable.
  const visibleCols = useMemo(() => cols.filter((c) => c.key === "nameOfWork" || !hidden.includes(c.key)), [cols, hidden]);

  const inScope = useMemo(
    () => tenders.filter((t) => stages.includes(t.stage) && (source === "ALL" || t.source === source)),
    [tenders, stages, source],
  );
  const departments = useMemo(
    () => [...new Set(inScope.map((t) => t.department).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b)),
    [inScope],
  );
  const classes = useMemo(
    () => [...new Set(inScope.map((t) => t.classReq).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b)),
    [inScope],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inScope.filter((t) => {
      if (variant === "applied" && outcome !== "ALL" && !matchesOutcome(t, outcome)) return false;
      if (variant !== "applied" && lapsed !== "ALL" && isLapsed(t) !== (lapsed === "LAPSED")) return false;
      if (dept !== "ALL" && t.department !== dept) return false;
      if (cls !== "ALL" && t.classReq !== cls) return false;
      if (!q) return true;
      return (
        (t.nameOfWork ?? "").toLowerCase().includes(q) ||
        (t.department ?? "").toLowerCase().includes(q) ||
        (t.tenderId ?? "").toLowerCase().includes(q)
      );
    });
  }, [inScope, variant, outcome, lapsed, dept, cls, search]);

  const lapsedCount = useMemo(() => inScope.filter(isLapsed).length, [inScope]);

  const filtersActive =
    source !== "ALL" || dept !== "ALL" || cls !== "ALL" || outcome !== "ALL" || lapsed !== defaultLapsed || search.trim() !== "";
  const clearFilters = useCallback(() => {
    setSource("ALL");
    setDept("ALL");
    setCls("ALL");
    setOutcome("ALL");
    setLapsed(defaultLapsed);
    setSearch("");
  }, [defaultLapsed]);

  const accessors = useMemo(() => Object.fromEntries(cols.map((c) => [c.key, c.sort])), [cols]);
  const { sorted, sortKey, sortDir, toggle } = useTableSort<Tender>(filtered, accessors, DEFAULT_SORT[variant]);

  // Eligibility flags are only actionable while we can still decide to bid.
  const showFlags = variant === "sorting" || variant === "research";
  const blockedNow = useMemo(() => (showFlags ? exposure(tenders).emdBlocked : 0), [tenders, showFlags]);
  const flagsById = useMemo(() => {
    if (!showFlags) return new Map<string, ReturnType<typeof bidFlags>>();
    return new Map(sorted.map((t) => [t.id, bidFlags(t, profile, blockedNow)]));
  }, [sorted, profile, blockedNow, showFlags]);

  // Deep-link: ?open=<id> opens the detail drawer. Resolved rather than copied into state, so the
  // drawer always shows the live record.
  const openDrawerId = selectedId ?? (deepLinkDismissed ? null : openId ?? null);
  const selected = useMemo(
    () => (openDrawerId ? tenders.find((t) => t.id === openDrawerId) ?? null : null),
    [tenders, openDrawerId],
  );
  const closeDrawer = useCallback(() => {
    setSelectedId(null);
    setDeepLinkDismissed(true);
  }, []);

  useEffect(() => {
    if (openId) highlightRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [openId, sorted]);

  // A selection that no longer matches the filters would act invisibly on bulk apply, so bulk
  // actions work off the intersection with what is actually on screen.
  const visibleChecked = useMemo(
    () => sorted.filter((t) => checked.has(t.id)).map((t) => t.id),
    [sorted, checked],
  );

  const flash = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }, []);

  /* ---------- keyboard ---------- */
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = document.activeElement;
      const typing = el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (typing || selected || creating || editing || importing || lossPrompt || projectPrompt || bulkPrompt) return;
      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        setFocus((f) => Math.min(f + 1, sorted.length - 1));
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        setFocus((f) => Math.max(f - 1, 0));
      } else if (e.key === "Enter" && focus >= 0 && sorted[focus]) {
        e.preventDefault();
        setSelectedId(sorted[focus].id);
      } else if (e.key === "x" && focus >= 0 && sorted[focus]) {
        e.preventDefault();
        toggleChecked(sorted[focus].id, focus, false);
      } else if (e.key === "Escape") {
        setChecked(new Set());
        setFocus(-1);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sorted, focus, selected, creating, editing, importing, lossPrompt, projectPrompt, bulkPrompt]);

  /* ---------- selection ---------- */
  function toggleChecked(id: string, index: number, shift: boolean) {
    setChecked((prev) => {
      const next = new Set(prev);
      if (shift && anchor != null) {
        const [from, to] = anchor < index ? [anchor, index] : [index, anchor];
        const select = !prev.has(id);
        for (let i = from; i <= to; i += 1) {
          if (select) next.add(sorted[i].id);
          else next.delete(sorted[i].id);
        }
      } else if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setAnchor(index);
  }

  const allChecked = sorted.length > 0 && visibleChecked.length === sorted.length;
  function toggleAll() {
    setChecked(allChecked ? new Set() : new Set(sorted.map((t) => t.id)));
  }

  /* ---------- mutations ---------- */

  /** Any move into LOST asks why first — that answer is the whole point of tender analysis. */
  async function requestTransition(t: Tender, to: TenderStage, status: TenderStatus | undefined, label: string) {
    if (to === "LOST") {
      setLossPrompt({ tender: t, to, status, label });
      return;
    }
    // A move can now come back parked for approval or refused outright, so the toast reports what
    // the server actually did instead of assuming the tender moved.
    const message = status ? await setStatus(t.id, status) : await setStage(t.id, to);
    if (message) flash(message);
  }

  async function applyBulk(stage: TenderStage, status?: TenderStatus, patch?: Partial<Tender>) {
    const ids = visibleChecked;
    const message = await setStageBulk(ids, stage, status ?? null, patch);
    setChecked(new Set());
    flash(message ?? `${ids.length} tender${ids.length === 1 ? "" : "s"} moved to ${STAGE_META[stage].label}.`);
  }

  /** Hand a won tender to the Project module (shared with the pipeline board). */
  async function createProject(t: Tender, handoff: HandoffOptions | null) {
    setBusyId(t.id);
    try {
      const { message, projectId } = await handoffTenderToProject(t, handoff);
      if (projectId != null) setCreatedProjectId(projectId);
      flash(message);
    } finally {
      setBusyId(null);
      setProjectPrompt(null);
    }
  }

  const totalValue = useMemo(
    () => filtered.reduce((s, t) => s + (t.contractValue ?? t.estimatedCost ?? 0), 0),
    [filtered],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-gray-800">{HEADING[variant].title}</h1>
          <p className="text-sm text-gray-500">{HEADING[variant].sub}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="text-right text-sm text-gray-500">
            {filtered.length} tenders · <span className="font-medium text-gray-700">{tmoney(totalValue)}</span>
          </div>
          <IconButton label="Import from Excel" onClick={() => setImporting(true)} icon={Upload} />
          <IconButton
            label="Export to Excel"
            onClick={() => {
              exportTenders(sorted, `tenders-${variant}.xlsx`, HEADING[variant].title);
              flash(`Exported ${sorted.length} tenders.`);
            }}
            icon={Download}
          />
          <button
            onClick={() => setCreating(true)}
            className="flex items-center gap-1.5 rounded-lg bg-brand-accent px-3.5 py-2 text-sm font-semibold text-white transition-all duration-150 hover:opacity-90 active:scale-95"
          >
            <Plus size={15} /> New Tender
          </button>
        </div>
      </div>

      {/* Saved views */}
      {views.filter((v) => v.variant === variant).length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold tracking-wide text-gray-400 uppercase">Views</span>
          {views
            .filter((v) => v.variant === variant)
            .map((v) => (
              <span key={v.id} className="group flex items-center gap-1 rounded-full bg-gray-100 py-0.5 pr-1 pl-2.5 text-xs text-gray-600">
                <button
                  onClick={() => {
                    setSource(v.source);
                    setDept(v.dept);
                    setCls(v.cls);
                    setOutcome(v.outcome);
                    setSearch(v.search);
                  }}
                  className="hover:text-brand-accent"
                >
                  {v.name}
                </button>
                <button onClick={() => removeView(v.id)} aria-label={`Delete view ${v.name}`} className="rounded-full p-0.5 text-gray-400 hover:bg-gray-200 hover:text-rose-500">
                  <X size={11} />
                </button>
              </span>
            ))}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white p-0.5">
          {(["ALL", "PORTAL", "GEM"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setSource(s)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                source === s ? "bg-cyan-50 text-brand-accent" : "text-gray-500 hover:bg-gray-50"
              }`}
            >
              {s === "ALL" ? "All" : SOURCE_META[s].label}
            </button>
          ))}
        </div>

        {variant !== "applied" && (
          <div className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white p-0.5">
            {([
              ["ALL", `All ${inScope.length}`],
              ["LIVE", `Live ${inScope.length - lapsedCount}`],
              ["LAPSED", `Lapsed ${lapsedCount}`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setLapsed(key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                  lapsed === key ? "bg-cyan-50 text-brand-accent" : "text-gray-500 hover:bg-gray-50"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {variant === "applied" && (
          <div className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white p-0.5">
            {([
              ["ALL", "All"],
              ["APPLIED", "Live"],
              ["WON", "Won"],
              ["COMPLETED", "Completed"],
              ["LOST", "Lost"],
              ["CANCELLED", "Cancelled"],
              ["RETENDERED", "Re-tendered"],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setOutcome(key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                  outcome === key ? "bg-cyan-50 text-brand-accent" : "text-gray-500 hover:bg-gray-50"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <div className="w-52">
          <Select
            value={dept}
            onChange={setDept}
            size="sm"
            options={[{ value: "ALL", label: "All departments" }, ...departments.map((d) => ({ value: d, label: d }))]}
          />
        </div>

        {classes.length > 0 && (
          <div className="w-40">
            <Select
              value={cls}
              onChange={setCls}
              size="sm"
              options={[{ value: "ALL", label: "All classes" }, ...classes.map((c) => ({ value: c, label: c }))]}
            />
          </div>
        )}

        <div className="flex min-w-[180px] flex-1 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 transition-colors duration-150 focus-within:border-cyan-500">
          <Search size={15} className="text-gray-400" />
          <input
            ref={searchRef}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name of work, department or tender ID  ( / )"
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>

        {filtersActive && (
          <>
            <button
              onClick={clearFilters}
              className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-500 transition-colors duration-150 hover:bg-gray-50"
            >
              <X size={13} /> Clear
            </button>
            <button
              onClick={() => {
                const name = window.prompt("Name this view", "My view");
                if (name) {
                  saveView({ name, variant, source, dept, cls, outcome, search, sortKey, sortDir });
                  flash(`View "${name}" saved.`);
                }
              }}
              className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-500 transition-colors duration-150 hover:bg-gray-50"
            >
              <Bookmark size={13} /> Save view
            </button>
          </>
        )}

        <button
          onClick={() => setDensity(density === "comfortable" ? "compact" : "comfortable")}
          title={density === "comfortable" ? "Switch to compact rows" : "Switch to comfortable rows"}
          className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-600 transition-colors duration-150 hover:bg-gray-50"
        >
          <Rows3 size={13} /> {density === "comfortable" ? "Comfortable" : "Compact"}
        </button>

        <ColumnsMenu variant={variant} cols={cols} hidden={hidden} />
      </div>

      {toast && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-cyan-50 px-4 py-2 text-sm text-brand-accent ring-1 ring-inset ring-cyan-600/20">
          <span>{toast}</span>
          {createdProjectId != null && createdProjectId > 0 && (
            <Link href={`/project/${createdProjectId}`} className="flex items-center gap-1 font-semibold hover:underline">
              Open project <ArrowUpRight size={13} />
            </Link>
          )}
        </div>
      )}

      {/* Undo — one misclick on "Drop" used to be unrecoverable. */}
      {lastUndo && (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-gray-800 px-4 py-2 text-sm text-white">
          <span>{lastUndo.label} applied.</span>
          <div className="flex items-center gap-3">
            <button onClick={undo} className="flex items-center gap-1 font-medium text-cyan-300 hover:underline">
              <Undo2 size={14} /> Undo
            </button>
            <button onClick={clearUndo} aria-label="Dismiss" className="text-gray-400 hover:text-white">
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Bulk selection bar */}
      {visibleChecked.length > 0 && (
        <div className="sticky top-2 z-20 flex flex-wrap items-center gap-2 rounded-lg border border-cyan-200 bg-cyan-50 px-4 py-2 shadow-sm">
          <span className="text-sm font-medium text-brand-accent">{visibleChecked.length} selected</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {variant === "sorting" && (
              <BulkButton onClick={() => applyBulk("RESEARCH")} icon={ArrowRight} label="Move to Research" />
            )}
            {variant === "research" && (
              <>
                <BulkButton onClick={() => applyBulk("SORTING")} icon={ArrowRight} label="Back to Sorting" />
                <BulkButton onClick={() => applyBulk("APPLIED", "SUBMITTED")} icon={Send} label="Mark Applied" />
              </>
            )}
            {(variant === "sorting" || variant === "research") && (
              <BulkButton
                onClick={() => setBulkPrompt({ stage: "LOST", status: "LOST", label: "Drop selected tenders" })}
                icon={XCircle}
                label="Drop"
                tone="danger"
              />
            )}
            {variant === "applied" && (
              <>
                <BulkButton onClick={() => applyBulk("WON", "WON")} icon={CheckCircle2} label="Mark Won" />
                <BulkButton
                  onClick={() => setBulkPrompt({ stage: "LOST", status: "LOST", label: "Mark selected as lost" })}
                  icon={XCircle}
                  label="Mark Lost"
                  tone="danger"
                />
              </>
            )}
            <BulkButton
              onClick={() => {
                exportTenders(sorted.filter((t) => checked.has(t.id)), "tenders-selection.xlsx");
                flash(`Exported ${visibleChecked.length} tenders.`);
              }}
              icon={Download}
              label="Export"
            />
            <button onClick={() => setChecked(new Set())} className="text-xs font-medium text-gray-500 hover:text-gray-700">
              Clear
            </button>
          </div>
        </div>
      )}

      {sorted.length === 0 ? (
        filtersActive ? (
          <TenderEmpty icon={Search} title="No tenders match these filters" hint="Clear a filter or try a different search." />
        ) : (
          <TenderEmpty
            icon={Building2}
            title={HEADING[variant].empty}
            hint="Add one manually, or import the tender workbook."
          />
        )
      ) : (
        <>
          {/* Desktop table. The box scrolls both ways itself, with a height cap: `overflow-x-auto`
              alone made it the header's scroll container without ever scrolling vertically, so the
              sticky header scrolled away with the page on a long list. Now the header stays put. */}
          <div className="hidden max-h-[calc(100dvh-15rem)] min-h-[320px] overflow-auto rounded-xl border border-gray-200 bg-white lg:block">
            <table className="w-full min-w-[900px] border-collapse text-sm">
              {/* Solid cell backgrounds and a bottom shadow so rows never show through or run under it. */}
              <thead className="sticky top-0 z-10 shadow-[0_1px_0_0_rgb(229_231_235)] [&_th]:bg-gray-50">
                <tr className="border-b border-gray-100 bg-gray-50 text-left text-gray-500">
                  <th className={`w-9 ${pad.head}`}>
                    <Checkbox checked={allChecked} onChange={toggleAll} label="Select all rows" />
                  </th>
                  <th className={`w-10 ${pad.head} font-medium text-gray-400`}>S.No.</th>
                  <th className={`w-12 ${pad.head} font-medium text-gray-400`}>Src</th>
                  {showFlags && <th className={`w-8 ${pad.head}`} />}
                  {visibleCols.map((c) => (
                    <SortTh key={c.key} label={c.label} sortKey={c.key} activeKey={sortKey} dir={sortDir} onSort={toggle} align={c.align} />
                  ))}
                  <th className={`w-10 ${pad.head}`} />
                </tr>
              </thead>
              <tbody>
                {sorted.map((t, i) => {
                  const highlighted = t.id === openId;
                  const isChecked = checked.has(t.id);
                  const flags = flagsById.get(t.id) ?? [];
                  const flag = worstFlag(flags);
                  return (
                    <tr
                      key={t.id}
                      ref={highlighted ? highlightRef : undefined}
                      onClick={() => setSelectedId(t.id)}
                      className={`cursor-pointer border-b border-gray-50 transition-colors duration-150 last:border-b-0 even:bg-gray-50/40 hover:bg-cyan-50/40 ${
                        highlighted ? "bg-amber-50 ring-2 ring-inset ring-amber-300" : ""
                      } ${isChecked ? "bg-cyan-50/60" : ""} ${focus === i ? "ring-2 ring-inset ring-cyan-400" : ""}`}
                    >
                      <td className={pad.cell} onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={isChecked}
                          label={`Select ${t.nameOfWork ?? t.tenderId}`}
                          onChange={(shift) => toggleChecked(t.id, i, shift)}
                        />
                      </td>
                      {/* Position in the list as filtered and sorted — the client's sheet leads with it. */}
                      <td className={`${pad.cell} text-gray-400 tabular-nums`}>{i + 1}</td>
                      <td className={pad.cell}>
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${SOURCE_META[t.source].chip}`}>
                          {SOURCE_META[t.source].label}
                        </span>
                      </td>
                      {showFlags && (
                        <td className={pad.cell}>
                          {flag && (
                            <span
                              title={flags.map((f) => `${f.label}: ${f.detail}`).join("\n")}
                              className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ring-1 ring-inset ${FLAG_TONE_CLASS[flag.tone]}`}
                            >
                              {flags.length}
                            </span>
                          )}
                        </td>
                      )}
                      {visibleCols.map((c) => (
                        <td
                          key={c.key}
                          className={`${pad.cell} ${c.align === "right" ? "text-right" : ""} ${c.key === "nameOfWork" ? "text-gray-700" : "text-gray-600"}`}
                        >
                          {c.cell(t)}
                        </td>
                      ))}
                      <td className={`${pad.cell} text-right`} onClick={(e) => e.stopPropagation()}>
                        <RowActions
                          t={t}
                          busy={busyId === t.id}
                          showStatusList={variant === "applied"}
                          onTransition={(to, status, label) => requestTransition(t, to, status, label)}
                          onSetStatus={(s) => (s === "LOST" || s === "CANCELLED" || s === "TECH_DISQUALIFIED"
                            ? setLossPrompt({ tender: t, to: "LOST", status: s, label: STATUS_META[s].label })
                            : setStatus(t.id, s))}
                          onCreateProject={() => setProjectPrompt(t)}
                          onView={() => setSelectedId(t.id)}
                          onEdit={() => setEditing(t)}
                          onAnalyse={() => router.push(`/tender/analysis/${t.id}`)}
                          onDelete={canDelete ? () => setDeletePrompt(t) : undefined}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards — site staff open this on a phone; a 900px table is unusable there. */}
          <div className="space-y-2 lg:hidden">
            {sorted.map((t, i) => (
              <TenderCard
                key={t.id}
                t={t}
                variant={variant}
                checked={checked.has(t.id)}
                onCheck={(shift) => toggleChecked(t.id, i, shift)}
                onOpen={() => setSelectedId(t.id)}
              />
            ))}
          </div>
        </>
      )}

      {selected && (
        <TenderDetailDrawer
          tender={selected}
          onClose={closeDrawer}
          onEdit={(t) => {
            closeDrawer();
            setEditing(t);
          }}
          onRequestLoss={(t, to, status, label) => {
            closeDrawer();
            setLossPrompt({ tender: t, to, status, label });
          }}
          onRequestProject={(t) => {
            closeDrawer();
            setProjectPrompt(t);
          }}
        />
      )}
      {creating && <TenderForm initialStage={VARIANT_STAGE[variant]} onClose={() => setCreating(false)} />}
      {editing && <TenderForm tender={editing} onClose={() => setEditing(null)} />}
      {importing && <ImportDrawer onClose={() => setImporting(false)} />}

      {lossPrompt && (
        <LossReasonModal
          tender={lossPrompt.tender}
          actionLabel={lossPrompt.label}
          onCancel={() => setLossPrompt(null)}
          onConfirm={async (patch) => {
            const message = lossPrompt.status
              ? await setStatus(lossPrompt.tender.id, lossPrompt.status, patch)
              : await setStage(lossPrompt.tender.id, lossPrompt.to, null, patch);
            setLossPrompt(null);
            flash(message ?? "Outcome recorded.");
          }}
        />
      )}

      {deletePrompt && (
        <ConfirmDialog
          title="Delete tender"
          tone="danger"
          confirmLabel="Delete permanently"
          body={
            <>
              <strong>{deletePrompt.nameOfWork || `Tender ${deletePrompt.tenderId || "(no ID)"}`}</strong> and its details
              will be deleted for everyone. This can&apos;t be undone.
            </>
          }
          onCancel={() => setDeletePrompt(null)}
          onConfirm={() => {
            removeTender(deletePrompt.id);
            if (selectedId === deletePrompt.id) setSelectedId(null);
            setDeletePrompt(null);
            flash("Tender deleted.");
          }}
        />
      )}

      {bulkPrompt && (
        <ConfirmDialog
          title={bulkPrompt.label}
          tone="danger"
          confirmLabel={`Move ${visibleChecked.length} tenders`}
          body={
            <>
              {visibleChecked.length} tenders will be moved to <strong>{STAGE_META[bulkPrompt.stage].label}</strong>. Loss reasons
              are not collected in bulk — open a tender individually if you need to record why.
            </>
          }
          onCancel={() => setBulkPrompt(null)}
          onConfirm={() => {
            applyBulk(bulkPrompt.stage, bulkPrompt.status);
            setBulkPrompt(null);
          }}
        />
      )}

      {projectPrompt && (
        <HandoffDialog
          tender={projectPrompt}
          busy={busyId === projectPrompt.id}
          onCancel={() => setProjectPrompt(null)}
          onConfirm={(opts) => void createProject(projectPrompt, opts)}
        />
      )}
    </div>
  );
}

/* ---------- small pieces ---------- */

function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (shift: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => onChange(e.shiftKey)}
      className={`flex h-4 w-4 items-center justify-center rounded border transition-colors duration-150 ${
        checked ? "border-brand-accent bg-brand-accent text-white" : "border-gray-300 text-transparent hover:border-cyan-400"
      }`}
    >
      <Check size={11} />
    </button>
  );
}

function IconButton({
  label,
  onClick,
  icon: Icon,
}: {
  label: string;
  onClick: () => void;
  icon: React.ComponentType<{ size?: number }>;
}) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-600 transition-colors duration-150 hover:bg-gray-50"
    >
      <Icon size={14} />
    </button>
  );
}

function BulkButton({
  label,
  onClick,
  icon: Icon,
  tone,
}: {
  label: string;
  onClick: () => void;
  icon: React.ComponentType<{ size?: number }>;
  tone?: "danger";
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all duration-150 active:scale-95 ${
        tone === "danger"
          ? "bg-white text-rose-600 ring-1 ring-inset ring-rose-200 hover:bg-rose-50"
          : "bg-white text-brand-accent ring-1 ring-inset ring-cyan-200 hover:bg-cyan-50"
      }`}
    >
      <Icon size={13} /> {label}
    </button>
  );
}

/** EMD state at a glance — the applied list is where blocked money becomes visible. */
function EmdCell({ t }: { t: Tender }) {
  if (t.emd == null) return <span className="text-gray-400">—</span>;
  const released = !!t.emdReleasedOn;
  return (
    <div className="flex items-center gap-1.5 whitespace-nowrap">
      <span>{tmoney(t.emd)}</span>
      {t.emdState === "PAID" && !released && (
        <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-600/20">
          blocked
        </span>
      )}
      {released && (
        <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
          released
        </span>
      )}
    </div>
  );
}

function TenderCard({
  t,
  variant,
  checked,
  onCheck,
  onOpen,
}: {
  t: Tender;
  variant: PipelineVariant;
  checked: boolean;
  onCheck: (shift: boolean) => void;
  onOpen: () => void;
}) {
  const tone = followUpTone(t.nextFollowUp);
  return (
    <div className={`rounded-xl border bg-white p-3 ${checked ? "border-cyan-300 bg-cyan-50/40" : "border-gray-200"}`}>
      <div className="flex items-start gap-2">
        <div className="pt-0.5">
          <Checkbox checked={checked} onChange={onCheck} label={`Select ${t.nameOfWork ?? t.tenderId}`} />
        </div>
        <button onClick={onOpen} className="min-w-0 flex-1 text-left">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${SOURCE_META[t.source].chip}`}>
              {SOURCE_META[t.source].label}
            </span>
            {t.status && (
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset ${STATUS_META[t.status].chip}`}>
                {t.statusLabel ?? STATUS_META[t.status].label}
              </span>
            )}
            {tone !== "none" && (
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${FOLLOWUP_TONE_CLASS[tone]}`}>
                Follow up {followUpLabel(t.nextFollowUp)}
              </span>
            )}
          </div>
          <div className="mt-1 line-clamp-2 text-sm text-gray-700">{tval(t.nameOfWork)}</div>
          <div className="mt-1 text-[11px] text-gray-400">
            {tval(t.department)} · {t.tenderId || "no id"}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-gray-600">
            <span>Est. {tmoney(t.estimatedCost)}</span>
            {variant === "applied" ? <span>Contract {tmoney(t.contractValue)}</span> : <span>EMD {tmoney(t.emd)}</span>}
            {variant === "applied" ? (
              <span>Submitted {tdate(t.submissionDate)}</span>
            ) : (
              <span className={DUE_TONE_CLASS[dueTone(t.deadline)]} title={dueHint(t.deadline)}>
                Due {tdate(t.deadline)}
              </span>
            )}
          </div>
        </button>
      </div>
    </div>
  );
}

/** Column show/hide customiser. Choices persist per variant via useTenderPrefs. */
function ColumnsMenu({ variant, cols, hidden }: { variant: PipelineVariant; cols: Col[]; hidden: string[] }) {
  const [open, setOpen] = useState(false);
  const toggleCol = useTenderPrefs((s) => s.toggleCol);
  const showAll = useTenderPrefs((s) => s.showAll);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-600 transition-colors duration-150 hover:bg-gray-50"
      >
        <SlidersHorizontal size={13} /> Columns
        {hidden.length > 0 && (
          <span className="rounded-full bg-cyan-50 px-1.5 text-[10px] font-semibold text-brand-accent">{hidden.length} hidden</span>
        )}
      </button>
      {open && (
        <>
          <button aria-hidden tabIndex={-1} className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-50 mt-1 w-56 rounded-xl border border-gray-100 bg-white p-2 shadow-xl">
            <div className="flex items-center justify-between px-2 py-1">
              <span className="text-[11px] font-semibold tracking-wide text-gray-400 uppercase">Show columns</span>
              <button onClick={() => showAll(variant)} className="text-[11px] font-medium text-brand-accent hover:underline">
                Reset
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto">
              {cols.map((c) => {
                const isName = c.key === "nameOfWork";
                const shown = isName || !hidden.includes(c.key);
                return (
                  <button
                    key={c.key}
                    disabled={isName}
                    onClick={() => toggleCol(variant, c.key)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors duration-150 ${
                      isName ? "cursor-default text-gray-400" : "text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border ${
                        shown ? "border-brand-accent bg-brand-accent text-white" : "border-gray-300 text-transparent"
                      }`}
                    >
                      <Check size={11} />
                    </span>
                    {c.label}
                    {isName && <span className="ml-auto text-[10px] text-gray-300">fixed</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

const APPLIED_STATUSES: TenderStatus[] = [
  "SUBMITTED",
  "TECH_OPENED",
  "TECH_QUALIFIED",
  "TECH_DISQUALIFIED",
  "WON",
  "LOST",
  "RETENDERED",
  "CANCELLED",
  "COMPLETED",
];

/**
 * Row action menu. The forward/lost moves come straight from the state machine
 * (`transitionsFor`), so this menu always matches the tender's current stage. The Applied variant
 * additionally exposes the granular status list (Tech Opened, Qualified, …) that stays within Applied.
 */
function RowActions({
  t,
  busy,
  showStatusList,
  onTransition,
  onSetStatus,
  onCreateProject,
  onView,
  onEdit,
  onAnalyse,
  onDelete,
}: {
  t: Tender;
  busy: boolean;
  showStatusList: boolean;
  onTransition: (to: TenderStage, status: TenderStatus | undefined, label: string) => void;
  onSetStatus: (s: TenderStatus) => void;
  onCreateProject: () => void;
  onView: () => void;
  onEdit: () => void;
  onAnalyse: () => void;
  /** Only passed when the role holds TENDER_TENDERS:DELETE. */
  onDelete?: () => void;
}) {
  const transitions = transitionsFor(t.stage);
  return (
    <RowMenu align="right" buttonLabel="Tender actions">
      {(close) => (
        <>
          <RowMenuItem icon={ExternalLink} label="View details" onClick={() => { close(); onView(); }} />
          <RowMenuItem icon={Pencil} label="Edit" onClick={() => { close(); onEdit(); }} />
          <RowMenuItem
            icon={ClipboardList}
            label={findAnalysis(useAnalysisStore.getState().analyses, t) ? "Open health analysis" : "Run health analysis"}
            onClick={() => { close(); onAnalyse(); }}
          />
          <RowMenuDivider />
          {transitions.map((tr) => (
            <RowMenuItem
              key={`${tr.to}-${tr.label}`}
              icon={tr.tone === "danger" ? XCircle : tr.tone === "primary" ? Send : ArrowRight}
              label={tr.label}
              tone={tr.tone === "danger" ? "danger" : undefined}
              onClick={() => { close(); onTransition(tr.to, tr.status, tr.label); }}
            />
          ))}
          {t.stage === "WON" && t.projectId == null && (
            <RowMenuItem icon={FolderPlus} label={busy ? "Creating…" : "Create project"} onClick={() => { close(); onCreateProject(); }} />
          )}
          {showStatusList && (
            <>
              <RowMenuDivider />
              <div className="px-3 pt-1 pb-1 text-[10px] font-semibold tracking-wide text-gray-400 uppercase">Set status</div>
              {APPLIED_STATUSES.map((s) => (
                <RowMenuItem
                  key={s}
                  icon={s === "WON" || s === "COMPLETED" ? CheckCircle2 : s === "LOST" || s === "CANCELLED" || s === "TECH_DISQUALIFIED" ? XCircle : ArrowRight}
                  label={STATUS_META[s].label}
                  tone={s === "LOST" || s === "CANCELLED" || s === "TECH_DISQUALIFIED" ? "danger" : undefined}
                  onClick={() => { close(); onSetStatus(s); }}
                />
              ))}
            </>
          )}
          {onDelete && (
            <>
              <RowMenuDivider />
              <RowMenuItem icon={Trash2} label="Delete tender" tone="danger" onClick={() => { close(); onDelete(); }} />
            </>
          )}
        </>
      )}
    </RowMenu>
  );
}

/**
 * KAN-96: Completed, Cancelled and Re-tendered are closing statuses on top of Won / Lost, so the
 * Won and Lost tabs leave them out and each has its own tab.
 */
function matchesOutcome(t: Tender, outcome: AppliedOutcome): boolean {
  const closed = t.status === "COMPLETED" || t.status === "CANCELLED" || t.status === "RETENDERED";
  if (outcome === "COMPLETED" || outcome === "CANCELLED" || outcome === "RETENDERED") return t.status === outcome;
  if (outcome === "WON" || outcome === "LOST") return t.stage === outcome && !closed;
  return t.stage === outcome;
}
