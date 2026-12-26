"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowUpRight, ChevronLeft, FolderPlus } from "lucide-react";
import { TenderShell, TenderEmpty } from "@/components/tender/TenderShell";
import { AnalysisVerdictBar } from "@/components/tender/analysis/AnalysisVerdictBar";
import { AnalysisItemsTab } from "@/components/tender/analysis/AnalysisItemsTab";
import { AnalysisScenariosTab } from "@/components/tender/analysis/AnalysisScenariosTab";
import { AnalysisResourceTab } from "@/components/tender/analysis/AnalysisResourceTab";
import { AnalysisLibraryTab } from "@/components/tender/analysis/AnalysisLibraryTab";
import { analysisTotals } from "@/lib/tenderAnalysisCalc";
import { findAnalysis, useAnalysisStore } from "@/lib/tenderAnalysisStore";
import { useTenderStore } from "@/lib/tenderStore";
import { tmoney } from "@/lib/tenderHelpers";
import { ClipboardList } from "lucide-react";
import { useCan } from "@/lib/permissions";

/**
 * The analysis workspace for one tender.
 *
 * <p>Routed by **tender** id rather than analysis id, so every link into it — from a pipeline row,
 * from the drawer, from a project — is the same URL whether or not an analysis exists yet. Opening
 * a tender that has never been analysed offers to start one instead of 404ing.
 */

const TABS = ["Items", "Scenarios", "Rate library", "Materials", "Labour"] as const;
type Tab = (typeof TABS)[number];

