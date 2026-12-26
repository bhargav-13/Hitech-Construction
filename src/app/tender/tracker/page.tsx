"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { TenderShell, TenderEmpty } from "@/components/tender/TenderShell";
import { StepEditor } from "@/components/tender/StepEditor";
import { TrackerDetail } from "@/components/tender/TrackerDetail";
import { MilestoneForm } from "@/components/tender/MilestoneForm";
import { ProgressRing } from "@/components/tender/ProgressRing";
import { ImportDialog } from "@/components/vyapar/ImportDialog";
import { milestoneImportConfig } from "@/lib/tenderImportConfigs";
import { exportRowsToCsv } from "@/lib/vyaparExport";
import { useTenderStore } from "@/lib/tenderStore";
import { milestoneStatus } from "@/lib/tenderHelpers";
import type { Tender, TenderMilestones, TrackerStep } from "@/lib/tenderTypes";
import { tval } from "@/lib/tenderHelpers";
import { Download, ListChecks, Plus, Search, SlidersHorizontal, Upload } from "lucide-react";

type Filter = "ALL" | "OPEN" | "DONE";

export default function TenderTrackerPage() {
  return (
    // useSearchParams (?open=<tender id>) needs a Suspense boundary above it.
    <Suspense fallback={null}>
      <TenderTracker />
    </Suspense>
  );
}

