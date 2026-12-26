"use client";

import Link from "next/link";
import { useTenderStore } from "@/lib/tenderStore";
import type { Tender, TenderMilestones } from "@/lib/tenderTypes";
import { milestoneStatus, noteText, tdate, tval } from "@/lib/tenderHelpers";
import { ProgressRing } from "@/components/tender/ProgressRing";
import { StepEditor } from "@/components/tender/StepEditor";
import { FitText } from "@/components/FitText";
import { ArrowUpRight, CalendarDays, Check, CheckCheck, ListChecks, NotebookPen, Pencil, RotateCcw, Trash2 } from "lucide-react";

/**
 * Status-tracker detail for one tender's milestone checklist — the right-hand panel of the
 * Status Tracker page (it used to be a drawer). Highlights the current stage (the first step still
 * pending), counts what is left, and lets each step be toggled, all at once or one by one.
 */
export function TrackerDetail({
  milestone,
  tender,
  onEdit,
  onDelete,
}: {
  milestone: TenderMilestones;
  tender?: Tender;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const steps = useTenderStore((s) => s.milestoneSteps);
  const toggleMilestone = useTenderStore((s) => s.toggleMilestone);
  const updateMilestone = useTenderStore((s) => s.updateMilestone);
  const addMilestoneStep = useTenderStore((s) => s.addMilestoneStep);
  const removeMilestoneStep = useTenderStore((s) => s.removeMilestoneStep);
  const renameMilestoneStep = useTenderStore((s) => s.renameMilestoneStep);
  // Read live so toggles reflect immediately after a mutation.
  const m = useTenderStore((s) => s.milestones.find((x) => x.id === milestone.id)) ?? milestone;
  const st = milestoneStatus(m, steps);

  // One update (one save) for the whole list rather than a request per step.
  function setAll(value: boolean) {
    if (!value && !window.confirm("Clear every stage for this tender?")) return;
    updateMilestone(m.id, Object.fromEntries(steps.map((s) => [s.key, value])));
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      {/* Header: identity + actions on the left, progress on the right */}
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-gray-800" title={m.nameOfWork ?? ""}>
            {tval(m.nameOfWork)}
          </h3>
          <p className="text-[11px] text-gray-400">Tender ID {tval(m.tenderId)}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {tender && (
              <Link
                href={`/tender/${routeForStage(tender)}?open=${tender.id}`}
                className="inline-flex items-center gap-1 rounded-full bg-cyan-50 px-2 py-0.5 text-[11px] font-medium text-brand-accent ring-1 ring-inset ring-cyan-600/20 hover:bg-cyan-100"
              >
                Open full tender <ArrowUpRight size={11} />
              </Link>
            )}
            <button onClick={onEdit} className="inline-flex items-center gap-1 rounded-full border border-gray-200 px-2 py-0.5 text-[11px] text-gray-600 hover:bg-gray-50">
              <Pencil size={11} /> Edit
            </button>
            <button onClick={onDelete} className="inline-flex items-center gap-1 rounded-full border border-rose-200 px-2 py-0.5 text-[11px] text-rose-600 hover:bg-rose-50">
              <Trash2 size={11} /> Remove
            </button>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <ProgressRing pct={st.pct} size={44} />
          <span className={`max-w-[120px] text-[11px] leading-tight ${st.complete ? "text-emerald-600" : "text-gray-500"}`}>
            {st.complete ? "Complete" : "In Progress"}
          </span>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Complete" value={`${st.done}/${st.total}`} tone={st.pending === 0 ? "emerald" : "gray"} />
        <Stat label="Pending" value={String(st.pending)} tone={st.pending === 0 ? "emerald" : "amber"} />
        <Stat label="Progress" value={`${st.pct}%`} tone={st.complete ? "emerald" : "gray"} />
      </div>

      <div className="mt-3 rounded-xl border border-gray-100 bg-gray-50/60 p-3 text-sm">
        {st.current ? (
          <span className="text-gray-600">
            Current stage: <span className="font-semibold text-amber-700">{st.current.label}</span>
            <span className="text-gray-400">
              {" "}
              · {st.pending} stage{st.pending === 1 ? "" : "s"} pending
            </span>
          </span>
        ) : st.pending > 0 ? (
          // Complete by the Work Order rule with an optional step still open — say so honestly.
          <span className="text-gray-600">
            <span className="font-medium text-emerald-600">Complete — Work Order issued</span>
            <span className="text-gray-400">
              {" "}
              · {st.pending} optional stage{st.pending === 1 ? "" : "s"} left open
            </span>
          </span>
        ) : (
          <span className="font-medium text-emerald-600">All stages complete 🎉</span>
        )}
      </div>

      {(m.workStartDate || noteText(m.progress)) && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
          {m.workStartDate && (
            <span className="flex items-center gap-1.5">
              <CalendarDays size={13} /> Work start at {tdate(m.workStartDate)}
            </span>
          )}
          {noteText(m.progress) && (
            <span className="flex items-center gap-1.5">
              <NotebookPen size={13} /> {noteText(m.progress)}
            </span>
          )}
        </div>
      )}

      {/* The checklist — the current stage is ringed so it stands out. */}
      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-gray-400 uppercase">
            <ListChecks size={13} /> Stages
          </span>
          {steps.length > 0 && (
            <div className="flex items-center gap-3 text-[11px] font-medium">
              <button onClick={() => setAll(true)} disabled={st.pending === 0} className="flex items-center gap-1 text-emerald-600 hover:underline disabled:cursor-default disabled:text-gray-300 disabled:no-underline">
                <CheckCheck size={12} /> Mark all done
              </button>
              <button onClick={() => setAll(false)} disabled={st.done === 0} className="flex items-center gap-1 text-gray-500 hover:underline disabled:cursor-default disabled:text-gray-300 disabled:no-underline">
                <RotateCcw size={11} /> Clear all
              </button>
            </div>
          )}
        </div>
        {steps.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-200 px-3 py-4 text-center text-xs text-gray-400">No stages yet — add one in Manage stages below.</p>
        ) : (
          <div className="divide-y divide-gray-50 rounded-xl border border-gray-100">
            {steps.map((step, i) => {
              const on = m[step.key] === true;
              const isCurrent = i === st.currentIndex;
              return (
                <button
                  key={step.key}
                  onClick={() => toggleMilestone(m.id, step.key)}
                  aria-pressed={on}
                  className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-gray-50 ${
                    isCurrent ? "bg-amber-50/60 ring-1 ring-inset ring-amber-400/40" : ""
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded transition-colors ${
                      on ? "bg-emerald-500 text-white" : "border border-gray-300 text-transparent"
                    }`}
                  >
                    <Check size={12} />
                  </span>
                  <span className={`flex-1 text-[13px] ${on ? "text-gray-500 line-through" : "text-gray-700"}`}>{step.label}</span>
                  {isCurrent && (
                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">Current</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / rename / remove stages on the fly. The list is shared by the whole company. */}
      <div className="mt-5">
        <div className="mb-2 text-[11px] font-semibold tracking-wide text-gray-400 uppercase">Manage stages</div>
        <StepEditor title="stage" steps={steps} onAdd={addMilestoneStep} onRemove={removeMilestoneStep} onRename={renameMilestoneStep} />
      </div>
    </div>
  );
}

function routeForStage(t: Tender): string {
  if (t.stage === "SORTING") return "sorting";
  if (t.stage === "RESEARCH") return "research";
  return "applied";
}

function Stat({ label, value, tone }: { label: string; value: string; tone: "emerald" | "amber" | "gray" }) {
  const text: Record<string, string> = { emerald: "text-emerald-600", amber: "text-amber-600", gray: "text-gray-800" };
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3 text-center">
      <FitText className={`text-lg font-semibold ${text[tone]}`}>{value}</FitText>
      <div className="mt-0.5 text-[11px] text-gray-400">{label}</div>
    </div>
  );
}
