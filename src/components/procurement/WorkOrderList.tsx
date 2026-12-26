"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Hammer, Plus, Search } from "lucide-react";
import { ProcurementShell, ProcurementEmpty, ProcurementHeader } from "@/components/procurement/ProcurementShell";
import { Spinner } from "@/components/Spinner";
import { Select } from "@/components/Select";
import { useWorkOrders } from "@/lib/useWorkOrders";
import { useProjects } from "@/lib/useProjects";
import { WORK_ORDER_STATUS_CLS } from "@/lib/procurementConfig";
import { WORK_ORDER_STATUSES } from "@/lib/workOrderApi";
import { inr } from "@/lib/format";
import { FitText } from "@/components/FitText";
import type { WorkOrder } from "@/lib/workOrderApi";

const privateBilled = (w: WorkOrder) => w.bills.reduce((t, b) => t + (b.privateBook ? b.amount : 0), 0);

/**
 * Work orders — subcontracts out to labour contractors. Procurement's screen, and (with `priv`) the
 * one below Settings in the private books.
 *
 * The columns are the ones the client already reads on the tool they pay for: contractor, project,
 * title, progress, order value, billed value. Two are ours and earn their place:
 *
 *  - **Billed against order, drawn.** The question on a subcontract is never "what is it worth", it
 *    is "how much of it have we already paid out" — so the bar is the answer and the rupees are the
 *    detail. A contractor billed past his order turns rose, which is the one case worth a colour.
 *  - **Physical progress is weighted by value**, computed server-side. A line 90% done worth ₹4.4L
 *    counts for more than one 100% done worth ₹3,600; averaging the percentages would report an
 *    order as half finished with nearly all the money still in the ground.
 */
