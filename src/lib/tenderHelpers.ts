import { inr } from "./format";
import type { AdditionalSecurity, DocPair, EmdMode, EmdState, SecurityType, Tender, TenderDocuments, TenderMilestones, TenderPriority, TrackerStep } from "./tenderTypes";
import { SECURITY_TYPE_META, raLabel } from "./tenderTypes";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Render an ISO-ish date ("2026-01-27") as "27 Jan 2026". Passes through free-text dates. */
export function tdate(value?: string | null): string {
  if (!value) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})([\s\S]*)$/.exec(value);
  if (!m) return value; // some cells hold free text such as "Online"
  const [, y, mo, d, rest] = m;
  // Tech and price openings carry a time: "2025-12-04 (03:00 PM)" keeps it.
  return `${d} ${MONTHS[Number(mo) - 1] ?? mo} ${y}${rest.trim() ? ` ${rest.trim()}` : ""}`;
}

/** Money that tolerates the seed's occasional string amounts. */
export function tmoney(value?: number | null): string {
  return value == null ? "—" : inr(value);
}

/**
 * The client's CONTRACT VALUE formula: the bid is the estimate moved by the variance, plus 18% GST.
 * Nothing to show without an estimate and a non-zero variance, as in their sheet.
 */
export function contractCalc(estimated?: number | null, variancePct?: number | null) {
  if (!estimated || !variancePct) return null;
  const tenderValue = estimated * (1 + variancePct / 100);
  return { variation: (estimated * variancePct) / 100, tenderValue, gst: tenderValue * 0.18, total: tenderValue * 1.18 };
}

/**
 * The additional securities on a tender. The list when the tender has one; otherwise the single
 * legacy type / amount / due date as a one-item list, so every reader handles both shapes the same.
 */
export function additionalSecuritiesOf(t: Partial<Tender>): AdditionalSecurity[] {
  if (Array.isArray(t.additionalSecurities)) return t.additionalSecurities;
  if (!t.additionalSecurityType && t.additionalSecurityAmount == null && !t.additionalSecurityDueDate) return [];
  return [
    {
      id: "legacy",
      type: t.additionalSecurityType ?? null,
      amount: t.additionalSecurityAmount ?? null,
      dueDate: t.additionalSecurityDueDate ?? null,
    },
  ];
}

/** "FDR" and "F.D.R." are the same instrument: the workbook stored codes, the form stores names. */
export function additionalTypeLabel(type?: string | null): string {
  if (!type) return "Additional security";
  return (SECURITY_TYPE_META as Record<string, { label: string } | undefined>)[type]?.label ?? type;
}

/** Plain text with an em-dash fallback. */
export function tval(value?: string | number | null): string {
  if (value == null || value === "") return "—";
  return String(value);
}

/* ---------- dates ---------- */

