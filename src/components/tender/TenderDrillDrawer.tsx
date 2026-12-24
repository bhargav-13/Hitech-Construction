"use client";

import Link from "next/link";
import { FolderKanban } from "lucide-react";
import { Drawer } from "@/components/Drawer";
import { useProjects } from "@/lib/useProjects";
import { bucketOf, isEmdBlocked, needsEmdAhead } from "@/lib/tenderMetrics";
import { BUCKET_META, contractValueOf } from "@/lib/tenderTypes";
import type { EmdMode, SecurityType, Tender, TenderBucket } from "@/lib/tenderTypes";
import { SECURITY_DUE_TONE_CLASS, additionalSecuritiesOf, additionalTypeLabel, dueHint, securityDueTone, tdate } from "@/lib/tenderHelpers";
import { inr } from "@/lib/format";

/** One tender behind a dashboard figure, with the part of that figure it accounts for. */
export interface DrillRow {
  tender: Tender;
  amount?: number | null;
  /** A short line under the name — the instrument, a due date, a reason. */
  note?: string | null;
  /** Shown coloured by how close it is (security deposits). */
  due?: string | null;
}

export interface Drill {
  title: string;
  subtitle?: string;
  rows: DrillRow[];
  /** Label for the amount column; omit to hide amounts (a plain list of tenders). */
  amountLabel?: string;
}

/** Which pipeline page a tender's detail drawer lives on. */
export function tenderHref(t: Tender): string {
  const page = t.stage === "SORTING" ? "sorting" : t.stage === "RESEARCH" ? "research" : "applied";
  return `/tender/${page}?open=${t.id}`;
}

/**
 * KAN-165: what a dashboard number is made of. Every card, row, bar and chip on the Tender
 * dashboard opens this with the tenders behind it — and, for money, the project each one became,
 * so "where is our security blocked" is answered by a list, not a total.
 */
