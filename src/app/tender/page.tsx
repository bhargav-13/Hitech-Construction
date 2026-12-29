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
import { BUCKET_META, EMD_MODE_META, LOSS_REASON_META, SECURITY_TYPE_META, contractValueOf } from "@/lib/tenderTypes";
import type { EmdMode, SecurityType, Tender, TenderBucket } from "@/lib/tenderTypes";
import {
  DEADLINE_KIND_LABEL,
  bucketRows,
  competitorRows,
  APPLIED_BUCKETS,
  DECIDED_BUCKETS,
  WON_BUCKETS,
  dashboardTenders,
  departmentRows,
  exposure,
  lossBreakdown,
  monthlySubmissions,
  successRate,
  byTender,
  upcomingDeadlines,
} from "@/lib/tenderMetrics";
import { DEADLINE_TONE_CLASS, SECURITY_DUE_TONE_CLASS, deadlineLabel, deadlineTone, dueHint, securityDueTone, tdate, tmoney } from "@/lib/tenderHelpers";
import { inr, inrAxis } from "@/lib/format";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  IndianRupee,
  Landmark,
  Percent,
  ShieldCheck,
  Trophy,
  Receipt,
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
  APPLIED: "/tender/applied?outcome=APPLIED",
  UNDER_REVIEW: "/tender/applied?outcome=APPLIED",
  CANCELLED_RETENDERED: "/tender/applied",
  WON: "/tender/applied?outcome=WON",
  HOLD: "/tender/applied?outcome=WON",
  COMPLETED: "/tender/applied?outcome=COMPLETED",
  LOST: "/tender/applied?outcome=LOST",
};

/** The Tender Dashboard's widgets, in their default order and width (Customize). */
const TENDER_WIDGETS: WidgetDef[] = [
  { id: "headline", label: "Headline numbers", span: "full" },
  { id: "success", label: "Success rate", span: "full" },
  { id: "status", label: "Status-wise value", span: "half" },
  { id: "next14", label: "Next 14 days", span: "half" },
  { id: "money", label: "Money blocked", span: "full" },
  { id: "won", label: "Won, not yet handed over", span: "full" },
  { id: "monthly", label: "Monthly submissions", span: "full" },
  { id: "lose", label: "Why we lose", span: "third" },
  { id: "beats", label: "Who beats us", span: "third" },
  { id: "depts", label: "Departments", span: "third" },
];

