"use client";

import { useMemo, useState } from "react";
import { ContractBreakup } from "@/components/tender/TenderDetailDrawer";
import { Drawer } from "@/components/Drawer";
import { TenderFlow } from "@/components/tender/TenderFlow";
import { SHEET_SECTIONS, SheetField, SheetNav, SheetSection, TenderSheet, daysBetween, instrumentNoLabel } from "@/components/tender/TenderSheet";
import { Select } from "@/components/Select";
import { CreatableSelect } from "@/components/CreatableSelect";
import { DatePicker } from "@/components/DatePicker";
import { ScanButton } from "@/components/ScanButton";
import { filledNote, isoDate, type ScannedTender } from "@/lib/docScan";
import { useTenderStore } from "@/lib/tenderStore";
import {
  STAGE_META,
  STATUS_META,
  EMD_MODE_META,
  EMD_STATE_META,
  SECURITY_TYPE_META,
  PRIORITY_META,
  SOURCE_META,
  LOSS_REASON_META,
  type EmdMode,
  type EmdState,
  type SecurityType,
  type Tender,
  type TenderPriority,
  type TenderSource,
  type TenderStage,
  type TenderStatus,
} from "@/lib/tenderTypes";
import type { AdditionalSecurity, TenderCustomField } from "@/lib/tenderTypes";
import { additionalSecuritiesOf, additionalTypeLabel, contractCalc, dueHint, dueTone, type DueTone, parseDurationMonths, parseValidityDays, parseLooseDate, securityDueTone } from "@/lib/tenderHelpers";
import { transitionsFor } from "@/lib/tenderStateMachine";
import { Plus, Trash2 } from "lucide-react";

const STAGE_OPTIONS = (["SORTING", "RESEARCH", "APPLIED", "WON", "LOST"] as TenderStage[]).map((s) => ({
  value: s,
  label: STAGE_META[s].label,
}));
const SOURCE_OPTIONS: { value: TenderSource; label: string }[] = [
  { value: "PORTAL", label: "Portal" },
  { value: "GEM", label: "GeM" },
];
const STATUS_OPTIONS = (Object.keys(STATUS_META) as TenderStatus[]).map((s) => ({ value: s, label: STATUS_META[s].label }));
const EMD_MODE_OPTIONS = [
  { value: "", label: "—" },
  ...(Object.keys(EMD_MODE_META) as EmdMode[]).map((m) => ({ value: m, label: EMD_MODE_META[m].label })),
];
const EMD_STATE_OPTIONS = (Object.keys(EMD_STATE_META) as EmdState[]).map((s) => ({ value: s, label: EMD_STATE_META[s].label }));
const SECURITY_OPTIONS = [
  { value: "", label: "—" },
  ...(Object.keys(SECURITY_TYPE_META) as SecurityType[]).map((s) => ({ value: s, label: SECURITY_TYPE_META[s].label })),
];
const PRIORITY_OPTIONS = [
  { value: "", label: "—" },
  ...(Object.keys(PRIORITY_META) as TenderPriority[]).map((p) => ({ value: p, label: PRIORITY_META[p].label })),
];

/**
 * Class, duration and DLP were free-text boxes, and the same handful of answers were being retyped
 * (and mistyped) on every tender — which also broke the parsers that read "9 months" into
 * `durationMonths`. They are dropdowns now, seeded with what the client's own tenders actually say
 * and extendable in place, so a department with an unusual requirement isn't blocked.
 */
const CLASS_OPTIONS = [
  "AA Class",
  "A Class",
  "A Class & Above",
  "B Class",
  "B Class & Above",
  "C Class",
  "C Class & Above",
  "D Class",
  "E Class",
  "Any Class",
];
const DURATION_OPTIONS = [
  "1 month", "2 months", "3 months", "4 months", "6 months",
  "9 months", "12 months", "18 months", "24 months", "36 months",
];
const DLP_OPTIONS = [
  "3 months", "6 months", "12 months", "18 months", "24 months", "36 months", "60 months", "None",
];

/** What a department asks for on top of the primary deposit. Extendable — every body names it differently. */
const ADDITIONAL_SECURITY_OPTIONS = [
  "F.D.R.",
  "Bank Guarantee",
  "Cash / Online",
  "Performance Guarantee",
  "Additional Performance Security",
  "Retention",
];

/**
 * Whether the quoted rates carry GST, and if so how. The client first wanted a plain Yes/No, then
 * asked for Exclusive / Inclusive back: "Yes" alone doesn't say whether GST sits on top of the rate
 * or inside it, and that changes the bid. A tender saved with any other value (a plain "Yes" from
 * the earlier form, a workbook import) keeps it selectable so editing doesn't wipe it.
 */
function gstOptions(current: string | null | undefined) {
  const base = [
    { value: "", label: "—" },
    { value: "Exclusive", label: "Yes — Exclusive (GST extra on rates)" },
    { value: "Inclusive", label: "Yes — Inclusive (GST within rates)" },
    { value: "Yes", label: "Yes" },
    { value: "No", label: "No GST" },
  ];
  return current && !base.some((o) => o.value === current) ? [...base, { value: current, label: current }] : base;
}

