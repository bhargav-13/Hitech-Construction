/**
 * Every number the Tender dashboard shows, derived from the store — nothing is stored pre-computed,
 * so an import or a single edit updates the whole dashboard live.
 *
 * The definitions here deliberately mirror the client's `Dashboard Data` sheet rather than
 * inventing our own, because they will check our figures against their workbook. Where we differ
 * on purpose (see `successRate`) the difference is surfaced in the UI, never hidden.
 */
import type { EmdMode, SecurityType, Tender, TenderBucket, LossReason } from "./tenderTypes";
import { BUCKET_ORDER, contractValueOf, isUnderReview } from "./tenderTypes";
import { additionalSecuritiesOf, additionalTypeLabel, tmonthKey, tmonthLabel, tdays } from "./tenderHelpers";

/**
 * Map a tender onto one of the client's eight reporting buckets. Their sheet separates
 * "Under Review" and "Cancelled/Retendered" from "Applied", and "Completed" from "Won" — our five
 * stages do not, so the split is derived from stage + status here.
 */
export function bucketOf(t: Tender): TenderBucket {
  if (t.stage === "SORTING") return "SHORTLISTED";
  if (t.stage === "RESEARCH") return "UNDER_RESEARCH";
  if (t.status === "RETENDERED" || t.status === "CANCELLED") return "CANCELLED_RETENDERED";
  // Lost by stage *or* by status. A tender whose status was set to Lost / Disqualified while its
  // stage still read Applied used to fall through to "Applied", and its EMD counted as blocked.
  if (t.stage === "LOST" || t.status === "LOST" || t.status === "TECH_DISQUALIFIED") return "LOST";
  if (t.status === "COMPLETED") return "COMPLETED";
  if (t.stage === "WON") return t.status === "HOLD" ? "HOLD" : "WON";
  if (isUnderReview(t.status)) return "UNDER_REVIEW";
  return "APPLIED";
}

/**
 * A tender still in Sorting or Research whose bid deadline has already gone by. Nobody closes these
 * by hand — the client's sheet simply hides them — so they drop out on their own the day after the
 * deadline. A tender with no (or an unreadable) deadline stays: we cannot tell. The dashboard, the
 * pipeline board and the Sorting / Research lists all use this one rule, so their counts agree; the
 * lists still have these tenders under "Lapsed".
 */
export function isLapsedBid(t: Tender): boolean {
  if (t.stage !== "SORTING" && t.stage !== "RESEARCH") return false;
  // Money already paid out never disappears from view, whatever the date says.
  if (t.emdState === "PAID" && !t.emdReleasedOn) return false;
  const n = tdays(t.deadline);
  return n != null && n < 0;
}

/**
 * EMD still to be arranged: a tender in Sorting or Research, not yet paid, whose bid deadline has
 * not gone by. Once the date passes there is nothing left to furnish — the client asked that these
 * stop counting (a Research tender past its date used to stay in "EMD required" for good). A
 * tender with no deadline stays: we cannot tell.
 */
export function needsEmdAhead(t: Tender): boolean {
  if (t.stage !== "SORTING" && t.stage !== "RESEARCH") return false;
  if (isEmdBlocked(t)) return false;
  const n = tdays(t.deadline);
  return n == null || n >= 0;
}

/** The tenders the dashboard works from. */
export function dashboardTenders(tenders: Tender[]): Tender[] {
  return tenders.filter((t) => !isLapsedBid(t));
}

/** The tenders the EMD register works from: a Research tender keeps its EMD row past the deadline. */
export function currentTenders(tenders: Tender[]): Tender[] {
  return tenders.filter((t) => !(t.stage === "SORTING" && isLapsedBid(t)));
}

export interface BucketRow {
  bucket: TenderBucket;
  count: number;
  estimated: number;
  contract: number;
  fee: number;
  emd: number;
}

