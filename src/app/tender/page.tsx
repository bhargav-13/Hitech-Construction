"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TenderShell } from "@/components/tender/TenderShell";
import { useTenderStore } from "@/lib/tenderStore";
import { BUCKET_META, EMD_MODE_META, LOSS_REASON_META, SECURITY_TYPE_META } from "@/lib/tenderTypes";
import type { EmdMode, SecurityType, Tender, TenderBucket } from "@/lib/tenderTypes";
import {
  DEADLINE_KIND_LABEL,
  bucketRows,
  competitorRows,
  currentTenders,
  departmentRows,
  exposure,
  isEmdRecoverable,
  lossBreakdown,
  monthlySubmissions,
  successRate,
  upcomingDeadlines,
} from "@/lib/tenderMetrics";
import { DEADLINE_TONE_CLASS, SECURITY_DUE_TONE_CLASS, deadlineLabel, deadlineTone, dueHint, securityDueTone, tdate, tmoney } from "@/lib/tenderHelpers";
import { inr, inrAxis } from "@/lib/format";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  IndianRupee,
  Landmark,
  Percent,
  ShieldCheck,
  Trophy,
  Undo2,
  Users,
} from "lucide-react";
import { FitText } from "@/components/FitText";
import {
  TenderDrillDrawer,
  bgChargeRows,
  bucketTenderRows,
  emdBlockedRows,
  emdRequiredRows,
  feeRows,
  moneyBlockedRows,
  securityRows,
  type Drill,
} from "@/components/tender/TenderDrillDrawer";
import { bucketOf } from "@/lib/tenderMetrics";
import { tmonthKey } from "@/lib/tenderHelpers";
import { useWidgetLayout, type WidgetDef } from "@/lib/dashboardWidgets";
import { CustomizeButton, DashboardWidgetGrid } from "@/components/DashboardWidgetGrid";
import { CustomizeWidgetsPanel } from "@/components/CustomizeWidgetsPanel";

/** Which pipeline screen each reporting bucket drills into. */
const BUCKET_ROUTE: Record<TenderBucket, string> = {
  SHORTLISTED: "/tender/sorting",
  UNDER_RESEARCH: "/tender/research",
  APPLIED: "/tender/applied",
  UNDER_REVIEW: "/tender/applied",
  CANCELLED_RETENDERED: "/tender/applied",
  WON: "/tender/applied?outcome=WON",
  COMPLETED: "/tender/applied?outcome=WON",
  LOST: "/tender/applied?outcome=LOST",
};

/** The Tender Dashboard's widgets, in their default order and width (Customize). */
const TENDER_WIDGETS: WidgetDef[] = [
  { id: "headline", label: "Headline numbers", span: "full" },
  { id: "success", label: "Success rate", span: "full" },
  { id: "status", label: "Status-wise value", span: "half" },
  { id: "funnel", label: "Funnel", span: "half" },
  { id: "money", label: "Money blocked", span: "full" },
  { id: "emd", label: "EMD to recover", span: "full" },
  { id: "won", label: "Won, not yet handed over", span: "full" },
  { id: "next14", label: "Next 14 days", span: "half" },
  { id: "monthly", label: "Monthly submissions", span: "half" },
  { id: "lose", label: "Why we lose", span: "third" },
  { id: "beats", label: "Who beats us", span: "third" },
  { id: "depts", label: "Departments", span: "third" },
];

