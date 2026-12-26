"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { Select } from "@/components/Select";
import { SortTh } from "@/components/vyapar/SortTh";
import { DailyPanel } from "@/components/equipment/DailyPanel";
import { Alerts, Dash, Empty, IDLE_AFTER, Loading, OwnerTag, Problem, Remaining, Stat, Tabs } from "@/components/equipment/EquipmentBits";
import { MachineForm, useEquipmentCosts } from "@/components/equipment/EquipmentForms";
import { ReportPanel, ServicesPanel, UnbilledPanel, useMachines } from "@/components/equipment/MoneyPanels";
import { machineName, mileageText, num2, unitShort } from "@/lib/equipmentApi";
import type { Equipment } from "@/lib/equipmentApi";
import { useProjects } from "@/lib/useProjects";
import { useCan } from "@/lib/permissions";
import { useTableSort } from "@/lib/useTableSort";
import { bookDate, inr } from "@/lib/format";
import { useVyaparProjectId } from "@/lib/projectScope";
import { exportRowsToCsv } from "@/lib/vyaparExport";
import { FileSpreadsheet, Plus, Search } from "lucide-react";

type View = "MACHINES" | "DAILY" | "SERVICE" | "UNBILLED" | "REPORT";
type Show = "active" | "attention" | "site" | "free" | "inactive" | "all";

const needsAttention = (e: Equipment) =>
  e.active && (["OVERDUE", "DUE_SOON"].includes(e.service.status) || (e.paperStatus != null && e.paperStatus !== "OK") || e.overConsuming || (e.idleDays ?? 0) >= IDLE_AFTER || (e.remainingFuel != null && Number(e.remainingFuel) < 0));
const SHOW: Record<Show, (e: Equipment) => boolean> = {
  active: (e) => e.active, attention: needsAttention, site: (e) => e.active && e.activeProjectIds.length > 0, free: (e) => e.active && e.activeProjectIds.length === 0, inactive: (e) => !e.active, all: () => true,
};
const SORT = {
  name: (e: Equipment) => e.name.toLowerCase(), vendor: (e: Equipment) => (e.vendorName ?? "").toLowerCase(), used: (e: Equipment) => Number(e.usedQty), fuel: (e: Equipment) => e.remainingFuel,
  mileage: (e: Equipment) => e.actualMileage, unbilled: (e: Equipment) => Number(e.unbilledRent ?? 0), last: (e: Equipment) => e.lastUsedOn,
};