export function WorkOrderList({ priv = false }: {
  /** Inside the private books: the same orders, view only, with what is billed privately. */
  priv?: boolean;
}) {
  const router = useRouter();
  const { workOrders, loading, error } = useWorkOrders();
  const { projects } = useProjects();

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [vendor, setVendor] = useState("all");
  const [project, setProject] = useState("all");
  // Newest-created first by default: the order Onsite opens its work-order list in.
  const [sortBy, setSortBy] = useState("created-desc");

  const vendors = useMemo(
    () => [...new Set(workOrders.map((w) => w.vendorName))].sort((a, b) => a.localeCompare(b)),
    [workOrders],
  );

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = workOrders.filter((w) => {
      if (status !== "all" && w.status !== status) return false;
      if (vendor !== "all" && w.vendorName !== vendor) return false;
      if (project !== "all" && String(w.projectId ?? "") !== project) return false;
      if (!q) return true;
      return [w.woNo, w.title, w.vendorName].some((f) => f?.toLowerCase().includes(q));
    });
    const created = (w: (typeof list)[number]) => `${w.createdAt ?? ""}#${String(w.id).padStart(12, "0")}`;
    const by: Record<string, (a: (typeof list)[number], b: (typeof list)[number]) => number> = {
      "created-desc": (a, b) => created(b).localeCompare(created(a)),
      "created-asc": (a, b) => created(a).localeCompare(created(b)),
      "date-desc": (a, b) => (b.woDate ?? "").localeCompare(a.woDate ?? ""),
      "value-desc": (a, b) => b.orderValue - a.orderValue,
      "billed-desc": (a, b) => b.billedValue - a.billedValue,
      "progress-desc": (a, b) => b.physicalProgress - a.physicalProgress,
      "number-desc": (a, b) => b.woNo.localeCompare(a.woNo, undefined, { numeric: true }),
    };
    return [...list].sort(by[sortBy] ?? by["created-desc"]);
  }, [workOrders, search, status, vendor, project, sortBy]);
  const projectIds = useMemo(
    () => new Set(workOrders.map((w) => w.projectId).filter((p) => p != null)),
    [workOrders],
  );

  const totals = useMemo(
    () =>
      rows.reduce(
        (t, w) => ({
          value: t.value + w.orderValue,
          billed: t.billed + w.billedValue,
          retention: t.retention + w.retentionHeld,
          priv: t.priv + privateBilled(w),
        }),
        { value: 0, billed: 0, retention: 0, priv: 0 },
      ),
    [rows],
  );

  const projectName = (id: number | null) => projects.find((p) => p.id === String(id))?.name ?? "—";

  const Shell = priv ? Fragment : ProcurementShell;
  return (
    <Shell>
      <ProcurementHeader
        title="Work Orders"
        subtitle={priv ? "Open an order to add its private bills. Normal bills are shown for reference." : "Work given out to subcontractors — what it is worth, and how much of it has been billed."}
        right={priv ? undefined :
          <Link
            href="/procurement/work-order/build"
            className="flex items-center gap-1.5 rounded-lg bg-brand-accent px-4 py-2.5 text-sm font-medium text-white transition-opacity duration-150 hover:opacity-90"
          >
            <Plus size={15} /> New Work Order
          </Link>
        }
      />

      {error && <div className="mb-3 rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-600">{error}</div>}

      {loading ? (
        <div className="flex min-h-[240px] items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white text-sm text-gray-400">
          <Spinner size={16} className="text-brand-accent" /> Loading work orders…
        </div>
      ) : workOrders.length === 0 ? (
        <ProcurementEmpty
          icon={Hammer}
          title="No work orders yet"
          hint="Raise one when work is given to a subcontractor — plastering, fabrication, pipe laying."
          action={priv ? undefined :
            <Link
              href="/procurement/work-order/build"
              className="flex items-center gap-1.5 rounded-lg bg-brand-accent px-4 py-2.5 text-sm font-medium text-white transition-opacity duration-150 hover:opacity-90"
            >
              <Plus size={15} /> New Work Order
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {/* Money across everything on screen, so the filters answer a question rather than just narrowing a list. */}
          <div className={`grid gap-3 ${priv ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
            <Stat label="Order value" value={inr(totals.value)} tone="brand" />
            <Stat
              label="Billed so far"
              value={inr(totals.billed)}
              hint={totals.value > 0 ? `${Math.round((totals.billed / totals.value) * 100)}% of order value` : undefined}
              tone="emerald"
            />
            {priv && <Stat label="Billed privately" value={inr(totals.priv)} hint={`${inr(totals.billed - totals.priv)} normal`} tone="brand" />}
            <Stat label="Retention held" value={inr(totals.retention)} hint="Money kept back on bills" tone="amber" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-1 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 transition-colors duration-150 focus-within:border-cyan-400 sm:max-w-xs">
              <Search size={14} className="text-gray-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search order, title or contractor"
                className="w-full bg-transparent text-sm outline-none"
              />
            </div>
            <Select
              value={status}
              onChange={setStatus}
              size="sm"
              className="w-40"
              options={[{ value: "all", label: "All statuses" }, ...WORK_ORDER_STATUSES.map((s) => ({ value: s, label: s }))]}
            />
            <Select
              value={vendor}
              onChange={setVendor}
              size="sm"
              className="w-48"
              options={[{ value: "all", label: "All contractors" }, ...vendors.map((v) => ({ value: v, label: v }))]}
            />
            <Select
              value={project}
              onChange={setProject}
              size="sm"
              className="w-56"
              options={[
                { value: "all", label: "All projects" },
                ...projects
                  .filter((p) => projectIds.has(Number(p.id)))
                  .map((p) => ({ value: String(p.id), label: p.name })),
              ]}
            />
            <Select
              value={sortBy}
              onChange={setSortBy}
              size="sm"
              className="w-52"
              options={[
                { value: "created-desc", label: "Sort: Newest first" },
                { value: "created-asc", label: "Sort: Oldest first" },
                { value: "date-desc", label: "Sort: Order date, latest" },
                { value: "value-desc", label: "Sort: Order value, high" },
                { value: "billed-desc", label: "Sort: Billed, high" },
                { value: "progress-desc", label: "Sort: Progress, high" },
                { value: "number-desc", label: "Sort: Number" },
              ]}
            />
          </div>

          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
            <table className="min-w-full text-sm">
              <thead className="border-b border-gray-200 bg-gray-50 text-left text-[11px] font-semibold tracking-wide text-gray-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Work order</th>
                  <th className="px-4 py-3">Sub contractor</th>
                  <th className="px-4 py-3">Project</th>
                  <th className="px-4 py-3">Physical progress</th>
                  <th className="px-4 py-3 text-right">Order value</th>
                  <th className="px-4 py-3">Billed</th>
                  {priv && <th className="px-4 py-3 text-right">Private</th>}
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-sm text-gray-400">
                      Nothing matches those filters.
                    </td>
                  </tr>
                )}
                {rows.map((w) => {
                  const billedPct = w.orderValue > 0 ? (w.billedValue / w.orderValue) * 100 : 0;
                  const overBilled = w.billedValue > w.orderValue && w.orderValue > 0;
                  return (
                    // The whole row opens the work order — the WO number alone was a small target,
                    // and everything else on the row belongs to the same record.
                    <tr
                      key={w.id}
                      onClick={() => router.push(`${priv ? "/vyapar/work-orders" : "/procurement/work-order"}/${w.id}`)}
                      title={`Open ${w.woNo}`}
                      className="cursor-pointer align-top transition-colors duration-150 hover:bg-cyan-50/30"
                    >
                      <td className="px-4 py-3">
                        <span className="font-medium text-brand-accent">{w.woNo}</span>
                        <div className="text-xs text-gray-500">{w.title}</div>
                        <div className="text-[11px] text-gray-400">{w.woDate}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-gray-800">{w.vendorName}</div>
                        {w.vendorPhone && <div className="text-[11px] text-gray-400">{w.vendorPhone}</div>}
                      </td>
                      <td className="max-w-[220px] px-4 py-3 text-xs text-gray-600">{projectName(w.projectId)}</td>
                      <td className="px-4 py-3">
                        <Bar percent={w.physicalProgress} tone="sky" />
                        <div className="mt-1 text-[11px] text-gray-500 tabular-nums">
                          {w.physicalProgress.toFixed(0)}% · {inr(w.workDoneValue)} done
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-medium whitespace-nowrap text-gray-800 tabular-nums">
                        {inr(w.orderValue)}
                      </td>
                      <td className="px-4 py-3">
                        <Bar percent={billedPct} tone={overBilled ? "rose" : "emerald"} />
                        <div className="mt-1 text-[11px] tabular-nums">
                          <span className={overBilled ? "font-medium text-rose-700" : "text-gray-600"}>
                            {inr(w.billedValue)}
                          </span>
                          <span className="text-gray-400">
                            {" "}
                            · {overBilled ? `${inr(-w.outstanding)} over` : `${inr(w.outstanding)} left`}
                          </span>
                        </div>
                      </td>
                      {priv && <td className="px-4 py-3 text-right font-medium whitespace-nowrap text-gray-800 tabular-nums">{privateBilled(w) ? inr(privateBilled(w)) : "—"}</td>}
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${
                            WORK_ORDER_STATUS_CLS[w.status] ?? WORK_ORDER_STATUS_CLS.Draft
                          }`}
                        >
                          {w.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Shell>
  );
}

function Bar({ percent, tone }: { percent: number; tone: "sky" | "emerald" | "rose" }) {
  const width = Math.max(0, Math.min(100, percent));
  const fill = tone === "sky" ? "bg-sky-500" : tone === "emerald" ? "bg-emerald-500" : "bg-rose-500";
  return (
    <div className="h-1.5 w-28 overflow-hidden rounded-full bg-gray-100">
      <div className={`h-full rounded-full ${fill}`} style={{ width: `${width}%` }} />
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone: "brand" | "emerald" | "amber";
}) {
  const ring =
    tone === "emerald" ? "border-emerald-200 bg-emerald-50/50" : tone === "amber" ? "border-amber-200 bg-amber-50/50" : "border-gray-200 bg-white";
  return (
    <div className={`rounded-xl border p-3 ${ring}`}>
      <div className="text-[11px] font-medium tracking-wide text-gray-500 uppercase">{label}</div>
      <FitText className="mt-0.5 text-lg font-semibold text-gray-900 tabular-nums">{value}</FitText>
      {hint && <div className="text-[11px] text-gray-500">{hint}</div>}
    </div>
  );
}
