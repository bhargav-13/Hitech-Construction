"use client";

import Link from "next/link";
import { Activity, FilePlus2, FileSearch, FileText, FolderKanban, ListChecks, type LucideIcon } from "lucide-react";
import { Drawer } from "@/components/Drawer";
import { useCan } from "@/lib/permissions";
import { useTenderStore } from "@/lib/tenderStore";
import { useProjects } from "@/lib/useProjects";
import { bucketOf, isEmdBlocked, needsEmdAhead } from "@/lib/tenderMetrics";
import { BUCKET_META, EMD_STATE_META, STATUS_META, contractValueOf, shownStatus } from "@/lib/tenderTypes";
import type { EmdMode, SecurityType, Tender, TenderBucket } from "@/lib/tenderTypes";
import { DUE_TONE_CLASS, SECURITY_DUE_TONE_CLASS, additionalSecuritiesOf, additionalTypeLabel, documentStatus, dueHint, dueTone, milestoneStatus, securityDueTone, tdate } from "@/lib/tenderHelpers";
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
              return <DrillItem key={`${t.id}-${i}`} t={t} amount={showAmount ? (amount ?? 0) : null} note={note} due={due} project={projectName(t.projectId)} />;
            })}
          </ul>
        )}
      </div>
    </Drawer>
  );
}