export default function TenderAnalysisPage() {
  const params = useParams<{ id: string }>();
  const tenderRef = params.id;

  const [tab, setTab] = useState<Tab>("Items");
  // KAN-87: two switches under Tender -> Health Analysis in Roles & Access. Without Costs & Margins
  // the page is the schedule only (no verdict bar, no cost columns, no rate library); without
  // Scenarios that tab is gone. Granted to every existing analysis role on deploy (V104).
  const can = useCan();
  const showCosts = can("TENDER_ANALYSIS_COSTS");
  const showScenarios = showCosts && can("TENDER_ANALYSIS_SCENARIOS");
  const tabs = TABS.filter((t) => (t === "Scenarios" ? showScenarios : t === "Items" ? true : showCosts));
  const current: Tab = tabs.includes(tab) ? tab : "Items";

  const tender = useTenderStore((s) => s.tenders.find((t) => t.id === tenderRef));
  const analyses = useAnalysisStore((s) => s.analyses);
  const createAnalysis = useAnalysisStore((s) => s.createAnalysis);
  const setBidPct = useAnalysisStore((s) => s.setBidPct);
  const rebind = useAnalysisStore((s) => s.rebind);

  // Resolve by tender number as well as id: backend hydration reassigns tender ids, which would
  // otherwise orphan an analysis written before the backend came up.
  const analysis = findAnalysis(analyses, tender ?? tenderRef);

  // Repair the link once rather than resolving through the fallback on every render.
  useEffect(() => {
    if (analysis && tender && analysis.tenderRef !== tender.id) rebind(analysis.id, tender.id);
  }, [analysis, tender, rebind]);

  const totals = useMemo(() => (analysis ? analysisTotals(analysis) : null), [analysis]);

  // The pinned head's height, handed down as --analysis-head-h so the Items tab's own sticky
  // "n selected" bar sits just below it instead of hiding behind it. A callback ref, not useRef:
  // TenderShell renders the page inside <Suspense>, so the head can mount after the effects have run.
  const [headEl, setHeadEl] = useState<HTMLDivElement | null>(null);
  const [headH, setHeadH] = useState(0);
  useEffect(() => {
    if (!headEl) return;
    const ro = new ResizeObserver(() => setHeadH(headEl.offsetHeight));
    ro.observe(headEl);
    return () => ro.disconnect();
  }, [headEl]);

  // Scrolled into the schedule, the head shrinks to one slim row. The thresholds are far apart on
  // purpose: shrinking moves the content up (and scroll anchoring pulls scrollTop down by as much),
  // so one threshold would flip it back and forth. Slim past the full head's height; full again only
  // near the top.
  const [compact, setCompact] = useState(false);
  const fullHeadH = useRef(0);

  // The content is measured on a wrapper that stays mounted, and the pinned box animates its height
  // to match, so full ↔ slim slides instead of jumping. headH above follows the box mid-slide, so
  // the "n selected" bar glides with it.
  const [contentEl, setContentEl] = useState<HTMLDivElement | null>(null);
  const [contentH, setContentH] = useState(0);
  useEffect(() => {
    if (!contentEl) return;
    const ro = new ResizeObserver(() => setContentH(contentEl.offsetHeight));
    ro.observe(contentEl);
    return () => ro.disconnect();
  }, [contentEl]);
  useEffect(() => {
    if (!compact && contentH > 0) fullHeadH.current = contentH;
  }, [compact, contentH]);
  useEffect(() => {
    const main = headEl?.closest("main");
    if (!main) return;
    const onScroll = () => {
      const y = main.scrollTop;
      setCompact((c) => (c ? y > 8 : y > Math.max(240, fullHeadH.current)));
    };
    main.addEventListener("scroll", onScroll, { passive: true });
    return () => main.removeEventListener("scroll", onScroll);
  }, [headEl]);

  if (!analysis) {
    return (
      <TenderShell>
        <BackLink />
        <TenderEmpty
          icon={ClipboardList}
          title={tender ? "No health analysis yet" : "Tender not found"}
          hint={
            tender
              ? "Start one to price this tender's BOQ against what the job actually costs, and see how deep a discount it can carry."
              : "This tender is not in the pipeline — it may have been removed."
          }
        />
        {tender && (
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={() =>
                createAnalysis(tender.id, tender.tenderId, tender.nameOfWork ?? `Tender ${tender.tenderId}`)
              }
              className="rounded-lg bg-brand-accent px-4 py-2.5 text-sm font-semibold text-white transition-all duration-150 hover:opacity-90 active:scale-95"
            >
              Start health analysis
            </button>
          </div>
        )}
      </TenderShell>
    );
  }

  return (
    <TenderShell>
      <div className="animate-fade-in space-y-4" style={{ ["--analysis-head-h" as string]: `${headH}px` }}>
        {/* Title, the cost / profit summary and the tabs stay pinned while the schedule scrolls under
            them. -top-6 / -mt-6 / pt-6 cancel main's p-6, so the block meets the top edge cleanly. */}
        <div
          ref={setHeadEl}
          style={contentH > 0 ? { height: contentH } : undefined}
          className={`sticky -top-6 z-20 -mt-6 overflow-hidden bg-background transition-[height,box-shadow] duration-300 ease-out motion-reduce:transition-none ${
            compact ? "shadow-[0_6px_8px_-6px_rgba(15,23,42,0.15)]" : ""
          }`}
        >
        {/* Measured wrapper (stays mounted); the layout inside remounts on each switch (key) so it
            fades in while the box resizes. */}
        <div ref={setContentEl}>
        <div
          key={compact ? "slim" : "full"}
          className={`animate-fade-in ${compact ? "space-y-2 pt-3" : "space-y-4 pt-6"}`}
        >
        {!compact && <BackLink />}

        <header className={`flex flex-wrap justify-between gap-3 ${compact ? "items-center" : "items-start"}`}>
          <div className="min-w-0">
            <h1 className={`truncate font-semibold text-gray-800 ${compact ? "text-sm" : "text-lg"}`} title={analysis.title}>
              {analysis.title}
            </h1>
            {!compact && (
              <p className="mt-0.5 text-xs text-gray-500">
                {tender?.department ?? "—"} · Tender {analysis.tenderId}
                {tender?.estimatedCost != null && <> · estimate {tmoney(tender.estimatedCost)}</>}
              </p>
            )}
          </div>

          <div className={`items-center gap-2 ${compact ? "hidden" : "flex"}`}>
            {tender && (
              <Link
                href={`/tender/${tender.stage === "SORTING" ? "sorting" : tender.stage === "RESEARCH" ? "research" : "applied"}`}
                className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-xs text-gray-600 transition-colors duration-150 hover:bg-gray-50"
              >
                Open in pipeline <ArrowUpRight size={12} />
              </Link>
            )}
            {tender?.projectId != null && tender.projectId > 0 && (
              <Link
                href={`/project/${tender.projectId}`}
                className="inline-flex items-center gap-1 rounded-lg bg-cyan-50 px-3 py-2 text-xs font-medium text-brand-accent ring-1 ring-cyan-600/20 ring-inset transition-colors duration-150 hover:bg-cyan-100"
              >
                <FolderPlus size={12} /> Project #{tender.projectId}
              </Link>
            )}
          </div>
        </header>

        {showCosts && (
          <AnalysisVerdictBar
            totals={totals!}
            bidPct={analysis.bidPct}
            onBidChange={(v) => setBidPct(analysis.id, v)}
            compact={compact}
          />
        )}

        <nav className="flex gap-1 overflow-x-auto border-b border-gray-200">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`shrink-0 border-b-2 px-3.5 text-sm transition-colors duration-150 ${compact ? "py-1.5" : "py-2.5"} ${
                current === t
                  ? "border-brand-accent font-medium text-brand-accent"
                  : "border-transparent text-gray-500 hover:text-gray-800"
              }`}
            >
              {t}
            </button>
          ))}
        </nav>
        </div>
        </div>
        </div>

        {current === "Items" && <AnalysisItemsTab analysis={analysis} totals={totals!} showCosts={showCosts} />}
        {current === "Scenarios" && <AnalysisScenariosTab analysis={analysis} />}
        {current === "Rate library" && <AnalysisLibraryTab analysis={analysis} />}
        {current === "Materials" && <AnalysisResourceTab key="m" analysis={analysis} kind="MATERIAL" />}
        {current === "Labour" && <AnalysisResourceTab key="l" analysis={analysis} kind="LABOUR" />}
      </div>
    </TenderShell>
  );
}

function BackLink() {
  return (
    <Link
      href="/tender/analysis"
      className="inline-flex items-center gap-1 text-xs text-gray-500 transition-colors duration-150 hover:text-brand-accent"
    >
      <ChevronLeft size={13} /> All analyses
    </Link>
  );
}