/** Every bid still waiting for a result, whatever its status — the Applied column on the board. */
export const APPLIED_BUCKETS: TenderBucket[] = ["APPLIED", "UNDER_REVIEW"];

/** Awarded and not finished, running or on hold — the Won column on the board. */
export const WON_BUCKETS: TenderBucket[] = ["WON", "HOLD"];

/** Tenders with a result: the fee paid on them is spent for good (the "Tender expense" card). */
export const DECIDED_BUCKETS: TenderBucket[] = ["CANCELLED_RETENDERED", ...WON_BUCKETS, "COMPLETED", "LOST"];

/** The client's "STATUS WISE TENDER ESTIMATED COST & CONTRACT VALUE" table, plus fee/EMD columns. */
export function bucketRows(tenders: Tender[]): BucketRow[] {
  const blank = () => ({ count: 0, estimated: 0, contract: 0, fee: 0, emd: 0 });
  const map = new Map<TenderBucket, ReturnType<typeof blank>>(BUCKET_ORDER.map((b) => [b, blank()]));
  for (const t of tenders) {
    const row = map.get(bucketOf(t))!;
    row.count += 1;
    row.estimated += t.estimatedCost ?? 0;
    row.contract += contractValueOf(t) ?? 0;
    row.fee += t.fee ?? 0;
    row.emd += t.emd ?? 0;
  }
  return BUCKET_ORDER.map((bucket) => ({ bucket, ...map.get(bucket)! }));
}

export interface SuccessRate {
  /** Won and still in hand; completed jobs are counted on their own below. */
  won: number;
  completed: number;
  /** Everything we were awarded: won + completed. */
  awarded: number;
  lost: number;
  /** Everything bid on, excluding cancelled/retendered. The client's denominator. */
  contested: number;
  /** Awarded (won + completed) ÷ contested. */
  rate: number;
  cancelled: number;
}

/**
 * Awarded ÷ (everything bid on − cancelled/retendered). A completed job was won first, so it counts
 * as awarded — the client asked for this on 2026-12-12. Their sheet leaves completed jobs out of the
 * numerator, so its percentage is lower than ours.
 */
export function successRate(tenders: Tender[]): SuccessRate {
  let won = 0, completed = 0, lost = 0, cancelled = 0, bid = 0;
  for (const t of tenders) {
    const b = bucketOf(t);
    if (b === "SHORTLISTED" || b === "UNDER_RESEARCH") continue;
    bid += 1;
    if (WON_BUCKETS.includes(b)) won += 1;
    else if (b === "COMPLETED") completed += 1;
    else if (b === "LOST") lost += 1;
    else if (b === "CANCELLED_RETENDERED") cancelled += 1;
  }
  const contested = bid - cancelled;
  return {
    won,
    completed,
    lost,
    cancelled,
    contested,
    awarded: won + completed,
    rate: contested ? (won + completed) / contested : 0,
  };
}

/* ---------- financial exposure ---------- */

export interface Exposure {
  /**
   * Every EMD that is paid and not yet released — the headline "money blocked" figure. That
   * includes a bid we lost: until the refund is recorded the money is still out, and the client
   * asked for it to count. The lost / cancelled part of it is also reported on its own as
   * `emdRecoverable`, which is therefore a *part of* this figure, not an addition to it.
   */
  emdBlocked: number;
  emdByMode: Record<EmdMode, number>;
  /** EMD blocked on bids still awaiting an outcome (the sheet's "Locked EMD"). */
  emdLocked: number;
  /** EMD we will have to furnish on tenders still in the pipeline (the sheet's "Required EMD"). */
  emdRequired: number;
  /**
   * The part of {@link emdBlocked} sitting on a decided (lost / cancelled) tender with no recorded
   * release. The workbook never tracked refunds at all, so this is money nobody is chasing.
   */
  emdRecoverable: number;
  securityByType: Record<SecurityType, number>;
  /**
   * Keyed by the display name of whatever the tender calls its additional security — free text,
   * so this map is open rather than one entry per {@link SecurityType}.
   */
  additionalByType: Record<string, number>;
  /** Earliest due date (ISO) of the security still held, per instrument — the next one to act on. */
  securityDueByType: Partial<Record<SecurityType, string>>;
  /** The same for additional security, keyed like {@link additionalByType}. */
  additionalDueByType: Record<string, string>;
  securityBlocked: number;
  /** Cost of carrying bank guarantees — a real expense, not blocked capital. */
  bgCharges: number;
  feeSpent: number;
  feePipeline: number;
  feeByBucket: Record<TenderBucket, number>;
  /** Everything genuinely locked up: EMD + security + additional security. */
  totalBlocked: number;
}