/** One tender in the list: where it stands, its figures and dates, what is still pending, and where to go next. */
function DrillItem({ t, amount, note, due, project }: { t: Tender; amount: number | null; note?: string | null; due?: string | null; project: string | null }) {
  const can = useCan();
  const documents = useTenderStore((s) => s.documents);
  const documentSteps = useTenderStore((s) => s.documentSteps);
  const hardcopy = useTenderStore((s) => s.hardcopy);
  const milestones = useTenderStore((s) => s.milestones);
  const milestoneSteps = useTenderStore((s) => s.milestoneSteps);

  const ref = t.tenderId?.trim();
  const doc = ref ? documents.find((d) => d.tenderId?.trim() === ref) : undefined;
  const track = ref ? milestones.find((m) => m.tenderId?.trim() === ref) : undefined;
  const docs = doc ? documentStatus(doc, documentSteps) : null;
  const sent = ref ? hardcopy.find((h) => h.tenderId?.trim() === ref) : undefined;
  const progress = track ? milestoneStatus(track, milestoneSteps) : null;

  const bucket = bucketOf(t);
  const status = shownStatus(t);
  const bidding = t.stage === "SORTING" || t.stage === "RESEARCH";
  // A lost or cancelled tender has nothing left to chase.
  const open = t.stage !== "LOST" && status !== "CANCELLED" && status !== "RETENDERED";
  const contract = contractValueOf(t);
  const query = encodeURIComponent(ref ?? "");

  const facts: [string, string][] = [];
  if (ref) facts.push(["Tender ID", ref]);
  if (t.estimatedCost) facts.push(["Estimated", inr(t.estimatedCost)]);
  if (contract) facts.push(["Contract", inr(contract)]);
  if (t.emd) facts.push(["EMD", `${inr(t.emd)}${t.emdState ? ` (${EMD_STATE_META[t.emdState].label})` : ""}`]);
  if (!bidding && t.submissionDate) facts.push(["Submitted", tdate(t.submissionDate)]);
  if (sent) facts.push(["Hardcopy", sent.arrived || (sent.date ? `Sent ${tdate(sent.date)}` : "Not sent")]);
  else if (open && t.hardcopyDue) facts.push(["Hardcopy due", tdate(t.hardcopyDue)]);
  if (open && t.nextFollowUp) facts.push(["Follow up", `${tdate(t.nextFollowUp)}${t.nextFollowUpNote ? ` — ${t.nextFollowUpNote}` : ""}`]);

  return (
    <li className="px-3 py-3 hover:bg-gray-50/60">
      <div className="flex items-start gap-3">
        <Link href={tenderHref(t)} className="min-w-0 flex-1 truncate text-sm font-medium text-gray-800 hover:text-brand-accent" title={t.nameOfWork ?? ""}>
          {t.nameOfWork ?? "Untitled tender"}
        </Link>
        {amount != null && <span className="shrink-0 text-sm font-semibold whitespace-nowrap text-gray-800 tabular-nums">{inr(amount)}</span>}
      </div>

      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-gray-500">
        <span className={`rounded-full px-1.5 py-0.5 font-medium ring-1 ring-inset ${status && !bidding ? STATUS_META[status].chip : BUCKET_META[bucket].chip}`}>
          {status && !bidding ? STATUS_META[status].label : BUCKET_META[bucket].label}
        </span>
        {t.pendingStage && <span className="rounded-full bg-violet-50 px-1.5 py-0.5 font-medium text-violet-700 ring-1 ring-inset ring-violet-600/20">Waiting for approval</span>}
        {bidding && t.deadline && (
          <span className={DUE_TONE_CLASS[dueTone(t.deadline)]} title={dueHint(t.deadline)}>
            Deadline {tdate(t.deadline)}
          </span>
        )}
        {due && (
          <span className={SECURITY_DUE_TONE_CLASS[securityDueTone(due)]} title={dueHint(due)}>
            Due {tdate(due)}
          </span>
        )}
        {t.department && <span>{t.department}</span>}
        {note && <span>· {note}</span>}
      </div>

      {facts.length > 0 && (
        <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px]">
          {facts.map(([k, v]) => (
            <div key={k} className="flex gap-1">
              <dt className="text-gray-400">{k}</dt>
              <dd className="font-medium text-gray-600">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      {open && progress?.current && (
        <p className="mt-1.5 text-[11px] text-gray-500">
          Next step: <span className="font-medium text-gray-700">{progress.current.label}</span> · {progress.done}/{progress.total} steps done
        </p>
      )}
      {open && docs && (
        <p className="mt-1 text-[11px]">
          {docs.pending.length === 0 ? (
            <span className="text-emerald-600">All {docs.total} documents are in</span>
          ) : (
            <span className="text-amber-700">
              {docs.pending.length} pending document{docs.pending.length === 1 ? "" : "s"}:{" "}
              <span className="text-gray-600">{docs.pending.map((p) => (p.missing === "both copies" ? p.label : `${p.label} (${p.missing})`)).join(", ")}</span>
            </span>
          )}
        </p>
      )}
      {open && !doc && (t.stage === "APPLIED" || t.stage === "WON") && <p className="mt-1 text-[11px] text-gray-400">No document record yet</p>}

      <div className="mt-2 flex flex-wrap gap-1.5">
        <RowLink href={tenderHref(t)} icon={FileSearch} label="Open tender" />
        {doc && can("TENDER_DOCUMENTS:VIEW") && <RowLink href={`/tender/documents?open=${query}`} icon={FileText} label="Documents" />}
        {open && !doc && ref && (t.stage === "APPLIED" || t.stage === "WON") && can("TENDER_DOCUMENTS:CREATE") && (
          <RowLink href={`/tender/documents?add=${t.id}`} icon={FilePlus2} label="Start documents" />
        )}
        {track && can("TENDER_TRACKER:VIEW") && <RowLink href={`/tender/tracker?open=${query}`} icon={ListChecks} label="Status tracker" />}
        {open && can("TENDER_ANALYSIS:VIEW") && <RowLink href={`/tender/analysis/${t.id}`} icon={Activity} label="Health analysis" />}
        {project && <RowLink href={`/project/${t.projectId}`} icon={FolderKanban} label={project} />}
        {!project && t.stage === "WON" && <span className="self-center text-[11px] text-gray-400">Won, no project yet</span>}
      </div>
    </li>
  );
}

function RowLink({ href, icon: Icon, label }: { href: string; icon: LucideIcon; label: string }) {
  return (
    <Link
      href={href}
      title={label}
      className="inline-flex max-w-[260px] items-center gap-1 rounded-md border border-gray-200 bg-white px-2 py-1 text-[11px] font-medium text-gray-600 transition-colors hover:border-brand-accent hover:text-brand-accent"
    >
      <Icon size={11} className="shrink-0" /> <span className="truncate">{label}</span>
    </Link>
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

/** The bank guarantees on a tender with the date each runs out (KAN-215). */
function bankGuaranteesOf(t: Tender): { label: string; date: string | null }[] {
  const out: { label: string; date: string | null }[] = [];
  if (t.emdMode === "BG") out.push({ label: "EMD BG", date: t.emdExpiry ?? null });
  if (t.securityType === "BG") out.push({ label: "Security BG", date: t.securityDueDate ?? null });
  for (const x of additionalSecuritiesOf(t)) if (x.dueDate && !/fdr|f\.d\.r|cash/i.test(x.type ?? "")) out.push({ label: additionalTypeLabel(x.type), date: x.dueDate });
  return out;
}

export function bgChargeRows(tenders: Tender[]): DrillRow[] {
  return tenders
    .filter((t) => (t.bgCharges ?? 0) > 0)
    .map((t) => {
      const bgs = bankGuaranteesOf(t);
      const dated = bgs.filter((b) => b.date).sort((a, b) => a.date!.localeCompare(b.date!));
      return {
        tender: t,
        amount: t.bgCharges ?? 0,
        due: dated[0]?.date ?? null,
        note: dated.length ? dated.map((b) => `${b.label} due ${tdate(b.date)}`).join(" · ") : "BG due date not entered",
      };
    });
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