/** Today at midnight, so day-difference maths never drifts on the clock. */
export function today(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Parse an ISO-ish date string to a Date, or null for free text / empty cells. */
export function tparse(value?: string | null): Date | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** ISO yyyy-mm-dd for a Date. */
export function tiso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "2026-08" bucket key, for the monthly trend. */
export function tmonthKey(value?: string | null): string | null {
  const m = /^(\d{4})-(\d{2})/.exec(value ?? "");
  return m ? `${m[1]}-${m[2]}` : null;
}

/** "2026-08" → "Aug 2026". */
export function tmonthLabel(key: string): string {
  const [y, mo] = key.split("-");
  return `${MONTHS[Number(mo) - 1] ?? mo} ${y}`;
}

/** Whole days from today to `value`. Negative = overdue. null for unparseable/empty dates. */
export function tdays(value?: string | null): number | null {
  const d = tparse(value);
  if (!d) return null;
  return Math.round((d.getTime() - today().getTime()) / 86_400_000);
}

/** Add whole months to an ISO date, clamping the day (31 Jan + 1 month → 28/29 Feb). */
export function taddMonths(value: string, months: number): string | null {
  const d = tparse(value);
  if (!d) return null;
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return tiso(d);
}

export type DeadlineTone = "overdue" | "urgent" | "soon" | "ok" | "none";

/** Severity of a deadline, for badges: past or under 5 days red, 5–10 days orange, further out green. */
export function deadlineTone(value?: string | null): DeadlineTone {
  const n = tdays(value);
  if (n == null) return "none";
  if (n < 0) return "overdue";
  if (n < 5) return "urgent";
  if (n <= 10) return "soon";
  return "ok";
}

export const DEADLINE_TONE_CLASS: Record<DeadlineTone, string> = {
  overdue: "bg-rose-50 text-rose-700 ring-rose-600/20",
  urgent: "bg-rose-50 text-rose-700 ring-rose-600/20",
  soon: "bg-orange-50 text-orange-700 ring-orange-600/20",
  ok: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  none: "bg-gray-50 text-gray-400 ring-gray-200",
};

/** "Overdue 3d" / "2d left" / "—". */
export function deadlineLabel(value?: string | null): string {
  const n = tdays(value);
  if (n == null) return "—";
  if (n < 0) return `Overdue ${Math.abs(n)}d`;
  if (n === 0) return "Due today";
  return `${n}d left`;
}

/* ---------- follow-up ---------- */

export type FollowUpTone = "overdue" | "urgent" | "soon" | "later" | "none";

/**
 * How pressing the next follow-up is, for a colour-coded badge:
 *   overdue (past)     → red
 *   urgent  (< 5 days) → orange
 *   soon    (5–15 days)→ yellow
 *   later   (> 15 days)→ green
 */
export function followUpTone(value?: string | null): FollowUpTone {
  const n = tdays(value);
  if (n == null) return "none";
  if (n < 0) return "overdue";
  if (n < 5) return "urgent";
  if (n <= 15) return "soon";
  return "later";
}

export const FOLLOWUP_TONE_CLASS: Record<FollowUpTone, string> = {
  overdue: "bg-rose-50 text-rose-700 ring-rose-600/20",
  urgent: "bg-orange-50 text-orange-700 ring-orange-600/20",
  soon: "bg-amber-50 text-amber-700 ring-amber-600/20",
  later: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  none: "bg-gray-50 text-gray-400 ring-gray-200",
};

/**
 * How close a bid deadline is: under 5 days (or past) is red, 5–10 days is orange, anything further
 * out is green. No parsable date stays plain.
 */
export type DueTone = "red" | "orange" | "green" | "none";

export function dueTone(value?: string | null): DueTone {
  const n = tdays(value);
  if (n == null) return "none";
  if (n < 5) return "red";
  return n <= 10 ? "orange" : "green";
}

export const DUE_TONE_CLASS: Record<DueTone, string> = {
  red: "rounded-full bg-rose-50 px-1.5 py-0.5 font-semibold text-rose-700 ring-1 ring-inset ring-rose-600/20",
  orange: "rounded-full bg-orange-50 px-1.5 py-0.5 font-semibold text-orange-700 ring-1 ring-inset ring-orange-600/20",
  green: "rounded-full bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20",
  none: "",
};

/**
 * Security / additional-security release dates (client ask): 5 days or fewer left (or past) is red,
 * 6–10 days is orange, more than 10 days is green. Every dated row gets a colour.
 */
export type SecurityDueTone = "red" | "orange" | "green" | "none";

export function securityDueTone(value?: string | null): SecurityDueTone {
  const n = tdays(value);
  if (n == null) return "none";
  if (n <= 5) return "red";
  return n <= 10 ? "orange" : "green";
}

export const SECURITY_DUE_TONE_CLASS: Record<SecurityDueTone, string> = {
  red: DUE_TONE_CLASS.red,
  orange: DUE_TONE_CLASS.orange,
  green: DUE_TONE_CLASS.green,
  none: "",
};

/** Tooltip for a deadline: "3 days left", "Due today", "Overdue by 2 days". */
export function dueHint(value?: string | null): string | undefined {
  const n = tdays(value);
  if (n == null) return undefined;
  if (n < 0) return `Overdue by ${-n} day${n === -1 ? "" : "s"}`;
  if (n === 0) return "Due today";
  return `${n} day${n === 1 ? "" : "s"} left`;
}

/** "Overdue 3d" / "Today" / "In 8d" / "—". */
export function followUpLabel(value?: string | null): string {
  const n = tdays(value);
  if (n == null) return "—";
  if (n < 0) return `Overdue ${Math.abs(n)}d`;
  if (n === 0) return "Today";
  return `In ${n}d`;
}

/* ---------- parsers (shared by the seed generator's TS side, the form and the Excel importer) ---------- */

/** "9 months" | "12 MONTHS" | "1 year" → month count. */
export function parseDurationMonths(value?: string | number | null): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const s = String(value).toLowerCase();
  const n = Number(/(\d+(?:\.\d+)?)/.exec(s)?.[1]);
  if (!Number.isFinite(n)) return null;
  if (s.includes("year")) return Math.round(n * 12);
  if (s.includes("day")) return Math.round(n / 30);
  return Math.round(n);
}