const zeroModes = (): Record<EmdMode, number> => ({ ONLINE: 0, DD: 0, FDR: 0, BG: 0, EXEMPT: 0 });
const zeroSecurity = (): Record<SecurityType, number> => ({ FDR: 0, BG: 0, CASH: 0 });

/** An EMD counts as blocked once paid and until it is released (forfeited money is gone, not blocked). */
export const isEmdBlocked = (t: Tender): boolean => t.emdState === "PAID" && !t.emdReleasedOn;

/** Paid EMD on a tender that is already decided against us and still not refunded. */
export const isEmdRecoverable = (t: Tender): boolean => {
  const b = bucketOf(t);
  return isEmdBlocked(t) && (b === "LOST" || b === "CANCELLED_RETENDERED");
};

/** The earlier of two dates, ignoring anything that is not an ISO "yyyy-mm-dd…" date. */
function earlierIso(a: string | undefined, b: string | null | undefined): string | undefined {
  const ok = (v?: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}/.test(v);
  if (!ok(b)) return a;
  if (!ok(a)) return b.slice(0, 10);
  return b.slice(0, 10) < a ? b.slice(0, 10) : a;
}

export function exposure(tenders: Tender[]): Exposure {
  const e: Exposure = {
    emdBlocked: 0,
    emdByMode: zeroModes(),
    emdLocked: 0,
    emdRequired: 0,
    emdRecoverable: 0,
    securityByType: zeroSecurity(),
    additionalByType: {},
    securityDueByType: {},
    additionalDueByType: {},
    securityBlocked: 0,
    bgCharges: 0,
    feeSpent: 0,
    feePipeline: 0,
    feeByBucket: Object.fromEntries(BUCKET_ORDER.map((b) => [b, 0])) as Record<TenderBucket, number>,
    totalBlocked: 0,
  };

  for (const t of tenders) {
    const bucket = bucketOf(t);
    const amount = t.emd ?? 0;
    const pipeline = bucket === "SHORTLISTED" || bucket === "UNDER_RESEARCH";

    if (isEmdBlocked(t)) {
      e.emdBlocked += amount;
      if (t.emdMode) e.emdByMode[t.emdMode] += amount;
      if (isEmdRecoverable(t)) e.emdRecoverable += amount;
      else if (bucket === "UNDER_REVIEW" || bucket === "APPLIED") e.emdLocked += amount;
    } else if (needsEmdAhead(t)) {
      e.emdRequired += amount;
    }

    if (!t.securityReleasedOn) {
      if (t.securityType && t.securityAmount) {
        e.securityByType[t.securityType] += t.securityAmount;
        e.securityBlocked += t.securityAmount;
        e.securityDueByType[t.securityType] = earlierIso(e.securityDueByType[t.securityType], t.securityDueDate);
      }
      for (const extra of additionalSecuritiesOf(t)) {
        if (!extra.amount) continue;
        const key = additionalTypeLabel(extra.type);
        e.additionalByType[key] = (e.additionalByType[key] ?? 0) + extra.amount;
        e.securityBlocked += extra.amount;
        const due = earlierIso(e.additionalDueByType[key], extra.dueDate);
        if (due) e.additionalDueByType[key] = due;
      }
    }
    e.bgCharges += t.bgCharges ?? 0;

    const fee = t.fee ?? 0;
    e.feeByBucket[bucket] += fee;
    if (pipeline) e.feePipeline += fee;
    else e.feeSpent += fee;
  }

  e.totalBlocked = e.emdBlocked + e.securityBlocked;
  return e;
}