/** Answers the client's tenders actually give for these, extendable in place from the dropdown. */
const PQ_CRITERIA_OPTIONS = [
  "As per tender document",
  "Similar work: 1 × 80% / 2 × 50% / 3 × 40% of estimate",
  "Class registration only",
  "Turnover + similar work experience",
  "Not applicable",
];
const LAB_TEST_OPTIONS = [
  "Included in rates (contractor's scope)",
  "Paid by department",
  "As per tender document",
  "Not required",
];
const PRICE_ESCALATION_OPTIONS = [
  "Not applicable",
  "Applicable as per contract clause",
  "Applicable after 12 months",
  "Fixed price",
];

/** Local calendar date, YYYY-MM-DD — "today" for Paid On must be the Indian date, not UTC's. */
function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function addDaysIso(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function instrumentNoPlaceholder(mode: EmdMode | null | undefined): string {
  if (mode === "FDR") return "FDR number";
  if (mode === "BG") return "Bank guarantee number";
  if (mode === "DD") return "Demand draft number";
  if (mode === "ONLINE") return "UTR / payment reference";
  return "FDR / BG / DD reference";
}

/** Default applied-stage status for a stage, so a directly-created WON/LOST/APPLIED tender is consistent. */
function defaultStatus(stage: TenderStage): TenderStatus | null {
  if (stage === "APPLIED") return "CURRENT_APPLIED";
  if (stage === "WON") return "WON";
  if (stage === "LOST") return "LOST";
  return null;
}

/**
 * Add or edit a tender. Everything except the stage is optional — you can jot a tender ID now and
 * fill the rest later. Pass `tender` to edit; omit to create (starting at `initialStage`).
 */
export function TenderForm({
  tender,
  initialStage = "SORTING",
  onClose,
}: {
  tender?: Tender;
  initialStage?: TenderStage;
  onClose: () => void;
}) {
  const addTender = useTenderStore((s) => s.addTender);
  const updateTender = useTenderStore((s) => s.updateTender);
  const setStage = useTenderStore((s) => s.setStage);
  const isEdit = !!tender;
  const [saveNote, setSaveNote] = useState<string | null>(null);

  const [f, setF] = useState<Partial<Tender>>(
    // Paid On starts on today for a new tender — the client's usual case — and stays editable.
    tender
      ? // The list is what gets edited; a tender saved with the single additional security opens as a one-row list.
        { ...tender, additionalSecurities: additionalSecuritiesOf(tender).map((x, i) => ({ ...x, id: x.id === "legacy" ? `as-${i}` : x.id })) }
      : {
      source: "PORTAL",
      stage: initialStage,
      status: defaultStatus(initialStage),
      emdState: "PENDING",
      emdPaidOn: todayIso(),
    },
  );

  const set = (patch: Partial<Tender>) => setF((prev) => ({ ...prev, ...patch }));

  // --- Additional securities: as many as the work order asks for ---
  const extras = f.additionalSecurities ?? [];
  const addExtra = () =>
    set({ additionalSecurities: [...extras, { id: `as-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, type: null, amount: null, dueDate: null }] });
  const patchExtra = (id: string, patch: Partial<AdditionalSecurity>) =>
    set({ additionalSecurities: extras.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const removeExtra = (id: string) => set({ additionalSecurities: extras.filter((x) => x.id !== id) });
  const num = (v: string): number | null => (v === "" ? null : Number(v));
  // The client's formula: estimate and variance decide the contract value, as in their sheet. The
  // saved breakup text is cleared because it no longer describes these figures.
  const setBid = (patch: Pick<Partial<Tender>, "estimatedCost" | "variancePct">) =>
    setF((prev) => {
      const next = { ...prev, ...patch };
      const calc = contractCalc(next.estimatedCost, next.variancePct);
      if (calc) return { ...next, contractValue: Math.round(calc.total * 100) / 100, contractBreakup: "" };
      // No variance means no bid worked out yet, so there is no contract value either (client's rule).
      return "variancePct" in patch && !patch.variancePct ? { ...next, contractValue: 0, contractBreakup: "" } : next;
    });

  // --- User-defined custom fields (add/remove freely) ---
  const customFields = f.customFields ?? [];
  const addCustomField = () =>
    set({
      customFields: [
        ...customFields,
        { id: `cf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, label: "", value: "" },
      ],
    });
  const patchCustomField = (id: string, patch: Partial<TenderCustomField>) =>
    set({ customFields: customFields.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const removeCustomField = (id: string) => set({ customFields: customFields.filter((c) => c.id !== id) });

  const stage = (f.stage ?? "SORTING") as TenderStage;
  /**
   * A new tender can start anywhere (an old one is often captured mid-flight). An existing one can
   * only stay put or take a legal step — the dropdown used to list all five stages, which let anyone
   * drag a tender from Sorting to Won and skip the bid entirely.
   */
  const stageOptions = useMemo(() => {
    if (!tender) return STAGE_OPTIONS;
    const allowed = new Set<TenderStage>([tender.stage, ...transitionsFor(tender.stage).map((t) => t.to)]);
    return STAGE_OPTIONS.filter((o) => allowed.has(o.value));
  }, [tender]);
  /** The deadline is coloured only while there is still a bid to put in. */
  const deadlineOpen = stage === "SORTING" || stage === "RESEARCH";
  const isGem = f.source === "GEM";
  const isApplied = stage === "APPLIED" || stage === "WON" || stage === "LOST";
  /**
   * Security deposit is a won-tender fact. It stays editable on a tender that already carries one,
   * so a record imported or captured before this rule cannot be made read-only and unfixable.
   */
  const hasSecurityOnFile =
    f.securityAmount != null ||
    extras.length > 0 ||
    !!f.securityType ||
    !!f.securityReleasedOn ||
    !!f.securityDueDate;
  const canEditSecurity = stage === "WON" || hasSecurityOnFile;

  async function save() {
    // Rows left completely blank are dropped. The first one is mirrored into the single
    // additional-security fields, which older readers (and the workbook export) still look at.
    const keptExtras = extras.filter((x) => x.type || x.amount != null || x.dueDate);
    const firstExtra = keptExtras[0];
    const clean: Tender = {
      ...f,
      additionalSecurities: keptExtras,
      additionalSecurityType: firstExtra?.type ?? "",
      additionalSecurityAmount: firstExtra?.amount ?? (tender?.additionalSecurityAmount != null ? 0 : null),
      additionalSecurityDueDate: firstExtra?.dueDate ?? "",
      id: tender?.id ?? `tnd-new-${Date.now()}`,
      source: (f.source ?? "PORTAL") as TenderSource,
      stage,
      tenderId: (f.tenderId ?? "").toString(),
      // Keep status coherent with the stage.
      status: isApplied ? (f.status ?? defaultStatus(stage)) : null,
      // Keep the derived fields in step with what the user typed, exactly as the importer does.
      durationMonths: parseDurationMonths(f.duration),
      validityDays: parseValidityDays(f.validity),
      preBidDate: f.preBidDate ?? parseLooseDate(f.preBidInfo),
      // Drop half-filled custom fields (no label = nothing to show).
      customFields: (f.customFields ?? [])
        .filter((c) => c.label.trim() !== "")
        .map((c) => ({ ...c, label: c.label.trim(), value: c.value.trim() })),
    } as Tender;

    if (!isEdit) {
      addTender(clean);
      onClose();
      return;
    }

    // Details save the ordinary way. A stage change is a different act — it has to clear the
    // transition rules and the approval ladder — so it goes through setStage, and if the move gets
    // parked for approval the drawer stays open long enough to say so.
    updateTender(clean.id, clean);
    if (stage !== tender!.stage) {
      const message = await setStage(clean.id, stage, clean.status ?? null);
      if (message) {
        setSaveNote(message);
        return;
      }
    }
    onClose();
  }

  /**
   * Read a notice inviting tender, a portal summary page or a GeM bid document into the form.
   * Only empty fields are filled, so re-scanning an edited tender never overwrites what was keyed.
   * Nothing is saved until the user presses Add / Save.
   */
  function applyNotice(t: ScannedTender) {
    const patch: Partial<Tender> = {};
    const labels: string[] = [];
    const empty = (v: unknown) => v == null || v === "";
    const text = (key: keyof Tender, value: string | null, label: string) => {
      if (value && empty(f[key])) {
        (patch as Record<string, unknown>)[key] = value;
        labels.push(label);
      }
    };
    const money = (key: keyof Tender, value: number | null, label: string) => {
      if (value != null && value > 0 && empty(f[key])) {
        (patch as Record<string, unknown>)[key] = value;
        labels.push(label);
      }
    };
    const date = (key: keyof Tender, value: string | null, label: string) => text(key, isoDate(value), label);

    if (!isEdit && t.source && /gem/i.test(t.source)) patch.source = "GEM";
    text("department", t.department, "department");
    text("tenderId", t.tenderId, "tender ID");
    text("nameOfWork", t.nameOfWork, "name of work");
    text("location", t.location, "location");
    text("officeAddress", t.officeAddress, "office address");
    text("classReq", t.classReq, "class");
    money("estimatedCost", t.estimatedCost, "estimated cost");
    money("fee", t.fee, "fee");
    money("emd", t.emd, "EMD");
    if (t.emdMode && empty(f.emdMode)) {
      const m = t.emdMode.toUpperCase();
      const mode: EmdMode | null = /EXEMPT/.test(m) ? "EXEMPT" : /FDR|FIXED/.test(m) ? "FDR" : /BG|GUARANTEE/.test(m) ? "BG" : /DD|DEMAND/.test(m) ? "DD" : /ONLINE|NEFT|RTGS|NET ?BANK|E-?PAY/.test(m) ? "ONLINE" : null;
      if (mode) {
        patch.emdMode = mode;
        labels.push("EMD instrument");
      }
    }
    date("deadline", t.deadline, "deadline");
    date("hardcopyDue", t.hardcopyDue, "hardcopy due");
    date("preBidDate", t.preBidDate, "pre-bid date");
    date("techOpen", t.techOpen, "technical opening");
    date("priceOpen", t.priceOpen, "price opening");
    date("openingDate", t.openingDate, "bid opening");
    text("duration", t.duration, "duration");
    text("validity", t.validity, "validity");
    text("dlp", t.dlp, "DLP");
    text("pqCriteria", t.pqCriteria, "PQ criteria");
    text("priceEscalation", t.priceEscalation, "price escalation");
    text("gemCategory", t.gemCategory, "GeM category");
    text("msmeRelaxation", t.msmeRelaxation, "MSME relaxation");
    text("experienceTurnover", t.experienceTurnover, "experience / turnover");
    if (Object.keys(patch).length) set(patch);
    return filledNote(labels, t.uncertainFields);
  }

  return (
    <Drawer title={isEdit ? "Edit Tender" : "New Tender"} onClose={onClose} onSave={save} saveLabel={isEdit ? "Save changes" : "Add tender"} width="max-w-2xl">
      <TenderSheet>
        <SheetNav sections={SHEET_SECTIONS} />
        {saveNote && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">{saveNote}</div>
        )}
        <ScanButton
          kind="TENDER"
          label="Scan tender notice with AI"
          hint="NIT, portal summary or GeM bid document (PDF)"
          onResult={applyNotice}
        />
        {/* Where the tender's own page shows its chips, title and department, this shows the same
            three — editable. */}
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Chip className={SOURCE_META[(f.source ?? "PORTAL") as TenderSource].chip}>{SOURCE_META[(f.source ?? "PORTAL") as TenderSource].label}</Chip>
            <Chip className={STAGE_META[stage].chip}>{STAGE_META[stage].label}</Chip>
            {isApplied && f.status && <Chip className={STATUS_META[f.status].chip}>{STATUS_META[f.status].label}</Chip>}
            {f.priority && <Chip className={PRIORITY_META[f.priority].chip}>{PRIORITY_META[f.priority].label} priority</Chip>}
          </div>
          <textarea
            aria-label="Name of work"
            className="input mt-2 field-sizing-content min-h-[64px] resize-y text-base font-semibold text-gray-800"
            value={f.nameOfWork ?? ""}
            onChange={(e) => set({ nameOfWork: e.target.value })}
            placeholder="Name of work — scope / title of the tender"
          />
          <div className="mt-2 grid grid-cols-2 gap-x-5 gap-y-3.5 @4xl:grid-cols-4">
            <SheetField label="Department">
              <input className="input" value={f.department ?? ""} onChange={(e) => set({ department: e.target.value })} placeholder="e.g. Rajkot Municipal Corporation" />
            </SheetField>
            <SheetField label="Tender ID">
              <input className="input" value={f.tenderId ?? ""} onChange={(e) => set({ tenderId: e.target.value })} placeholder="Portal / GeM ID" />
            </SheetField>
          </div>
        </div>

        {/* Where it is in the flow — the same strip as the tender's page, with the controls under it. */}
        <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-3">
          <TenderFlow stage={stage} status={f.status} projectId={tender?.projectId} />
          <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3.5 @4xl:grid-cols-4">
            <SheetField label="Stage" required>
              <Select
                value={stage}
                onChange={(v) => set({ stage: v as TenderStage, status: defaultStatus(v as TenderStage) })}
                options={stageOptions}
              />
            </SheetField>
            {isApplied && (
              <SheetField label="Status">
                <Select value={f.status ?? defaultStatus(stage) ?? ""} onChange={(v) => set({ status: v as TenderStatus })} options={STATUS_OPTIONS} />
              </SheetField>
            )}
            <SheetField label="Source">
              <Select value={f.source ?? "PORTAL"} onChange={(v) => set({ source: v as TenderSource })} options={SOURCE_OPTIONS} />
            </SheetField>
            <SheetField label="Priority">
              <Select
                value={f.priority ?? ""}
                onChange={(v) => set({ priority: (v || null) as TenderPriority | null })}
                options={PRIORITY_OPTIONS}
              />
            </SheetField>
          </div>
          {isEdit && (
            <p className="mt-2 text-xs text-gray-500">
              Only the moves allowed from {STAGE_META[tender!.stage].label} are listed, and a move goes to your approver first.
            </p>
          )}
        </div>

        <SheetSection id="commercials" title="Commercials">
          <SheetField label="Estimated Cost">
            <input type="number" className="input" value={f.estimatedCost ?? ""} onChange={(e) => setBid({ estimatedCost: num(e.target.value) })} />
          </SheetField>
          <SheetField label="Contract Value">
            <input type="number" className="input" value={f.contractValue ?? ""} onChange={(e) => set({ contractValue: num(e.target.value), contractBreakup: "" })} />
            {/* The Variation / Tender Value / GST / TOTAL lines the tender's page shows. */}
            {(f.contractBreakup || contractCalc(f.estimatedCost, f.variancePct)) && (
              <div className="mt-1.5 text-xs text-gray-500">
                <ContractBreakup t={f as Tender} />
              </div>
            )}
          </SheetField>
          <SheetField label="Variance %">
            <input type="number" className="input" value={f.variancePct ?? ""} onChange={(e) => setBid({ variancePct: num(e.target.value) })} />
          </SheetField>
          {/* Sits under Contract Value. Used in its place once the job is completed. */}
          <SheetField label="Actual Value">
            <input type="number" className="input" value={f.actualValue ?? ""} onChange={(e) => set({ actualValue: num(e.target.value) })} placeholder="Final value of the finished job" />
          </SheetField>
          <SheetField label="Fee">
            <input type="number" className="input" value={f.fee ?? ""} onChange={(e) => set({ fee: num(e.target.value) })} />
          </SheetField>
          <SheetField label="GST">
            <Select value={f.gst ?? ""} onChange={(v) => set({ gst: v || null })} options={gstOptions(f.gst)} />
          </SheetField>
          <TextField label="Deposit Details" value={f.depositDetails} onChange={(v) => set({ depositDetails: v })} />
        </SheetSection>

        {/* EMD — instrument and payment state are separate fields, because "blocked capital" depends on both. */}
        <SheetSection id="emd" title="EMD">
          <SheetField label="Amount">
            <input type="number" className="input" value={f.emd ?? ""} onChange={(e) => set({ emd: num(e.target.value) })} />
          </SheetField>
          <SheetField label="Instrument">
            <Select value={f.emdMode ?? ""} onChange={(v) => set({ emdMode: (v || null) as EmdMode | null })} options={EMD_MODE_OPTIONS} />
          </SheetField>
          <SheetField label="State">
            <Select value={f.emdState ?? "PENDING"} onChange={(v) => set({ emdState: v as EmdState })} options={EMD_STATE_OPTIONS} />
          </SheetField>
          {f.emdMode !== "EXEMPT" ? (
            <SheetField label={instrumentNoLabel(f.emdMode)}>
              <input
                className="input"
                value={f.emdInstrumentNo ?? ""}
                onChange={(e) => set({ emdInstrumentNo: e.target.value })}
                placeholder={instrumentNoPlaceholder(f.emdMode)}
              />
            </SheetField>
          ) : (
            <div />
          )}
          <SheetField label="Paid On">
            <DatePicker
              value={f.emdPaidOn ?? ""}
              onChange={(v) => {
                // Keep the instrument's validity in days when the paid date moves: the expiry follows.
                const days = daysBetween(f.emdPaidOn, f.emdExpiry);
                set({ emdPaidOn: v, ...(v && days != null ? { emdExpiry: addDaysIso(v, days) } : {}) });
              }}
            />
          </SheetField>
          <SheetField label="Released On">
            <DatePicker value={f.emdReleasedOn ?? ""} onChange={(v) => set({ emdReleasedOn: v })} />
          </SheetField>
          {/* Expiry is keyed as a validity in days (an FDR / BG is issued "for 180 days"); the date
              is worked out from Paid On. The date stays editable for an instrument with a fixed end. */}
          <SheetField label="Validity (days)">
            <input
              type="number"
              min={0}
              className="input"
              value={daysBetween(f.emdPaidOn, f.emdExpiry) ?? ""}
              onChange={(e) => {
                const n = e.target.value === "" ? null : Math.max(0, Math.round(Number(e.target.value)));
                if (n == null) return set({ emdExpiry: null });
                set({ emdExpiry: addDaysIso(f.emdPaidOn || todayIso(), n), ...(f.emdPaidOn ? {} : { emdPaidOn: todayIso() }) });
              }}
              placeholder="e.g. 180"
            />
          </SheetField>
          <SheetField label="Expiry / Maturity">
            <DatePicker value={f.emdExpiry ?? ""} onChange={(v) => set({ emdExpiry: v })} />
            {(() => {
              const left = daysBetween(todayIso(), f.emdExpiry);
              if (left == null || f.emdState === "RELEASED" || f.emdReleasedOn) return null;
              return (
                <p className={`mt-1 text-[11px] ${left < 0 ? "text-rose-600" : left <= 15 ? "text-amber-600" : "text-gray-400"}`}>
                  {left < 0 ? `Expired ${-left} day${left === -1 ? "" : "s"} ago` : left === 0 ? "Expires today" : `${left} day${left === 1 ? "" : "s"} left`}
                </p>
              );
            })()}
          </SheetField>
        </SheetSection>

        <SheetSection
          id="security"
          title="Security Deposit"
          /**
           * Locked until the tender is won, at the client's request.
           *
           * A security deposit is only lodged against a work order — there is nothing to record
           * while a bid is still out, and figures typed in hopefully at Sorting were being read
           * later as money actually deposited. The fields unlock the moment the stage becomes Won,
           * which is also when the real numbers are known.
           */
          locked={!canEditSecurity}
          lockNote="Filled in once the tender is won — that is when a deposit is actually lodged."
        >
          <SheetField label="Type">
            <Select
              value={f.securityType ?? ""}
              onChange={(v) => set({ securityType: (v || null) as SecurityType | null })}
              options={SECURITY_OPTIONS}
              disabled={!canEditSecurity}
            />
          </SheetField>
          <SheetField label="Amount">
            <input type="number" className="input" disabled={!canEditSecurity} value={f.securityAmount ?? ""} onChange={(e) => set({ securityAmount: num(e.target.value) })} />
          </SheetField>
          <SheetField label="Due Date">
            <DatePicker value={f.securityDueDate ?? ""} onChange={(v) => set({ securityDueDate: v })} disabled={!canEditSecurity} />
            <DueNote value={f.securityDueDate} released={!!f.securityReleasedOn} />
          </SheetField>
          <SheetField label="Released On">
            <DatePicker value={f.securityReleasedOn ?? ""} onChange={(v) => set({ securityReleasedOn: v })} disabled={!canEditSecurity} />
          </SheetField>
          <SheetField label="BG Charges">
            <input type="number" className="input" disabled={!canEditSecurity} value={f.bgCharges ?? ""} onChange={(e) => set({ bgCharges: num(e.target.value) })} />
          </SheetField>
          {/* A tender can carry several additional securities — a performance guarantee and a
              retention, say — each a separate instrument with its own amount and due date. */}
          <SheetField label="Additional Security" wide>
            <div className="overflow-hidden rounded-lg border border-gray-100">
              <div className="grid grid-cols-[1fr_1fr_1fr_2rem] gap-3 bg-gray-50 px-3 py-1.5 text-[11px] text-gray-400">
                <span>Type</span>
                <span>Amount</span>
                <span>Due Date</span>
                <span />
              </div>
              {extras.map((x) => (
                <div key={x.id} className="grid grid-cols-[1fr_1fr_1fr_2rem] items-start gap-3 border-t border-gray-100 px-3 py-2">
                  {/* Free-form, unlike the primary Type: the extra security a department asks for
                      is whatever they name it — "Performance Guarantee", "Additional PBG". */}
                  <CreatableSelect
                    value={x.type ? additionalTypeLabel(x.type) : ""}
                    onChange={(v) => patchExtra(x.id, { type: v || null })}
                    masterKey="tender.additionalSecurityType"
                    builtIns={ADDITIONAL_SECURITY_OPTIONS}
                    createLabel="Add type"
                    placeholder="Type"
                    disabled={!canEditSecurity}
                  />
                  <input
                    type="number"
                    aria-label="Additional security amount"
                    className="input"
                    disabled={!canEditSecurity}
                    value={x.amount ?? ""}
                    onChange={(e) => patchExtra(x.id, { amount: num(e.target.value) })}
                  />
                  <div>
                    <DatePicker value={x.dueDate ?? ""} onChange={(v) => patchExtra(x.id, { dueDate: v })} disabled={!canEditSecurity} />
                    <DueNote value={x.dueDate} released={!!f.securityReleasedOn} />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeExtra(x.id)}
                    disabled={!canEditSecurity}
                    aria-label="Remove this additional security"
                    className="mt-1 rounded p-1.5 text-gray-300 transition-colors hover:bg-rose-50 hover:text-rose-500 disabled:pointer-events-none"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={addExtra}
                disabled={!canEditSecurity}
                className="flex w-full items-center gap-1 border-t border-gray-100 px-3 py-2 text-xs font-medium text-brand-accent transition-colors hover:bg-cyan-50 disabled:cursor-not-allowed disabled:text-gray-400 disabled:hover:bg-transparent"
              >
                <Plus size={13} /> Add additional security
              </button>
            </div>
          </SheetField>
        </SheetSection>

        <SheetSection id="schedule" title="Schedule">
          <SheetField label="Deadline">
            <DatePicker
              value={f.deadline ?? ""}
              onChange={(v) => set({ deadline: v })}
              className={deadlineOpen ? DEADLINE_FIELD_CLASS[dueTone(f.deadline)] : ""}
            />
            {deadlineOpen && dueHint(f.deadline) && (
              <p className={`mt-1 text-[11px] ${DEADLINE_HINT_CLASS[dueTone(f.deadline)]}`}>{dueHint(f.deadline)}</p>
            )}
          </SheetField>
          <SheetField label="Next Follow Up">
            <DatePicker value={f.nextFollowUp ?? ""} onChange={(v) => set({ nextFollowUp: v })} />
          </SheetField>
          {/* A date on its own never said who to call or what to ask, so the chase note lives with it. */}
          <SheetField label="Follow Up Remarks" wide>
            <textarea
              className="input resize-none"
              rows={2}
              value={f.nextFollowUpNote ?? ""}
              onChange={(e) => set({ nextFollowUpNote: e.target.value })}
              placeholder="What to chase on that date — e.g. call the EE about the corrigendum"
            />
          </SheetField>
          <SheetField label="Duration">
            <CreatableSelect
              value={f.duration ?? ""}
              onChange={(v) => set({ duration: v || null })}
              masterKey="tender.duration"
              builtIns={DURATION_OPTIONS}
              createLabel="Add duration"
              placeholder="e.g. 9 months"
            />
          </SheetField>
          <SheetField label="Validity">
            <input className="input" value={f.validity == null ? "" : String(f.validity)} onChange={(e) => set({ validity: e.target.value })} placeholder="e.g. 120 days" />
          </SheetField>
          <TextField label="Pre-bid Info" value={f.preBidInfo} onChange={(v) => set({ preBidInfo: v })} />
          <SheetField label="Pre-bid Date">
            <DatePicker value={f.preBidDate ?? ""} onChange={(v) => set({ preBidDate: v })} />
          </SheetField>
          <SheetField label="Hardcopy Due">
            <DatePicker value={f.hardcopyDue ?? ""} onChange={(v) => set({ hardcopyDue: v })} />
          </SheetField>
          <SheetField label="Tech Open">
            <DatePicker value={f.techOpen ?? ""} onChange={(v) => set({ techOpen: v })} />
          </SheetField>
          <SheetField label="Price Open">
            <DatePicker value={f.priceOpen ?? ""} onChange={(v) => set({ priceOpen: v })} />
          </SheetField>
          <SheetField label="Bid Opening">
            <DatePicker value={f.openingDate ?? ""} onChange={(v) => set({ openingDate: v })} />
          </SheetField>
          <>
            <>
              <SheetField label="Submission Date">
                <DatePicker value={f.submissionDate ?? ""} onChange={(v) => set({ submissionDate: v })} />
              </SheetField>
              <SheetField label="Due Date">
                <DatePicker value={f.dueDate ?? ""} onChange={(v) => set({ dueDate: v })} />
              </SheetField>
              <SheetField label="Date Received">
                <DatePicker value={f.dateOfReceived ?? ""} onChange={(v) => set({ dateOfReceived: v })} />
              </SheetField>
              <TextField label="Received Status" value={f.receivedStatus} onChange={(v) => set({ receivedStatus: v })} />
            </>
          </>
          <SheetField label="DLP">
            <CreatableSelect
              value={f.dlp ?? ""}
              onChange={(v) => set({ dlp: v || null })}
              masterKey="tender.dlp"
              builtIns={DLP_OPTIONS}
              createLabel="Add period"
              placeholder="Defect liability period"
            />
          </SheetField>
        </SheetSection>

        <SheetSection id="eligibility" title="Eligibility">
          <SheetField label="PQ Criteria">
            <CreatableSelect
              value={f.pqCriteria ?? ""}
              onChange={(v) => set({ pqCriteria: v || null })}
              masterKey="tender.pqCriteria"
              builtIns={PQ_CRITERIA_OPTIONS}
              createLabel="Add criteria"
              placeholder="Pick or add the PQ criteria"
            />
          </SheetField>
          <SheetField label="Class">
            <CreatableSelect
              value={f.classReq ?? ""}
              onChange={(v) => set({ classReq: v || null })}
              masterKey="tender.class"
              builtIns={CLASS_OPTIONS}
              createLabel="Add class"
              placeholder="e.g. B Class & Above"
            />
          </SheetField>
          <SheetField label="Lab Test">
            <CreatableSelect
              value={f.labTest ?? ""}
              onChange={(v) => set({ labTest: v || null })}
              masterKey="tender.labTest"
              builtIns={LAB_TEST_OPTIONS}
              createLabel="Add option"
              placeholder="—"
            />
          </SheetField>
          <SheetField label="Price Escalation">
            <CreatableSelect
              value={f.priceEscalation ?? ""}
              onChange={(v) => set({ priceEscalation: v || null })}
              masterKey="tender.priceEscalation"
              builtIns={PRICE_ESCALATION_OPTIONS}
              createLabel="Add option"
              placeholder="—"
            />
          </SheetField>
          {isGem && (
            <>
              <TextField label="GeM Category" value={f.gemCategory} onChange={(v) => set({ gemCategory: v })} />
              <TextField label="MSME Relaxation" value={f.msmeRelaxation} onChange={(v) => set({ msmeRelaxation: v })} />
              <TextField label="Experience & Turnover" value={f.experienceTurnover} onChange={(v) => set({ experienceTurnover: v })} />
              <TextField label="Eligibility Status" value={f.eligibilityStatus} onChange={(v) => set({ eligibilityStatus: v })} />
            </>
          )}
        </SheetSection>

        <SheetSection id="bid" title="Bid / Award">
          <TextField label="Firm" value={f.firm} onChange={(v) => set({ firm: v })} />
          <TextField label="Price Bid Stage" value={f.priceBidStage} onChange={(v) => set({ priceBidStage: v })} />
        </SheetSection>

        {/* The loss reason itself is recorded when the tender is marked lost; the figures around it
            can be corrected here. */}
        {(stage === "LOST" || f.lossReason || f.lossReasonLabel || f.l1Bidder || f.ourRank != null) && (
          <SheetSection id="outcome" title="Outcome">
            <SheetField label="Loss Reason">
              <div className="py-2">{f.lossReasonLabel ?? (f.lossReason ? (LOSS_REASON_META[f.lossReason]?.label ?? f.lossReason) : "—")}</div>
            </SheetField>
            <SheetField label="Our Rank">
              <input type="number" min={1} className="input" value={f.ourRank ?? ""} onChange={(e) => set({ ourRank: num(e.target.value) })} placeholder="1 = L1" />
            </SheetField>
            <TextField label="L1 Bidder" value={f.l1Bidder} onChange={(v) => set({ l1Bidder: v })} />
            <SheetField label="L1 Value">
              <input type="number" className="input" value={f.l1Value ?? ""} onChange={(e) => set({ l1Value: num(e.target.value) })} />
            </SheetField>
            <SheetField label="Note" wide>
              <textarea className="input resize-none" rows={2} value={f.lossNote ?? ""} onChange={(e) => set({ lossNote: e.target.value })} />
            </SheetField>
          </SheetSection>
        )}

        <SheetSection id="location" title="Location">
          <TextField label="Location" value={f.location} onChange={(v) => set({ location: v })} wide />
          <SheetField label="Office Address" wide>
            <textarea
              aria-label="Office Address"
              className="input field-sizing-content min-h-[96px] resize-y"
              rows={4}
              maxLength={1000}
              value={f.officeAddress ?? ""}
              onChange={(e) => set({ officeAddress: e.target.value })}
            />
          </SheetField>
        </SheetSection>

        {/* User-defined custom fields — for the one-off columns no fixed schema should model. */}
        <SheetSection
          id="extra"
          title="Additional Fields"
          action={
            <button
              type="button"
              onClick={addCustomField}
              className="flex items-center gap-1 text-xs font-medium text-brand-accent hover:underline"
            >
              <Plus size={13} /> Add field
            </button>
          }
        >
          <div className="col-span-full">
          {customFields.length === 0 ? (
            <p className="text-xs text-gray-400">No extra fields. Add one for anything the form above doesn&apos;t cover.</p>
          ) : (
            <div className="space-y-2">
              {customFields.map((c) => (
                <div key={c.id} className="flex items-start gap-2">
                  <input
                    className="input w-1/3"
                    value={c.label}
                    onChange={(e) => patchCustomField(c.id, { label: e.target.value })}
                    placeholder="Field name"
                  />
                  <input
                    className="input flex-1"
                    value={c.value}
                    onChange={(e) => patchCustomField(c.id, { value: e.target.value })}
                    placeholder="Value"
                  />
                  <button
                    type="button"
                    onClick={() => removeCustomField(c.id)}
                    aria-label="Remove field"
                    className="mt-1 shrink-0 rounded p-1.5 text-gray-300 transition-colors hover:bg-rose-50 hover:text-rose-500"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        </SheetSection>

        <SheetSection id="documents" title="Documents & Notes">
          {/* KAN-140: one document per line — Enter starts a new line. */}
          <SheetField label="Stage Documents" wide>
            <textarea
              className="input min-h-[80px] resize-y"
              rows={3}
              value={f.stageDocuments ?? ""}
              onChange={(e) => set({ stageDocuments: e.target.value })}
              placeholder="One document per line"
            />
          </SheetField>
          <TextField label="Uploaded Documents" value={f.uploadedDocuments} onChange={(v) => set({ uploadedDocuments: v })} wide />
          <TextField label="View Documents (link/name)" value={f.viewDocuments} onChange={(v) => set({ viewDocuments: v })} wide />
          <TextField label="Remarks" value={f.remarks} onChange={(v) => set({ remarks: v })} wide />
        </SheetSection>
      </TenderSheet>
    </Drawer>
  );
}

/** The Deadline box in the colour of how close it is: red, orange, green. */
const DEADLINE_FIELD_CLASS: Record<DueTone, string> = {
  red: "!border-rose-300 !bg-rose-50 [&_span]:!text-rose-700 [&_svg]:!text-rose-600",
  orange: "!border-orange-300 !bg-orange-50 [&_span]:!text-orange-700 [&_svg]:!text-orange-600",
  green: "!border-emerald-300 !bg-emerald-50 [&_span]:!text-emerald-700 [&_svg]:!text-emerald-600",
  none: "",
};
const DEADLINE_HINT_CLASS: Record<DueTone, string> = {
  red: "text-rose-600",
  orange: "text-orange-600",
  green: "text-emerald-600",
  none: "",
};

/** Under a security due date: how far off it is, in the dashboard's own colours. */
function DueNote({ value, released }: { value?: string | null; released: boolean }) {
  const hint = dueHint(value);
  if (!hint || released) return null;
  const tone = securityDueTone(value);
  const text = tone === "red" ? "text-rose-600" : tone === "orange" ? "text-orange-600" : "text-emerald-600";
  return <p className={`mt-1 text-[11px] ${text}`}>{hint}</p>;
}

function Chip({ className, children }: { className: string; children: React.ReactNode }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${className}`}>{children}</span>;
}

function TextField({ label, value, onChange, wide }: { label: string; value?: string | number | null; onChange: (v: string) => void; wide?: boolean }) {
  return (
    <SheetField label={label} wide={wide}>
      <input className="input" value={value == null ? "" : String(value)} onChange={(e) => onChange(e.target.value)} />
    </SheetField>
  );
}