export default function TenderDashboard() {
  const allTenders = useTenderStore((s) => s.tenders);
  // Shortlisted tenders past their deadline leave every figure and list below on their own.
  const tenders = useMemo(() => currentTenders(allTenders), [allTenders]);
  const lapsed = allTenders.length - tenders.length;

  const rows = useMemo(() => bucketRows(tenders), [tenders]);
  const rate = useMemo(() => successRate(tenders), [tenders]);
  const money = useMemo(() => exposure(tenders), [tenders]);
  const months = useMemo(() => monthlySubmissions(tenders), [tenders]);
  const upcoming = useMemo(() => upcomingDeadlines(tenders, 14), [tenders]);
  const losses = useMemo(() => lossBreakdown(tenders), [tenders]);
  const competitors = useMemo(() => competitorRows(tenders), [tenders]);
  const departments = useMemo(() => departmentRows(tenders), [tenders]);
  const recoverable = useMemo(
    () => tenders.filter(isEmdRecoverable).sort((a, b) => (b.emd ?? 0) - (a.emd ?? 0)),
    [tenders],
  );
  const awaitingHandover = useMemo(
    () => tenders.filter((t) => t.stage === "WON" && t.projectId == null),
    [tenders],
  );

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, r) => ({
          count: acc.count + r.count,
          estimated: acc.estimated + r.estimated,
          contract: acc.contract + r.contract,
        }),
        { count: 0, estimated: 0, contract: 0 },
      ),
    [rows],
  );

  const dueToday = upcoming.filter((u) => u.days === 0).length;

  /** KAN-165: every figure opens the tenders behind it. */
  const [drill, setDrill] = useState<Drill | null>(null);
  const show = (d: Drill) => setDrill(d);
  const decided = (ts: Tender[]) => ts.filter((t) => !["SHORTLISTED", "UNDER_RESEARCH"].includes(bucketOf(t)));

  // Customize: which widgets show, in what order — per person (PLAN-dashboard-customize.md).
  const widgets = useWidgetLayout("tender", TENDER_WIDGETS);
  const [customizing, setCustomizing] = useState(false);

  /** One widget's content (Customize decides which show, and in what order). */
  const renderWidget = (id: string): React.ReactNode => {
    switch (id) {
      case "headline":
        return (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label="Success rate"
            value={`${(rate.rate * 100).toFixed(1)}%`}
            hint={`${rate.won} won ÷ ${rate.contested} contested`}
            accent="green"
            icon={Percent}
            onClick={() => show({ title: "Won tenders", subtitle: "The tenders behind the success rate.", rows: bucketTenderRows(tenders, ["WON"], "contract"), amountLabel: "Contract" })}
          />
          <StatCard
            label="Contract value won"
            value={inr(rows.find((r) => r.bucket === "WON")?.contract ?? 0)}
            accent="cyan"
            icon={Trophy}
            onClick={() => show({ title: "Contract value won", rows: bucketTenderRows(tenders, ["WON"], "contract"), amountLabel: "Contract" })}
          />
          <StatCard
            label="Money blocked"
            value={inr(money.totalBlocked)}
            hint={`${inr(money.emdBlocked)} EMD + ${inr(money.securityBlocked)} security`}
            accent="amber"
            icon={Landmark}
            onClick={() => show({ title: "Money blocked", subtitle: "EMD paid and not released, plus security still held, by tender and project.", rows: moneyBlockedRows(tenders), amountLabel: "Blocked" })}
          />
          <StatCard
            label="Due in 14 days"
            value={upcoming.length}
            hint={dueToday ? `${dueToday} due today` : "Upcoming only"}
            accent={dueToday ? "rose" : "gray"}
            icon={CalendarClock}
            onClick={() =>
              show({
                title: "Due in the next 14 days",
                rows: upcoming.map((u) => ({ tender: u.tender, note: `${DEADLINE_KIND_LABEL[u.kind]} · ${tdate(u.date)}` })),
              })
            }
          />
        </div>
        );
      case "success":
        return (
        <Panel
          title="Success rate"
          subtitle="Matching the workbook's definition, with the alternative shown beside it so no figure is ambiguous."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <RateBlock
              label="Awarded"
              pct={rate.rate}
              formula={`${rate.won} won ÷ ${rate.contested} contested`}
              note="The workbook's figure. Completed jobs are counted separately; cancelled and retendered tenders are excluded from the denominator."
              tone="emerald"
              onClick={() => show({ title: "Awarded", rows: bucketTenderRows(tenders, ["WON"], "contract"), amountLabel: "Contract" })}
            />
            <RateBlock
              label="Completed"
              pct={rate.contested ? rate.completed / rate.contested : 0}
              formula={`${rate.completed} completed ÷ ${rate.contested} contested`}
              note="Jobs that have been finished, out of the same contested tenders."
              tone="cyan"
              onClick={() => show({ title: "Completed", rows: bucketTenderRows(tenders, ["COMPLETED"], "contract"), amountLabel: "Contract" })}
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-gray-500">
            <Tag onClick={() => show({ title: "Awarded", rows: bucketTenderRows(tenders, ["WON"], "contract"), amountLabel: "Contract" })}>{rate.won} awarded</Tag>
            <Tag onClick={() => show({ title: "Completed", rows: bucketTenderRows(tenders, ["COMPLETED"], "contract"), amountLabel: "Contract" })}>{rate.completed} completed</Tag>
            <Tag onClick={() => show({ title: "Lost", rows: bucketTenderRows(tenders, ["LOST"]), amountLabel: "Estimated" })}>{rate.lost} lost</Tag>
            <Tag onClick={() => show({ title: "Cancelled / retendered", rows: bucketTenderRows(tenders, ["CANCELLED_RETENDERED"]), amountLabel: "Estimated" })}>
              {rate.cancelled} cancelled / retendered (excluded)
            </Tag>
          </div>
        </Panel>
        );
      case "status":
        return (
        <Panel title="Status-wise value" subtitle="Tender count, estimated cost and contract value per bucket.">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-left text-gray-500">
                  <th className="py-2 pr-2 font-medium">Status</th>
                  <th className="py-2 px-2 text-right font-medium">Count</th>
                  <th className="py-2 px-2 text-right font-medium">Estimated</th>
                  <th className="py-2 pl-2 text-right font-medium">Contract</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.bucket} className="border-b border-gray-50 last:border-b-0">
                    <td className="py-2 pr-2">
                      <Link href={BUCKET_ROUTE[r.bucket]} className="inline-flex items-center gap-1.5 text-gray-700 hover:text-brand-accent">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${BUCKET_META[r.bucket].bar}`} />
                        {BUCKET_META[r.bucket].label}
                      </Link>
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums text-gray-700">
                      <NumButton onClick={() => show({ title: BUCKET_META[r.bucket].label, rows: bucketTenderRows(tenders, [r.bucket]), amountLabel: "Estimated" })}>{r.count}</NumButton>
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums text-gray-600">
                      {r.estimated ? (
                        <NumButton onClick={() => show({ title: `${BUCKET_META[r.bucket].label} — estimated`, rows: bucketTenderRows(tenders, [r.bucket]), amountLabel: "Estimated" })}>
                          {inr(r.estimated)}
                        </NumButton>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-2 pl-2 text-right tabular-nums text-gray-600">
                      {r.contract ? (
                        <NumButton onClick={() => show({ title: `${BUCKET_META[r.bucket].label} — contract`, rows: bucketTenderRows(tenders, [r.bucket], "contract"), amountLabel: "Contract" })}>
                          {inr(r.contract)}
                        </NumButton>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
                <tr className="border-t border-gray-200 font-semibold text-gray-800">
                  <td className="py-2 pr-2">Total</td>
                  <td className="py-2 px-2 text-right tabular-nums">{totals.count}</td>
                  <td className="py-2 px-2 text-right tabular-nums">{inr(totals.estimated)}</td>
                  <td className="py-2 pl-2 text-right tabular-nums">{inr(totals.contract)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Panel>
        );
      case "funnel":
        return (
        <Panel title="Funnel" subtitle="Where every tender currently sits.">
          <div className="space-y-1.5">
            {rows.map((r) => {
              const max = Math.max(1, ...rows.map((x) => x.count));
              const pct = Math.round((r.count / max) * 100);
              return (
                <Link
                  key={r.bucket}
                  href={BUCKET_ROUTE[r.bucket]}
                  className="flex items-center gap-3 rounded-md py-0.5 hover:bg-gray-50"
                >
                  <div className="w-40 shrink-0 truncate text-[13px] text-gray-600">{BUCKET_META[r.bucket].label}</div>
                  <div className="relative h-6 flex-1 overflow-hidden rounded-md bg-gray-100">
                    <div
                      className={`h-full ${BUCKET_META[r.bucket].bar} opacity-80 transition-all duration-300`}
                      style={{ width: `${Math.max(pct, r.count ? 3 : 0)}%` }}
                    />
                    <span className="absolute inset-y-0 left-2 flex items-center text-xs font-medium text-gray-700">{r.count}</span>
                  </div>
                  <ArrowRight size={13} className="shrink-0 text-gray-300" />
                </Link>
              );
            })}
          </div>
        </Panel>
        );
      case "money":
        return (
        <Panel
          title="Money blocked"
          subtitle="Working capital tied up in EMDs and security deposits — the reason this desk exists."
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MoneyCard
              label="EMD blocked"
              value={money.emdBlocked}
              icon={Landmark}
              tone="amber"
              hint="Paid and not yet released — lost bids included until their refund is recorded."
              onClick={() => show({ title: "EMD blocked", subtitle: "Paid and not yet released, by tender and project. A lost bid stays here until its EMD is marked released.", rows: emdBlockedRows(tenders), amountLabel: "EMD" })}
            />
            <MoneyCard
              label="Security deposits"
              value={money.securityBlocked}
              icon={ShieldCheck}
              tone="violet"
              hint="Security + additional security still held."
              onClick={() => show({ title: "Security deposits held", subtitle: "Which project each security deposit is blocked in.", rows: securityRows(tenders), amountLabel: "Held" })}
            />
            <MoneyCard
              label="EMD required"
              value={money.emdRequired}
              icon={IndianRupee}
              tone="gray"
              hint="On Sorting and Research tenders still open for bidding."
              onClick={() => show({ title: "EMD required", subtitle: "Sorting and Research tenders whose bid deadline has not passed.", rows: emdRequiredRows(tenders), amountLabel: "EMD" })}
            />
            <MoneyCard
              label="BG charges"
              value={money.bgCharges}
              icon={Percent}
              tone="gray"
              hint="Cost of carrying bank guarantees — an expense, not blocked capital."
              onClick={() => show({ title: "BG charges", rows: bgChargeRows(tenders), amountLabel: "Charges" })}
            />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Breakdown
              title="EMD by instrument"
              rows={(Object.keys(EMD_MODE_META) as EmdMode[])
                .map((m) => ({
                  label: EMD_MODE_META[m].label,
                  value: money.emdByMode[m],
                  onClick: () => show({ title: `EMD — ${EMD_MODE_META[m].label}`, rows: emdBlockedRows(tenders, m), amountLabel: "EMD" }),
                }))
                .filter((r) => r.value > 0)}
              total={money.emdBlocked}
            />
            <Breakdown
              title="Security by instrument"
              rows={[
                ...(Object.keys(SECURITY_TYPE_META) as SecurityType[]).map((t) => ({
                  label: `${SECURITY_TYPE_META[t].label} — security`,
                  value: money.securityByType[t],
                  due: money.securityDueByType[t] as string | undefined,
                  onClick: () =>
                    show({ title: `${SECURITY_TYPE_META[t].label} — security`, subtitle: "Which project each deposit is blocked in.", rows: securityRows(tenders, t, "security"), amountLabel: "Held" }),
                })),
                // Additional securities are free text, so the rows come from whatever the tenders hold.
                ...Object.keys(money.additionalByType)
                  .sort((a, b) => a.localeCompare(b))
                  .map((name) => ({
                    label: `${name} — additional`,
                    value: money.additionalByType[name],
                    due: money.additionalDueByType[name] as string | undefined,
                    onClick: () =>
                      show({ title: `${name} — additional security`, subtitle: "Which project each deposit is blocked in.", rows: securityRows(tenders, name, "additional"), amountLabel: "Held" }),
                  })),
              ].filter((r) => r.value > 0)}
              total={money.securityBlocked}
            />
            <Breakdown
              title="Tender fee"
              rows={Object.entries(money.feeByBucket)
                .map(([bucket, value]) => ({
                  label: BUCKET_META[bucket as TenderBucket].label,
                  value,
                  onClick: () => show({ title: `Tender fee — ${BUCKET_META[bucket as TenderBucket].label}`, rows: feeRows(tenders, bucket as TenderBucket), amountLabel: "Fee" }),
                }))
                .filter((r) => r.value > 0)}
              total={money.feeSpent + money.feePipeline}
            />
          </div>
        </Panel>
        );
      case "emd":
        // Only when there is something to show; hidden otherwise, as before.
        if (!(recoverable.length > 0)) return null;
        return (
        <Panel
          title="EMD to recover"
          subtitle="The part of the blocked EMD that sits on tenders already lost or cancelled, with no refund recorded. Mark it released once the money is back."
          accent="rose"
        >
          <div className="mb-3 flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-inset ring-rose-600/20">
            <Undo2 size={15} />
            <span>
              <strong>{inr(money.emdRecoverable)}</strong> across {recoverable.length} tenders is refundable and unaccounted for.
            </span>
          </div>
          <ul className="divide-y divide-gray-50">
            {recoverable.slice(0, 6).map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/tender/applied?open=${t.id}`} className="min-w-0 flex-1 hover:text-brand-accent">
                  <div className="truncate text-sm text-gray-700" title={t.nameOfWork ?? ""}>
                    {t.nameOfWork ?? "Untitled tender"}
                  </div>
                  <div className="text-[11px] text-gray-400">
                    {t.department ?? "—"} · {t.statusLabel ?? t.status ?? "—"}
                  </div>
                </Link>
                <span className="shrink-0 text-sm font-medium text-gray-700">{tmoney(t.emd)}</span>
              </li>
            ))}
          </ul>
          {recoverable.length > 6 && (
            <Link href="/tender/emd" className="mt-2 inline-block text-xs font-medium text-brand-accent hover:underline">
              See all {recoverable.length} →
            </Link>
          )}
        </Panel>
        );
      case "won":
        // Only when there is something to show; hidden otherwise, as before.
        if (!(awaitingHandover.length > 0)) return null;
        return (
        <Panel
          title="Won, not yet handed over"
          subtitle="Awarded tenders with no project in the Project module. Execution cannot start until they cross over."
        >
          <ul className="divide-y divide-gray-50">
            {awaitingHandover.slice(0, 5).map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/tender/applied?open=${t.id}`} className="min-w-0 flex-1 hover:text-brand-accent">
                  <div className="truncate text-sm text-gray-700" title={t.nameOfWork ?? ""}>
                    {t.nameOfWork ?? "Untitled tender"}
                  </div>
                  <div className="text-[11px] text-gray-400">{t.department ?? "—"}</div>
                </Link>
                <span className="shrink-0 text-sm font-medium text-gray-700">
                  {tmoney(t.contractValue ?? t.estimatedCost)}
                </span>
              </li>
            ))}
          </ul>
          <Link href="/project" className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand-accent hover:underline">
            Open the Project module <ArrowUpRight size={12} />
          </Link>
        </Panel>
        );
      case "next14":
        return (
        <Panel
          title="Next 14 days"
          subtitle="Bid deadlines, hardcopy dispatch, pre-bid meetings and openings on live tenders. A date drops off the list once it has passed."
        >
          {upcoming.length === 0 ? (
            <p className="text-sm text-gray-400">Nothing due in the next fortnight.</p>
          ) : (
            <ul className="max-h-[320px] divide-y divide-gray-50 overflow-y-auto">
              {upcoming.slice(0, 25).map((item) => (
                <li key={`${item.tender.id}-${item.kind}`} className="flex items-center gap-3 py-2">
                  <span
                    className={`w-24 shrink-0 rounded-full px-2 py-0.5 text-center text-[11px] font-medium ring-1 ring-inset ${
                      DEADLINE_TONE_CLASS[deadlineTone(item.date)]
                    }`}
                  >
                    {deadlineLabel(item.date)}
                  </span>
                  <Link href={`/tender/${routeForStage(item.tender)}?open=${item.tender.id}`} className="min-w-0 flex-1 hover:text-brand-accent">
                    <div className="truncate text-sm text-gray-700" title={item.tender.nameOfWork ?? ""}>
                      {item.tender.nameOfWork ?? "Untitled tender"}
                    </div>
                    <div className="text-[11px] text-gray-400">
                      {DEADLINE_KIND_LABEL[item.kind]} · {tdate(item.date)}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href="/tender/calendar" className="mt-2 inline-block text-xs font-medium text-brand-accent hover:underline">
            Open calendar →
          </Link>
        </Panel>
        );
      case "monthly":
        return (
        <Panel title="Monthly submissions" subtitle="Bids submitted and the contract value they carried.">
          {months.length === 0 ? (
            <p className="text-sm text-gray-400">No submission dates recorded yet.</p>
          ) : (
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={months}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  style={{ cursor: "pointer" }}
                  onClick={(state) => {
                    const i = Number(state?.activeTooltipIndex);
                    const m = Number.isFinite(i) ? months[i] : undefined;
                    if (!m) return;
                    show({
                      title: `Submitted in ${m.label}`,
                      rows: tenders
                        .filter((t) => tmonthKey(t.submissionDate) === m.key)
                        .map((t) => ({ tender: t, amount: t.contractValue ?? t.estimatedCost ?? 0 })),
                      amountLabel: "Value",
                    });
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                  <YAxis yAxisId="count" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <YAxis
                    yAxisId="value"
                    orientation="right"
                    tick={{ fontSize: 10, fill: "#94a3b8" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => inrAxis(v)}
                  />
                  <Tooltip
                    contentStyle={{ borderRadius: 10, border: "1px solid #e2e8f0", fontSize: 12 }}
                    formatter={(value, name) =>
                      name === "Contract value" ? [inr(Number(value)), name] : [String(value), name]
                    }
                  />
                  <Bar yAxisId="count" dataKey="count" name="Submissions" fill="#0891b2" radius={[4, 4, 0, 0]} maxBarSize={26} />
                  <Line yAxisId="value" type="monotone" dataKey="contract" name="Contract value" stroke="#10b981" strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>
        );
      case "lose":
        return (
        <Panel title="Why we lose" subtitle="Captured on every tender that leaves the pipeline." icon={AlertTriangle}>
          {losses.length === 0 ? (
            <p className="text-sm text-gray-400">No losses recorded.</p>
          ) : (
            <ul className="space-y-2">
              {losses.map((row) => {
                const max = Math.max(...losses.map((l) => l.count));
                // The server accepts any text here, so a reason outside the known set (imported or
                // seeded data) shows as itself instead of crashing the whole dashboard.
                const label =
                  row.reason === "UNSPECIFIED" ? "Not recorded" : (LOSS_REASON_META[row.reason]?.label ?? String(row.reason));
                return (
                  <li
                    key={row.reason}
                    className="cursor-pointer rounded-md hover:bg-gray-50"
                    onClick={() =>
                      show({
                        title: `Lost — ${label}`,
                        rows: tenders
                          .filter((t) => t.stage === "LOST" && (t.lossReason ?? "UNSPECIFIED") === row.reason)
                          .map((t) => ({ tender: t, amount: t.estimatedCost ?? 0, note: t.l1Bidder ? `L1 ${t.l1Bidder}` : null })),
                        amountLabel: "Estimated",
                      })
                    }
                  >
                    <div className="flex items-baseline justify-between gap-2 text-[13px]">
                      <span className={row.reason === "UNSPECIFIED" ? "text-gray-400 italic" : "text-gray-700"}>{label}</span>
                      <span className="tabular-nums text-gray-500">{row.count}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100">
                      <div
                        className={`h-full ${row.reason === "UNSPECIFIED" ? "bg-gray-300" : "bg-rose-400"}`}
                        style={{ width: `${(row.count / max) * 100}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
        );
      case "beats":
        return (
        <Panel title="Who beats us" subtitle="From the L1 bidder recorded on each loss." icon={Users}>
          {competitors.length === 0 ? (
            <p className="text-sm text-gray-400">
              No competitor data yet — record the L1 bidder when marking a tender lost and this fills in.
            </p>
          ) : (
            <ul className="divide-y divide-gray-50">
              {competitors.slice(0, 6).map((c) => (
                <li
                  key={c.bidder}
                  className="flex cursor-pointer items-center justify-between gap-2 py-2 hover:bg-gray-50"
                  onClick={() =>
                    show({
                      title: `Lost to ${c.bidder}`,
                      rows: tenders.filter((t) => t.l1Bidder === c.bidder).map((t) => ({ tender: t, amount: t.l1Value ?? 0, note: "their L1 price" })),
                      amountLabel: "L1 value",
                    })
                  }
                >
                  <span className="min-w-0 truncate text-sm text-gray-700">{c.bidder}</span>
                  <span className="shrink-0 text-xs text-gray-500">
                    {c.wins}× {c.avgMarginPct != null && `· ${c.avgMarginPct.toFixed(1)}% under`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        );
      case "depts":
        return (
        <Panel title="Departments" subtitle="Where the work actually comes from.">
          {departments.length === 0 ? (
            <p className="text-sm text-gray-400">Nothing decided yet.</p>
          ) : (
            <ul className="divide-y divide-gray-50">
              {departments.map((d) => (
                <li
                  key={d.department}
                  className="cursor-pointer py-2 hover:bg-gray-50"
                  onClick={() =>
                    show({
                      title: d.department,
                      subtitle: "Decided tenders from this department.",
                      rows: decided(tenders)
                        .filter((t) => (t.department ?? "Unknown") === d.department)
                        .map((t) => ({ tender: t, amount: t.contractValue ?? t.estimatedCost ?? 0 })),
                      amountLabel: "Value",
                    })
                  }
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate text-[13px] text-gray-700" title={d.department}>
                      {d.department}
                    </span>
                    <span className="shrink-0 text-xs text-gray-500">
                      {d.won}/{d.won + d.lost} · {(d.winRate * 100).toFixed(0)}%
                    </span>
                  </div>
                  {d.value > 0 && <div className="text-[11px] text-gray-400">{inr(d.value)} won</div>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        );
      default:
        return null;
    }
  };

  return (
    <TenderShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-gray-800">Tender Dashboard</h1>
            <p className="text-sm text-gray-500">
              {totals.count} tenders · {inr(totals.estimated)} estimated · {inr(totals.contract)} contracted
            </p>
            {lapsed > 0 && (
              <p className="mt-0.5 text-xs text-gray-400">
                {lapsed} shortlisted tender{lapsed === 1 ? "" : "s"} past the bid deadline {lapsed === 1 ? "is" : "are"} left out.{" "}
                <Link href="/tender/sorting?lapsed=LAPSED" className="font-medium text-brand-accent hover:underline">
                  See them
                </Link>
              </p>
            )}
          </div>
          <CustomizeButton onClick={() => setCustomizing(true)} />
        </div>

        <DashboardWidgetGrid
          items={widgets.visible()}
          render={renderWidget}
          onCustomize={() => setCustomizing(true)}
          breakpoint="xl"
          className="gap-x-4 gap-y-5"
        />
      </div>

      {customizing && <CustomizeWidgetsPanel widgets={widgets} onClose={() => setCustomizing(false)} />}

      {drill && <TenderDrillDrawer drill={drill} onClose={() => setDrill(null)} />}
    </TenderShell>
  );
}

/** Which pipeline page a tender's detail drawer lives on. */
function routeForStage(t: Tender): string {
  if (t.stage === "SORTING") return "sorting";
  if (t.stage === "RESEARCH") return "research";
  return "applied";
}

/* ---------- presentational pieces ---------- */

function Panel({
  title,
  subtitle,
  children,
  icon: Icon,
  accent,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  icon?: React.ComponentType<{ size?: number; className?: string }>;
  accent?: "rose";
}) {
  return (
    <section className={`rounded-xl border bg-white p-4 ${accent === "rose" ? "border-rose-200" : "border-gray-200"}`}>
      <div className="mb-3">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-gray-700">
          {Icon && <Icon size={14} className="text-gray-400" />}
          {title}
        </h2>
        {subtitle && <p className="mt-0.5 text-xs text-gray-400">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

function StatCard({
  label,
  value,
  accent,
  hint,
  icon: Icon,
  onClick,
}: {
  label: string;
  value: string | number;
  accent: "gray" | "green" | "amber" | "cyan" | "rose";
  hint?: string;
  icon: React.ComponentType<{ size?: number }>;
  onClick?: () => void;
}) {
  const tone: Record<string, string> = {
    gray: "text-gray-800",
    green: "text-emerald-600",
    amber: "text-amber-600",
    cyan: "text-brand-accent",
    rose: "text-rose-600",
  };
  const bg: Record<string, string> = {
    gray: "bg-gray-100 text-gray-500",
    green: "bg-emerald-50 text-emerald-600",
    amber: "bg-amber-50 text-amber-600",
    cyan: "bg-cyan-50 text-brand-accent",
    rose: "bg-rose-50 text-rose-600",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full rounded-xl border border-gray-200 bg-white p-4 text-left transition-colors duration-150 hover:border-brand-accent/50 hover:bg-cyan-50/30"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs text-gray-500">{label}</div>
          <FitText className={`mt-1 text-2xl font-semibold ${tone[accent]}`}>{value}</FitText>
          {hint && <div className="mt-0.5 text-[11px] text-gray-400">{hint}</div>}
        </div>
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${bg[accent]}`}>
          <Icon size={17} />
        </div>
      </div>
    </button>
  );
}

function RateBlock({
  label,
  pct,
  formula,
  note,
  tone,
  onClick,
}: {
  label: string;
  pct: number;
  formula: string;
  note: string;
  tone: "emerald" | "cyan";
  onClick?: () => void;
}) {
  const bar = tone === "emerald" ? "bg-emerald-500" : "bg-brand-accent";
  const text = tone === "emerald" ? "text-emerald-600" : "text-brand-accent";
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full rounded-lg border border-gray-100 bg-gray-50/60 p-3 text-left transition-colors duration-150 hover:border-brand-accent/40"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[13px] font-medium text-gray-700">{label}</span>
        <span className={`text-xl font-semibold ${text}`}>{(pct * 100).toFixed(1)}%</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-200">
        <div className={`h-full ${bar}`} style={{ width: `${Math.min(pct * 100, 100)}%` }} />
      </div>
      <div className="mt-1.5 text-[11px] font-medium text-gray-500">{formula}</div>
      <p className="mt-1 text-[11px] leading-relaxed text-gray-400">{note}</p>
    </button>
  );
}

function MoneyCard({
  label,
  value,
  hint,
  tone,
  icon: Icon,
  onClick,
}: {
  label: string;
  value: number;
  hint: string;
  tone: "amber" | "violet" | "gray";
  icon: React.ComponentType<{ size?: number }>;
  onClick?: () => void;
}) {
  const bg: Record<string, string> = {
    amber: "bg-amber-50 text-amber-600",
    violet: "bg-violet-50 text-violet-600",
    gray: "bg-gray-100 text-gray-500",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full rounded-lg border border-gray-100 bg-gray-50/60 p-3 text-left transition-colors duration-150 hover:border-brand-accent/40 hover:bg-cyan-50/40"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] text-gray-500">{label}</div>
          <FitText className="mt-0.5 text-lg font-semibold text-gray-800">{inr(value)}</FitText>
        </div>
        <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${bg[tone]}`}>
          <Icon size={14} />
        </div>
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-gray-400">{hint}</p>
    </button>
  );
}

function Breakdown({
  title,
  rows,
  total,
}: {
  title: string;
  /** `due`: the earliest due date behind the row (security), shown under it and coloured by urgency. */
  rows: { label: string; value: number; due?: string | null; onClick?: () => void }[];
  total: number;
}) {
  return (
    <div>
      <h3 className="mb-1.5 text-[11px] font-semibold tracking-wide text-gray-400 uppercase">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-xs text-gray-400">Nothing recorded.</p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((r) => (
            <li key={r.label} onClick={r.onClick} className={r.onClick ? "-mx-1 cursor-pointer rounded-md px-1 py-0.5 hover:bg-gray-50" : undefined}>
              <div className="flex items-baseline justify-between gap-2 text-[12px]">
                <span className="min-w-0 truncate text-gray-600">{r.label}</span>
                <span className="shrink-0 tabular-nums text-gray-700">{inr(r.value)}</span>
              </div>
              <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-gray-100">
                <div className="h-full bg-brand-accent/60" style={{ width: `${total ? (r.value / total) * 100 : 0}%` }} />
              </div>
              {"due" in r && (
                <div className="mt-1 text-[11px] text-gray-500">
                  {r.due ? (
                    // 5 days or fewer (or past) red, 6–10 days orange, more than 10 days green.
                    <span className={SECURITY_DUE_TONE_CLASS[securityDueTone(r.due)]} title={dueHint(r.due)}>
                      Due {tdate(r.due)}
                    </span>
                  ) : (
                    <span className="text-gray-400">No due date</span>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Tag({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-full bg-gray-100 px-2 py-0.5 text-gray-600 transition-colors hover:bg-cyan-50 hover:text-brand-accent">
      {children}
    </button>
  );
}

/** A figure in a table cell that opens the tenders behind it. */
function NumButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="tabular-nums hover:text-brand-accent hover:underline">
      {children}
    </button>
  );
}