/* ---------- time series ---------- */

export interface MonthPoint {
  key: string;
  label: string;
  count: number;
  contract: number;
  estimated: number;
}

/** The sheet's "MONTHLY TENDER SUBMISSION & CONTRACT VALUE" block, gap-filled so the axis is continuous. */
export function monthlySubmissions(tenders: Tender[]): MonthPoint[] {
  const map = new Map<string, MonthPoint>();
  for (const t of tenders) {
    const key = tmonthKey(t.submissionDate);
    if (!key) continue;
    const point = map.get(key) ?? { key, label: tmonthLabel(key), count: 0, contract: 0, estimated: 0 };
    point.count += 1;
    point.contract += contractValueOf(t) ?? 0;
    point.estimated += t.estimatedCost ?? 0;
    map.set(key, point);
  }
  const keys = [...map.keys()].sort();
  if (keys.length === 0) return [];

  // Fill the empty months so the trend line does not lie about the gaps.
  const out: MonthPoint[] = [];
  const [startY, startM] = keys[0].split("-").map(Number);
  const [endY, endM] = keys[keys.length - 1].split("-").map(Number);
  for (let y = startY, m = startM; y < endY || (y === endY && m <= endM); m === 12 ? ((y += 1), (m = 1)) : (m += 1)) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.push(map.get(key) ?? { key, label: tmonthLabel(key), count: 0, contract: 0, estimated: 0 });
  }
  return out;
}

/* ---------- deadlines ---------- */

export type DeadlineKind = "deadline" | "hardcopy" | "preBid" | "techOpen" | "priceOpen" | "opening";

export interface DeadlineItem {
  tender: Tender;
  kind: DeadlineKind;
  date: string;
  days: number;
}

export const DEADLINE_KIND_LABEL: Record<DeadlineKind, string> = {
  deadline: "Bid deadline",
  hardcopy: "Hardcopy due",
  preBid: "Pre-bid meeting",
  techOpen: "Technical opening",
  priceOpen: "Price opening",
  opening: "Bid opening",
};

const LIVE_STAGES = new Set(["SORTING", "RESEARCH", "APPLIED"]);

/**
 * Every dated event on a live tender, flattened and sorted. This is the block the client's own
 * sheet tries to show and currently renders as `#N/A`.
 */
export function deadlineItems(tenders: Tender[]): DeadlineItem[] {
  const out: DeadlineItem[] = [];
  const push = (tender: Tender, kind: DeadlineKind, date?: string | null) => {
    if (!date) return;
    const days = tdays(date);
    if (days == null) return; // free-text cell, not a real date
    out.push({ tender, kind, date, days });
  };
  for (const t of tenders) {
    if (!LIVE_STAGES.has(t.stage)) continue;
    push(t, "deadline", t.deadline);
    push(t, "hardcopy", t.hardcopyDue);
    push(t, "preBid", t.preBidDate);
    push(t, "techOpen", t.techOpen);
    push(t, "priceOpen", t.priceOpen);
    push(t, "opening", t.openingDate);
  }
  return out.sort((a, b) => a.days - b.days || a.date.localeCompare(b.date));
}

/**
 * Items due from today up to `days` ahead. Anything whose date has passed drops off on its own —
 * the list is for what still needs doing, and a year of expired rows used to bury the next fortnight.
 */
export function upcomingDeadlines(tenders: Tender[], days = 14): DeadlineItem[] {
  return deadlineItems(tenders).filter((i) => i.days <= days && i.days >= 0);
}