/** "120 days" | "120 DAYS" | 180 → day count. */
export function parseValidityDays(value?: string | number | null): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const s = String(value).toLowerCase();
  const n = Number(/(\d+(?:\.\d+)?)/.exec(s)?.[1]);
  if (!Number.isFinite(n)) return null;
  return s.includes("month") ? Math.round(n * 30) : Math.round(n);
}

/**
 * Split the workbook's EMD TYPE column, which conflated instrument and payment status:
 * "Done" → paid, instrument unknown; "Online"/"D.D."/"F.D.R."/"B.G." → instrument, assumed paid.
 */
export function parseEmdType(value?: string | null): { mode: EmdMode | null; state: EmdState | null } {
  const s = (value ?? "").toUpperCase().replace(/[.\s]/g, "");
  if (!s || s === "-") return { mode: null, state: null };
  if (s.includes("EXEMPT") || s.includes("NIL")) return { mode: "EXEMPT", state: "PAID" };
  if (s.includes("FDR")) return { mode: "FDR", state: "PAID" };
  if (s.includes("BG")) return { mode: "BG", state: "PAID" };
  if (s.includes("DD") || s.includes("DEMANDDRAFT")) return { mode: "DD", state: "PAID" };
  if (s.includes("ONLINE") || s.includes("NEFT") || s.includes("RTGS")) return { mode: "ONLINE", state: "PAID" };
  if (s.includes("DONE") || s.includes("PAID")) return { mode: null, state: "PAID" };
  if (s.includes("PENDING")) return { mode: null, state: "PENDING" };
  return { mode: null, state: null };
}

const SECURITY_TYPE_OF = (s: string): SecurityType | null => {
  const u = s.toUpperCase().replace(/[.\s]/g, "");
  if (u.includes("FDR")) return "FDR";
  if (u.includes("BG") || u.includes("BANKGUARANTEE")) return "BG";
  if (u.includes("CASH") || u.includes("ONLINE")) return "CASH";
  return null;
};

const amountIn = (s: string): number | null => {
  const m = /([\d,]+(?:\.\d+)?)/.exec(s.replace(/\s/g, ""));
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};

export interface ParsedSecurity {
  securityType: SecurityType | null;
  securityAmount: number | null;
  additionalSecurityType: string | null;
  additionalSecurityAmount: number | null;
  bgCharges: number | null;
}

/**
 * Pull structure out of the workbook's free-text SECURITY DETAILS blob, e.g.
 * "S.D. Type : F.D.R.\nSecurity : 97,200.00\nAdditional Security : 1,93,144\nBG Charges : 4,120".
 * Anything unrecognised is left null and the raw text stays on `securityDetails`.
 */
export function parseSecurityDetails(value?: string | null): ParsedSecurity {
  const empty: ParsedSecurity = {
    securityType: null,
    securityAmount: null,
    additionalSecurityType: null,
    additionalSecurityAmount: null,
    bgCharges: null,
  };
  if (!value || value.trim() === "-" ) return empty;
  const out = { ...empty };
  // The generator flattens newlines to spaces, so split on the labels themselves.
  const parts = value.split(/(?=S\.?D\.?\s*Type|Security\s*:|Additional|B\.?G\.?\s*Charge)/i);
  for (const part of parts) {
    const p = part.trim();
    if (!p) continue;
    if (/^S\.?D\.?\s*Type/i.test(p)) out.securityType = SECURITY_TYPE_OF(p);
    else if (/^Additional/i.test(p)) {
      out.additionalSecurityType = SECURITY_TYPE_OF(p);
      out.additionalSecurityAmount = amountIn(p);
    } else if (/^B\.?G\.?\s*Charge/i.test(p)) out.bgCharges = amountIn(p);
    else if (/^Security/i.test(p)) out.securityAmount = amountIn(p);
  }
  // The sheet writes "Charges : n", once per instrument, and gives additional security no type of its own.
  const charges = [...value.matchAll(/(?<![a-z])Charges?\s*:\s*([\d,.]+)/gi)].map((m) => Number(m[1].replace(/,/g, "")));
  if (charges.length) out.bgCharges = Math.round(charges.reduce((a, b) => a + b, 0) * 100) / 100;
  if (out.additionalSecurityAmount != null && !out.additionalSecurityType) out.additionalSecurityType = out.securityType;
  return out;
}