function TenderTracker() {
  const openTender = useSearchParams().get("open");
  const milestones = useTenderStore((s) => s.milestones);
  const tenders = useTenderStore((s) => s.tenders);
  const steps = useTenderStore((s) => s.milestoneSteps);
  const addMilestoneStep = useTenderStore((s) => s.addMilestoneStep);
  const removeMilestoneStep = useTenderStore((s) => s.removeMilestoneStep);
  const renameMilestoneStep = useTenderStore((s) => s.renameMilestoneStep);
  const addMilestone = useTenderStore((s) => s.addMilestone);
  const removeMilestone = useTenderStore((s) => s.removeMilestone);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [editingSteps, setEditingSteps] = useState(false);
  const [importing, setImporting] = useState(false);
  const importConfig = useMemo(() => milestoneImportConfig(addMilestone), [addMilestone]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Add / edit a tracker record.
  const [formOpen, setFormOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<TenderMilestones | null>(null);

  // Each milestone row links back to a tender by its portal tender ID, so the detail can open the
  // full tender.
  const tenderByPortalId = useMemo(() => {
    const map = new Map<string, Tender>();
    for (const t of tenders) if (t.tenderId) map.set(t.tenderId, t);
    return map;
  }, [tenders]);

  const searched = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return milestones;
    return milestones.filter((m) => (m.nameOfWork ?? "").toLowerCase().includes(q) || (m.tenderId ?? "").toLowerCase().includes(q));
  }, [milestones, search]);

  const counts = useMemo(() => {
    let done = 0;
    for (const m of searched) if (milestoneStatus(m, steps).complete) done++;
    return { ALL: searched.length, OPEN: searched.length - done, DONE: done };
  }, [searched, steps]);

  const filtered = useMemo(() => {
    if (filter === "ALL") return searched;
    return searched.filter((m) => milestoneStatus(m, steps).complete === (filter === "DONE"));
  }, [searched, filter, steps]);

  // Selection is a preference resolved against the current filter, so it never points at a hidden
  // or removed row and always falls back to the first match. A newly added record lands at the top,
  // so it is the one shown even after the server swaps its temporary id.
  const selected = filtered.find((m) => m.id === selectedId) ?? (selectedId ? undefined : filtered.find((m) => m.tenderId === openTender)) ?? filtered[0] ?? null;

  return (
    <TenderShell>
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-gray-800">Status Tracker</h1>
            <p className="text-sm text-gray-500">Pick a tender on the left; its stage checklist opens on the right — click a stage to toggle it.</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setImporting(true)}
              className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 transition-colors hover:bg-gray-50"
            >
              <Upload size={14} /> Import
            </button>
            <button
              onClick={() =>
                exportRowsToCsv(
                  "tender-status-tracker",
                  ["Name of Work", "Tender ID", "Work Start Date", "Progress note", "Status", "Current stage", ...steps.map((s) => s.label)],
                  filtered.map((m) => {
                    const st = milestoneStatus(m, steps);
                    return [
                      m.nameOfWork,
                      m.tenderId,
                      m.workStartDate,
                      m.progress,
                      st.complete ? "Complete" : `In Progress (${st.pct}%)`,
                      st.current?.label ?? "",
                      ...steps.map((s) => (m[s.key] === true ? "Yes" : "No")),
                    ];
                  }),
                )
              }
              className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 transition-colors hover:bg-gray-50"
            >
              <Download size={14} /> Export
            </button>
            <button
              onClick={() => setEditingSteps((v) => !v)}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm transition-colors ${
                editingSteps ? "border-brand-accent bg-cyan-50 text-brand-accent" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
              }`}
            >
              <SlidersHorizontal size={14} /> Edit steps
            </button>
            <button
              onClick={() => {
                setEditingRecord(null);
                setFormOpen(true);
              }}
              className="flex items-center gap-1.5 rounded-lg bg-brand-accent px-3 py-2 text-sm font-medium text-white transition-all duration-150 hover:opacity-90 active:scale-95"
            >
              <Plus size={14} /> Add tender
            </button>
            <div className="text-sm text-gray-500">{filtered.length} tenders</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-[240px] flex-1 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 transition-colors duration-150 focus-within:border-cyan-500">
            <Search size={15} className="text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name of work or tender ID"
              className="w-full bg-transparent text-sm outline-none"
            />
          </div>
          <div className="flex rounded-lg border border-gray-200 bg-white p-0.5 text-xs">
            {(
              [
                ["ALL", "All"],
                ["OPEN", "In progress"],
                ["DONE", "Complete"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                aria-pressed={filter === key}
                className={`rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                  filter === key ? "bg-cyan-50 text-brand-accent" : "text-gray-500 hover:text-gray-700"
                }`}
              >
                {label} <span className="text-gray-400">{counts[key]}</span>
              </button>
            ))}
          </div>
        </div>

        {editingSteps && (
          <StepEditor title="milestone" steps={steps} onAdd={addMilestoneStep} onRemove={removeMilestoneStep} onRename={renameMilestoneStep} />
        )}

        {filtered.length === 0 ? (
          <TenderEmpty
            icon={ListChecks}
            title={milestones.length === 0 ? "No tenders tracked" : "No matching tenders"}
            hint={milestones.length === 0 ? "Use Add tender or Import to start tracking." : "Try a different search or filter."}
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-[340px_1fr] lg:items-start">
            {/* Left: the list of tender boxes */}
            <div className="space-y-2 lg:max-h-[calc(100vh-230px)] lg:overflow-y-auto lg:pr-1">
              {filtered.map((m) => (
                <MilestoneBox key={m.id} m={m} steps={steps} active={selected?.id === m.id} onSelect={() => setSelectedId(m.id)} />
              ))}
            </div>

            {/* Right: the selected tender's checklist, re-animated on each selection change */}
            <div className="lg:sticky lg:top-4">
              {selected ? (
                <div key={selected.id} className="animate-fade-in">
                  <TrackerDetail
                    milestone={selected}
                    tender={selected.tenderId ? tenderByPortalId.get(selected.tenderId) : undefined}
                    onEdit={() => {
                      setEditingRecord(selected);
                      setFormOpen(true);
                    }}
                    onDelete={() => {
                      if (window.confirm("Remove this tender from the status tracker?")) {
                        removeMilestone(selected.id);
                        setSelectedId(null);
                      }
                    }}
                  />
                </div>
              ) : (
                <TenderEmpty icon={ListChecks} title="Select a tender" hint="Choose one on the left to see its stages." />
              )}
            </div>
          </div>
        )}
      </div>

      {formOpen && <MilestoneForm milestone={editingRecord ?? undefined} onClose={() => setFormOpen(false)} />}
      {importing && <ImportDialog config={importConfig} onClose={() => setImporting(false)} onImported={() => setImporting(false)} />}
    </TenderShell>
  );
}

/** A compact, selectable box in the left list. */
function MilestoneBox({ m, steps, active, onSelect }: { m: TenderMilestones; steps: TrackerStep[]; active: boolean; onSelect: () => void }) {
  const st = milestoneStatus(m, steps);
  return (
    <button
      onClick={onSelect}
      aria-current={active ? "true" : undefined}
      className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-all duration-150 ${
        active ? "border-brand-accent bg-cyan-50/50 ring-1 ring-inset ring-brand-accent/30" : "border-gray-200 bg-white hover:border-cyan-300 hover:bg-gray-50"
      }`}
    >
      <ProgressRing pct={st.pct} size={38} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-gray-800" title={m.nameOfWork ?? ""}>
          {tval(m.nameOfWork)}
        </div>
        <div className="truncate text-[11px] text-gray-400">
          Tender ID {tval(m.tenderId)} ·{" "}
          {st.complete ? <span className="text-emerald-600">Complete</span> : <span className="text-amber-700">{st.current?.label ?? "In progress"}</span>}
        </div>
        <div className="mt-0.5 text-[11px] text-gray-400">
          {st.done}/{st.total} complete
        </div>
      </div>
    </button>
  );
}