export function TenderDrillDrawer({ drill, onClose }: { drill: Drill; onClose: () => void }) {
  const { projects } = useProjects();
  const projectName = (id: number | null | undefined) =>
    id == null ? null : (projects.find((p) => p.id === String(id))?.name ?? `Project #${id}`);
  const showAmount = !!drill.amountLabel;
  const total = drill.rows.reduce((s, r) => s + (r.amount ?? 0), 0);
  // Money lists open with the tender added last. A list with no amounts (the next 14 days) keeps the
  // order it was given.
  const rows = showAmount
    ? [...drill.rows].sort(
        ({ tender: a }, { tender: b }) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "") || (Number(b.id) || 0) - (Number(a.id) || 0),
      )
    : drill.rows;

  return (
    <Drawer title={drill.title} onClose={onClose} width="max-w-2xl" guardOnClose={false}>
      <div className="space-y-3">
        {drill.subtitle && <p className="text-sm text-gray-500">{drill.subtitle}</p>}
        <div className="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2 text-sm">
          <span className="text-gray-600">
            {rows.length} tender{rows.length === 1 ? "" : "s"}
          </span>
          {showAmount && <span className="font-semibold text-gray-800">{inr(total)}</span>}
        </div>
        {rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-200 py-10 text-center text-sm text-gray-400">Nothing here.</p>
        ) : (
          <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
            {rows.map(({ tender: t, amount, note, due }, i) => {
              const project = projectName(t.projectId);
              const bucket = bucketOf(t);
              return (
                <li key={`${t.id}-${i}`} className="flex items-start gap-3 px-3 py-2.5 hover:bg-gray-50">
                  <div className="min-w-0 flex-1">
                    <Link href={tenderHref(t)} className="block truncate text-sm font-medium text-gray-800 hover:text-brand-accent" title={t.nameOfWork ?? ""}>
                      {t.nameOfWork ?? "Untitled tender"}
                    </Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-gray-500">
                      <span className="inline-flex items-center gap-1">
                        <span className={`h-1.5 w-1.5 rounded-full ${BUCKET_META[bucket].bar}`} />
                        {BUCKET_META[bucket].label}
                      </span>
                      {t.department && <span>· {t.department}</span>}
                      {note && <span>· {note}</span>}
                      {due && (
                        <span className={SECURITY_DUE_TONE_CLASS[securityDueTone(due)]} title={dueHint(due)}>
                          Due {tdate(due)}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-[11px]">
                      {project ? (
                        <Link href={`/project/${t.projectId}`} className="inline-flex items-center gap-1 font-medium text-brand-accent hover:underline">
                          <FolderKanban size={11} /> {project}
                        </Link>
                      ) : (
                        <span className="text-gray-400">{t.stage === "WON" ? "Won — no project yet" : "No project"}</span>
                      )}
                    </div>
                  </div>
                  {showAmount && <span className="shrink-0 text-sm font-semibold whitespace-nowrap text-gray-800 tabular-nums">{inr(amount ?? 0)}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Drawer>
  );
}

/* ---------- the same rules `exposure()` adds up, as lists ---------- */

/** EMD paid and not yet released — on any bid, a lost one included until its refund is recorded. */
export function emdBlockedRows(tenders: Tender[], mode?: EmdMode): DrillRow[] {
  return tenders
    .filter((t) => isEmdBlocked(t) && (!mode || t.emdMode === mode))
    .map((t) => ({ tender: t, amount: t.emd ?? 0, note: t.emdMode ?? null }));
}

/** EMD still to be furnished: Sorting and Research tenders whose bid deadline has not passed. */
export function emdRequiredRows(tenders: Tender[]): DrillRow[] {
  return tenders.filter((t) => needsEmdAhead(t) && (t.emd ?? 0) > 0).map((t) => ({ tender: t, amount: t.emd ?? 0 }));
}

/**
 * Security and additional security still held. `kind` narrows to one instrument and one of the two
 * (for "additional", `type` is the display name the dashboard groups by); with neither, a tender
 * holding both shows once with the sum.
 */
export function securityRows(tenders: Tender[], type?: SecurityType | string, kind?: "security" | "additional"): DrillRow[] {
  const out: DrillRow[] = [];
  for (const t of tenders) {
    if (t.securityReleasedOn) continue;
    const main = t.securityType && t.securityAmount ? t.securityAmount : 0;
    const extras = additionalSecuritiesOf(t).filter((x) => x.amount);
    const extra = extras.reduce((s, x) => s + (x.amount ?? 0), 0);
    if (kind === "security") {
      if (main && t.securityType === type) out.push({ tender: t, amount: main, due: t.securityDueDate ?? null });
    } else if (kind === "additional") {
      for (const x of extras) {
        if (additionalTypeLabel(x.type) === type) out.push({ tender: t, amount: x.amount ?? 0, due: x.dueDate ?? null });
      }
    } else if (main + extra > 0) {
      const due = [t.securityDueDate, ...extras.map((x) => x.dueDate)].filter(Boolean).sort()[0] ?? null;
      out.push({ tender: t, amount: main + extra, due, note: extra && main ? "security + additional" : extra ? "additional" : null });
    }
  }
  return out;
}

export function bgChargeRows(tenders: Tender[]): DrillRow[] {
  return tenders.filter((t) => (t.bgCharges ?? 0) > 0).map((t) => ({ tender: t, amount: t.bgCharges ?? 0 }));
}

export function feeRows(tenders: Tender[], buckets: TenderBucket[]): DrillRow[] {
  return tenders.filter((t) => buckets.includes(bucketOf(t)) && (t.fee ?? 0) > 0).map((t) => ({ tender: t, amount: t.fee ?? 0 }));
}

/** EMD blocked + security held, one row per tender. */
export function moneyBlockedRows(tenders: Tender[]): DrillRow[] {
  const byId = new Map<string, DrillRow>();
  for (const r of [...emdBlockedRows(tenders).map((r) => ({ ...r, note: "EMD" })), ...securityRows(tenders).map((r) => ({ ...r, note: "Security" }))]) {
    const prev = byId.get(r.tender.id);
    byId.set(r.tender.id, prev ? { ...prev, amount: (prev.amount ?? 0) + (r.amount ?? 0), note: "EMD + security", due: r.due ?? prev.due } : r);
  }
  return [...byId.values()];
}

export function bucketTenderRows(tenders: Tender[], buckets: TenderBucket[], amount: "contract" | "estimated" = "estimated"): DrillRow[] {
  return tenders
    .filter((t) => buckets.includes(bucketOf(t)))
    .map((t) => ({ tender: t, amount: amount === "contract" ? (contractValueOf(t) ?? 0) : (t.estimatedCost ?? 0) }));
}