/** Normalise the GeM sheet's PRIORITY column — which contains the typo "Meduim". */
export function parsePriority(value?: string | null): TenderPriority | null {
  const s = (value ?? "").trim().toUpperCase();
  if (!s) return null;
  if (s.startsWith("H")) return "HIGH";
  if (s.startsWith("L")) return "LOW";
  if (s.startsWith("M")) return "MEDIUM"; // covers MEDIUM and the sheet's "MEDUIM"
  return null;
}

/** Lift a date out of free text like "Pre-bid on 12-01-2026 at 11:00 AM" or "2026-01-12 (online)". */
export function parseLooseDate(value?: string | null): string | null {
  if (!value) return null;
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = /(\d{1,2})[-/](\d{1,2})[-/](\d{4})/.exec(value);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  return null;
}

/** Coerce the many number-ish shapes the workbook holds ("1,00,000", "5,000 / 2%", 5000). */
export function parseAmount(value?: string | number | null): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const first = String(value).split("/")[0].replace(/[₹,\s]/g, "");
  const n = Number(first);
  return Number.isFinite(n) ? n : null;
}

/** Where a status-tracker record stands against the current stage list. */
export interface MilestoneStatus {
  done: number;
  total: number;
  pending: number;
  /** The client's rule: a work order issued means done, even with an optional step left open. */
  complete: boolean;
  pct: number;
  /** Index of the first step still pending (the current stage); -1 once complete. */
  currentIndex: number;
  current: TrackerStep | null;
}

export function milestoneStatus(m: TenderMilestones, steps: TrackerStep[]): MilestoneStatus {
  const done = steps.filter((s) => m[s.key] === true).length;
  const total = steps.length;
  const complete = (total > 0 && done === total) || m.workOrder === true;
  const pct = complete ? 100 : total ? Math.round((done / total) * 100) : 0;
  const currentIndex = complete ? -1 : steps.findIndex((s) => m[s.key] !== true);
  return {
    done,
    total,
    pending: total - done,
    complete,
    pct,
    currentIndex,
    current: currentIndex >= 0 ? steps[currentIndex] : null,
  };
}

export interface DocumentStatus {
  /** Document types with both copies in, out of all of them. */
  done: number;
  total: number;
  billsDone: number;
  bills: number;
  /** Share of soft and hard copies ticked, running-account bills included. */
  pct: number;
  /** The furthest item with both copies in: "Work Order", "2nd RA Bill". */
  latest: string | null;
  /** Document types still missing a copy, with which one. */
  pending: { label: string; missing: string }[];
}

/**
 * How far a tender's documents are, worked out from its ticks. The workbook had this as text typed
 * into the progress cell ("31% & Work Order Issued"), which never moved when a box was ticked. The
 * sum is the workbook's own: every document type plus every running-account bill counts as one.
 */
export function documentStatus(d: TenderDocuments, steps: TrackerStep[]): DocumentStatus {
  const pairs = steps.map((s) => ({ step: s, pair: d[s.key] as DocPair | undefined }));
  const bills = d.raBills ?? [];
  const copies = (p?: DocPair) => (p?.soft ? 1 : 0) + (p?.hard ? 1 : 0);
  const both = (p?: DocPair) => copies(p) === 2;
  const total = steps.length + bills.length;
  const ticked = pairs.reduce((n, x) => n + copies(x.pair), 0) + bills.reduce((n, p) => n + copies(p), 0);

  // Running-account bills come before the final bill, as in the workbook's columns.
  const order: { label: string; done: boolean }[] = pairs.map((x) => ({ label: x.step.label, done: both(x.pair) }));
  const at = steps.findIndex((s) => s.key === "finalBill");
  order.splice(at < 0 ? order.length : at, 0, ...bills.map((p, i) => ({ label: `${raLabel(i)} RA Bill`, done: both(p) })));

  return {
    done: pairs.filter((x) => both(x.pair)).length,
    total: steps.length,
    billsDone: bills.filter(both).length,
    bills: bills.length,
    pct: total ? Math.round((ticked / (total * 2)) * 100) : 0,
    latest: order.filter((x) => x.done).pop()?.label ?? null,
    pending: pairs
      .filter((x) => !both(x.pair))
      .map((x) => ({ label: x.step.label, missing: x.pair?.soft ? "hard copy" : x.pair?.hard ? "soft copy" : "both copies" })),
  };
}

/** A progress note without the percentage the workbook froze into it: "🟠 31% & Work Order Issued" → "Work Order Issued". */
export function noteText(s?: string | null): string {
  return (s ?? "")
    .replace(/\d+(\.\d+)?\s*%/, "")
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .trim();
}