/** The same items with each tender once — its nearest date first, the others with it (KAN-214). */
export function byTender(items: DeadlineItem[]): { tender: Tender; items: DeadlineItem[] }[] {
  const map = new Map<string, { tender: Tender; items: DeadlineItem[] }>();
  for (const i of items) {
    const row = map.get(i.tender.id);
    if (row) row.items.push(i);
    else map.set(i.tender.id, { tender: i.tender, items: [i] });
  }
  return [...map.values()];
}

/** Count of live tenders closing within `days` — drives the nav badge. */
export function dueSoonCount(tenders: Tender[], stage: Tender["stage"], days = 7): number {
  return tenders.filter((t) => {
    if (t.stage !== stage) return false;
    const n = tdays(t.deadline);
    return n != null && n <= days && n >= 0;
  }).length;
}

/* ---------- outcome analysis ---------- */

export interface LossRow {
  reason: LossReason | "UNSPECIFIED";
  count: number;
  estimated: number;
}

/** Why we lose — the question the spreadsheet cannot answer at all. */
export function lossBreakdown(tenders: Tender[]): LossRow[] {
  const map = new Map<LossReason | "UNSPECIFIED", LossRow>();
  for (const t of tenders) {
    if (t.stage !== "LOST") continue;
    const reason = t.lossReason ?? "UNSPECIFIED";
    const row = map.get(reason) ?? { reason, count: 0, estimated: 0 };
    row.count += 1;
    row.estimated += t.estimatedCost ?? 0;
    map.set(reason, row);
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

export interface CompetitorRow {
  bidder: string;
  wins: number;
  value: number;
  /** Average % by which they undercut our bid, where both numbers are known. */
  avgMarginPct: number | null;
}

/** Who keeps beating us, and by how much. Built from the L1 fields captured on a loss. */
export function competitorRows(tenders: Tender[]): CompetitorRow[] {
  const map = new Map<string, { wins: number; value: number; margins: number[] }>();
  for (const t of tenders) {
    if (!t.l1Bidder) continue;
    const row = map.get(t.l1Bidder) ?? { wins: 0, value: 0, margins: [] };
    row.wins += 1;
    row.value += t.l1Value ?? 0;
    if (t.l1Value && t.contractValue) row.margins.push(((t.contractValue - t.l1Value) / t.contractValue) * 100);
    map.set(t.l1Bidder, row);
  }
  return [...map.entries()]
    .map(([bidder, r]) => ({
      bidder,
      wins: r.wins,
      value: r.value,
      avgMarginPct: r.margins.length ? r.margins.reduce((a, b) => a + b, 0) / r.margins.length : null,
    }))
    .sort((a, b) => b.wins - a.wins || b.value - a.value);
}

export interface DeptRow {
  department: string;
  total: number;
  won: number;
  lost: number;
  value: number;
  winRate: number;
}

/** Which departments actually award us work — useful for deciding where to spend bidding effort. */
export function departmentRows(tenders: Tender[], limit = 8): DeptRow[] {
  const map = new Map<string, DeptRow>();
  for (const t of tenders) {
    const department = t.department ?? "Unknown";
    const row = map.get(department) ?? { department, total: 0, won: 0, lost: 0, value: 0, winRate: 0 };
    const b = bucketOf(t);
    if (b === "SHORTLISTED" || b === "UNDER_RESEARCH") continue;
    row.total += 1;
    if (WON_BUCKETS.includes(b) || b === "COMPLETED") {
      row.won += 1;
      row.value += contractValueOf(t) || t.estimatedCost || 0;
    }
    if (b === "LOST") row.lost += 1;
    map.set(department, row);
  }
  return [...map.values()]
    .map((r) => ({ ...r, winRate: r.won + r.lost ? r.won / (r.won + r.lost) : 0 }))
    .sort((a, b) => b.won - a.won || b.total - a.total)
    .slice(0, limit);
}