export default function TenderDashboard() {
  const allTenders = useTenderStore((s) => s.tenders);
  // Shortlisted and Research tenders past their deadline leave every figure and list below on their
  // own — the same rule as the Pipeline board, so the two always show the same count.
  const tenders = useMemo(() => dashboardTenders(allTenders), [allTenders]);

  const rows = useMemo(() => bucketRows(tenders), [tenders]);
  const rate = useMemo(() => successRate(tenders), [tenders]);
  const money = useMemo(() => exposure(tenders), [tenders]);
  const months = useMemo(() => monthlySubmissions(tenders), [tenders]);
  const upcoming = useMemo(() => byTender(upcomingDeadlines(tenders, 14)), [tenders]);
  const losses = useMemo(() => lossBreakdown(tenders), [tenders]);
  const competitors = useMemo(() => competitorRows(tenders), [tenders]);
  const departments = useMemo(() => departmentRows(tenders), [tenders]);
  const awaitingHandover = useMemo(
    () => tenders.filter((t) => t.stage === "WON" && t.projectId == null),
    [tenders],
  );


  /**
   * The rows as shown: "Applied" and "Won" each count every tender in that stage, with its statuses
   * under it as parts.
   */
  const statusRows = useMemo(() => {
    const groups = [
      { key: "ALL_APPLIED", label: "Applied", bar: "bg-amber-500", href: BUCKET_ROUTE.APPLIED, buckets: APPLIED_BUCKETS },
      { key: "ALL_WON", label: "Won", bar: "bg-emerald-500", href: BUCKET_ROUTE.WON, buckets: WON_BUCKETS },
    ];
    return rows.flatMap((r) => {
      const group = groups.find((g) => g.buckets.includes(r.bucket));
      const row = {
        key: r.bucket as string,
        label: BUCKET_META[r.bucket].label,
        bar: BUCKET_META[r.bucket].bar,
        href: BUCKET_ROUTE[r.bucket],
        buckets: [r.bucket],
        sub: !!group,
        count: r.count,
        estimated: r.estimated,
        contract: r.contract,
      };
      if (!group || group.buckets[0] !== r.bucket) return [row];
      const parts = rows.filter((x) => group.buckets.includes(x.bucket));
      const sum = (f: "count" | "estimated" | "contract") => parts.reduce((n, x) => n + x[f], 0);
      return [{ ...group, sub: false, count: sum("count"), estimated: sum("estimated"), contract: sum("contract") }, row];
    });
  }, [rows]);

  // A completed job was won first, so "awarded" is always Won + Completed.
  const contractOf = (b: TenderBucket) => rows.find((r) => r.bucket === b)?.contract ?? 0;
  const completedValue = contractOf("COMPLETED");
  const awardedValue = WON_BUCKETS.reduce((n, b) => n + contractOf(b), 0) + completedValue;

  const dueToday = upcoming.filter((u) => u.items[0].days === 0).length;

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
            hint={`${rate.awarded} won ÷ ${rate.contested} contested`}
            accent="green"
            icon={Percent}
            onClick={() => show({ title: "Won tenders", subtitle: "The tenders behind the success rate, completed jobs included.", rows: bucketTenderRows(tenders, [...WON_BUCKETS, "COMPLETED"], "contract"), amountLabel: "Contract" })}
          />
          <StatCard
            label="Contract value won"
            value={inr(awardedValue)}
            hint={`${rate.won} won + ${rate.completed} completed`}
            accent="cyan"
            icon={Trophy}
            onClick={() => show({ title: "Contract value won", subtitle: "Won and completed tenders.", rows: bucketTenderRows(tenders, [...WON_BUCKETS, "COMPLETED"], "contract"), amountLabel: "Contract" })}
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
                rows: upcoming.map((u) => ({ tender: u.tender, note: u.items.map((i) => `${DEADLINE_KIND_LABEL[i.kind]} ${tdate(i.date)}`).join(" · ") })),
              })
            }
          />
        </div>
        );
      case "success":
        return (
        <Panel
          title="Success rate"
          subtitle={`${(rate.rate * 100).toFixed(1)}% — ${rate.awarded} awarded ÷ ${rate.contested} contested. Cancelled and retendered tenders are left out.`}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <AwardBlock
              label="Awarded"
              value={awardedValue}
              formula={`${rate.awarded} tenders: ${rate.won} won + ${rate.completed} completed`}
              note="Total contract value of every tender awarded to us, completed jobs included."
              tone="emerald"
              onClick={() => show({ title: "Awarded", subtitle: "Won and completed tenders.", rows: bucketTenderRows(tenders, [...WON_BUCKETS, "COMPLETED"], "contract"), amountLabel: "Contract" })}
            />
            <AwardBlock
              label="Completed"
              value={completedValue}
              formula={`${rate.completed} of the ${rate.awarded} awarded tenders`}
              note="Total contract value of the jobs that have been finished."
              tone="cyan"
              onClick={() => show({ title: "Completed", rows: bucketTenderRows(tenders, ["COMPLETED"], "contract"), amountLabel: "Contract" })}
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-gray-500">
            <Tag onClick={() => show({ title: "Won", rows: bucketTenderRows(tenders, WON_BUCKETS, "contract"), amountLabel: "Contract" })}>{rate.won} won</Tag>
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
                {statusRows.map((r) => (
                  <tr key={r.key} className="border-b border-gray-50 last:border-b-0">
                    <td className="py-2 pr-2">
                      <Link href={r.href} className={`inline-flex items-center gap-1.5 hover:text-brand-accent ${r.sub ? "pl-5 text-[13px] text-gray-500" : "text-gray-700"}`}>
                        <span className={`h-2 w-2 shrink-0 rounded-full ${r.bar}`} />
                        {r.label}
                      </Link>
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums text-gray-700">
                      <NumButton onClick={() => show({ title: r.label, rows: bucketTenderRows(tenders, r.buckets), amountLabel: "Estimated" })}>{r.count}</NumButton>
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums text-gray-600">
                      {r.estimated ? (
                        <NumButton onClick={() => show({ title: `${r.label} — estimated`, rows: bucketTenderRows(tenders, r.buckets), amountLabel: "Estimated" })}>
                          {inr(r.estimated)}
                        </NumButton>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-2 pl-2 text-right tabular-nums text-gray-600">
                      {r.contract ? (
                        <NumButton onClick={() => show({ title: `${r.label} — contract`, rows: bucketTenderRows(tenders, r.buckets, "contract"), amountLabel: "Contract" })}>
                          {inr(r.contract)}
                        </NumButton>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        );
      case "money":
        return (
        <Panel
          title="Money blocked"
          subtitle="Working capital tied up in EMDs and security deposits — the reason this desk exists."
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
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
            <MoneyCard
              label="Tender expense"
              value={DECIDED_BUCKETS.reduce((n, b) => n + money.feeByBucket[b], 0)}
              icon={Receipt}
              tone="gray"
              hint="Tender fees on won, completed, lost and cancelled / retendered tenders."
              onClick={() => show({ title: "Tender expense", subtitle: "Tender fees on won, completed, lost and cancelled / retendered tenders.", rows: feeRows(tenders, DECIDED_BUCKETS), amountLabel: "Fee" })}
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
                  onClick: () => show({ title: `Tender fee — ${BUCKET_META[bucket as TenderBucket].label}`, rows: feeRows(tenders, [bucket as TenderBucket]), amountLabel: "Fee" }),
                }))
                .filter((r) => r.value > 0)}
              total={money.feeSpent + money.feePipeline}
            />
          </div>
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
                  {tmoney(contractValueOf(t) || t.estimatedCost)}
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
            <ul className="max-h-[460px] divide-y divide-gray-50 overflow-y-auto">
              {upcoming.slice(0, 25).map((item) => (
                <li key={item.tender.id} className="flex items-center gap-3 py-2">
                  <span
                    className={`w-24 shrink-0 rounded-full px-2 py-0.5 text-center text-[11px] font-medium ring-1 ring-inset ${
                      DEADLINE_TONE_CLASS[deadlineTone(item.items[0].date)]
                    }`}
                  >
                    {deadlineLabel(item.items[0].date)}
                  </span>
                  <Link href={`/tender/${routeForStage(item.tender)}?open=${item.tender.id}`} className="min-w-0 flex-1 hover:text-brand-accent">
                    <div className="truncate text-sm text-gray-700" title={item.tender.nameOfWork ?? ""}>
                      {item.tender.nameOfWork ?? "Untitled tender"}
                    </div>
                    <div className="text-[11px] text-gray-400">
                      {item.items.map((i) => `${DEADLINE_KIND_LABEL[i.kind]} ${tdate(i.date)}`).join(" · ")}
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
            <div className="h-[420px] w-full">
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
                        .map((t) => ({ tender: t, amount: contractValueOf(t) || t.estimatedCost || 0 })),
                      amountLabel: "Value",
                    });
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} interval={0} angle={-90} textAnchor="end" dx={-4} height={64} />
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
                        .map((t) => ({ tender: t, amount: contractValueOf(t) || t.estimatedCost || 0 })),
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

function AwardBlock({
  label,
  value,
  formula,
  note,
  tone,
  onClick,
}: {
  label: string;
  value: number;
  formula: string;
  note: string;
  tone: "emerald" | "cyan";
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full rounded-lg border border-gray-100 bg-gray-50/60 p-3 text-left transition-colors duration-150 hover:border-brand-accent/40"
    >
      <div className="text-[13px] font-medium text-gray-700">{label}</div>
      <FitText className={`mt-0.5 text-xl font-semibold ${tone === "emerald" ? "text-emerald-600" : "text-brand-accent"}`}>{inr(value)}</FitText>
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