/** Equipment for the whole company (or the header's project): machines, the day's log, services, unbilled rent, reports. */
export default function EquipmentPage() {
  const router = useRouter();
  const can = useCan();
  const costs = useEquipmentCosts();
  const projectId = useVyaparProjectId() ?? null;
  const { projects } = useProjects();
  const projectName = useMemo(() => new Map(projects.map((p) => [Number(p.id), p.name])), [projects]);
  const { items, error, reload } = useMachines(projectId);
  const [view, setView] = useState<View>("MACHINES");
  const [show, setShow] = useState<Show>("active");
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);

  const all = useMemo(() => items ?? [], [items]);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((e) => SHOW[show](e) && (!q || [e.name, e.code, e.vendorName, e.category, e.make, e.model].some((x) => (x ?? "").toLowerCase().includes(q))));
  }, [all, show, search]);
  const { sorted, sortKey, sortDir, toggle } = useTableSort(rows, SORT, { key: "name", dir: "asc" });
  const count = (s: Show) => all.filter(SHOW[s]).length;
  const sites = (e: Equipment) => e.activeProjectIds.map((p) => projectName.get(p) ?? `#${p}`).join(", ");
  const th = (label: string, key: string, right = false) => <SortTh label={label} sortKey={key} activeKey={sortKey} dir={sortDir} onSort={toggle} align={right ? "right" : "left"} className="px-3" />;

  const exportCsv = () =>
    exportRowsToCsv(
      "equipment",
      ["Equipment", "Number", "Make", "Model", "Category", "Type", "Vendor", "On site", "Unit", "Used", "Remaining fuel (L)", "Mileage", "Service", "Last used", ...(costs ? ["Unbilled rent"] : [])],
      sorted.map((e) => [e.name, e.code ?? "", e.make ?? "", e.model ?? "", e.category ?? "", e.ownership === "RENTED" ? "Rented" : "Owned", e.vendorName ?? "", sites(e), e.unit, Number(e.usedQty), e.remainingFuel ?? "", e.actualMileage ?? "", e.service.status.replace("_", " ").toLowerCase(), e.lastUsedOn ?? "", ...(costs ? [Number(e.unbilledRent ?? 0)] : [])]),
    );

  return (
    <AppShell title="Equipment">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <Tabs value={view} onChange={setView} options={[{ value: "MACHINES", label: "Machines" }, { value: "DAILY", label: "Daily" }, { value: "SERVICE", label: "Service" }, ...(costs ? [{ value: "UNBILLED" as const, label: "Unbilled" }] : []), { value: "REPORT", label: "Reports" }]} />
          {view === "MACHINES" && (
            <div className="ml-auto flex items-center gap-2">
              <button onClick={exportCsv} className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 hover:bg-gray-50"><FileSpreadsheet size={14} /> Export</button>
              {can("EQUIPMENT:CREATE") && <button onClick={() => setAdding(true)} className="flex items-center gap-1.5 rounded-lg bg-brand-accent px-3.5 py-2 text-sm font-semibold text-white hover:opacity-90"><Plus size={15} /> New equipment</button>}
            </div>
          )}
        </div>

        {view === "DAILY" && (projectId ? <DailyPanel key={projectId} projectId={projectId} /> : <Empty title="Pick a project">The daily log is for one site. Choose it in the project list at the top.</Empty>)}
        {view === "UNBILLED" && costs && <UnbilledPanel projectId={projectId} />}
        {view === "REPORT" && <ReportPanel projectId={projectId} />}
        {error && (view === "MACHINES" || view === "SERVICE") && <Problem text={error} />}
        {!items && !error && (view === "MACHINES" || view === "SERVICE") && <Loading what="equipment" />}
        {view === "SERVICE" && items && <ServicesPanel projectId={projectId} machines={all} onChanged={() => void reload()} />}

        {view === "MACHINES" && items && (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Active machines" value={String(count("active"))} hint={`${all.filter((e) => e.active && e.ownership === "RENTED").length} rented · ${all.filter((e) => e.active && e.ownership === "OWNED").length} owned`} onClick={() => setShow("active")} />
              <Stat label="On a site now" value={String(count("site"))} hint={`${count("free")} not on any site`} onClick={() => setShow("site")} />
              <Stat label="Need attention" value={String(count("attention"))} hint="service, papers, fuel or idle" onClick={() => setShow("attention")} />
              {costs ? <Stat label="Unbilled rent" value={inr(all.reduce((s, e) => s + Number(e.unbilledRent ?? 0), 0))} onClick={() => setView("UNBILLED")} /> : <Stat label="Hours run" value={num2(all.reduce((s, e) => s + Number(e.usedHours), 0))} />}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 focus-within:border-brand-accent">
                <Search size={15} className="text-gray-400" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, number, vendor" className="w-full bg-transparent text-sm outline-none" />
              </div>
              <div className="w-48"><Select value={show} onChange={(v) => setShow(v as Show)} options={[{ value: "active", label: "Active" }, { value: "site", label: "On a site" }, { value: "free", label: "Not on any site" }, { value: "attention", label: "Need attention" }, { value: "inactive", label: "Inactive" }, { value: "all", label: "All" }]} /></div>
            </div>
            {sorted.length === 0 ? <Empty title={all.length === 0 ? "No equipment yet" : "No machine matches"}>{all.length === 0 && "Add the JCBs, tractors and breakers the sites use, then assign them to a project."}</Empty> : (
              <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
                <table className="w-full min-w-[980px] border-collapse text-sm">
                  <thead><tr className="border-b border-gray-100 bg-gray-50 text-left text-xs text-gray-500">{th("Equipment", "name")}{th("Vendor", "vendor")}<th className="px-3 py-2 font-medium">On site</th>{th("Ran", "used", true)}{th("Remaining fuel", "fuel", true)}{th("Mileage", "mileage", true)}{costs && th("Unbilled rent", "unbilled", true)}{th("Last used", "last")}</tr></thead>
                  <tbody>
                    {sorted.map((e) => (
                      <tr key={e.id} onClick={() => router.push(`/equipment/${e.id}`)} className="cursor-pointer border-b border-gray-50 last:border-b-0 hover:bg-cyan-50/40">
                        <td className="px-3 py-2.5"><div className="font-medium text-gray-800">{machineName(e)}</div><div className="mt-0.5 flex flex-wrap gap-1"><OwnerTag e={e} /><Alerts e={e} /></div></td>
                        <td className="px-3 py-2.5 text-gray-700">{e.vendorName ?? <Dash />}</td>
                        <td className="px-3 py-2.5 text-xs text-gray-600">{sites(e) || <Dash />}</td>
                        <td className="px-3 py-2.5 text-right font-medium tabular-nums text-gray-800">{num2(e.usedQty)} {unitShort(e.unit)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-gray-700"><Remaining e={e} /></td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-gray-700">{mileageText(e.actualMileage, e.unit, e.mileageBasis)}</td>
                        {costs && <td className="px-3 py-2.5 text-right tabular-nums text-gray-700">{Number(e.unbilledRent) > 0 ? inr(Number(e.unbilledRent)) : <Dash />}</td>}
                        <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{e.lastUsedOn ? bookDate(e.lastUsedOn) : <Dash />}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
      {adding && <MachineForm onClose={() => setAdding(false)} onSaved={(e) => router.push(`/equipment/${e.id}`)} />}
    </AppShell>
  );
}
