"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Drawer } from "@/components/Drawer";
import { Select } from "@/components/Select";
import { DatePicker } from "@/components/DatePicker";
import { DrawerField } from "@/components/resources/DrawerBits";
import { SortTh } from "@/components/vyapar/SortTh";
import { ServiceForm, useEquipmentCosts, useParties } from "@/components/equipment/EquipmentForms";
import { Dash, Empty, IDLE_AFTER, Loading, Problem, ServiceTag, Stat, Tabs, Tag } from "@/components/equipment/EquipmentBits";
import { SERVICE_LABEL, getReport, listEquipment, listServices, listUnbilled, machineName, makeBill, mileageText, num2, unitShort } from "@/lib/equipmentApi";
import type { Equipment, EquipmentReport, ReportRow, ServiceEntry, UnbilledLine } from "@/lib/equipmentApi";
import { useProjects } from "@/lib/useProjects";
import { useCan } from "@/lib/permissions";
import { useTableSort } from "@/lib/useTableSort";
import { todayIST } from "@/lib/datetime";
import { bookDate, inr } from "@/lib/format";
import { exportRowsToCsv } from "@/lib/vyaparExport";
import { FileSpreadsheet, Plus } from "lucide-react";

function useProjectNames() {
  const { projects } = useProjects();
  return useMemo(() => {
    const m = new Map(projects.map((p) => [Number(p.id), p.name]));
    return (id: number | null) => (id == null ? "No project" : m.get(id) ?? `Project #${id}`);
  }, [projects]);
}
const errText = (e: unknown, what: string) => (e instanceof Error ? e.message : what);
const TH = "px-3 py-2 font-medium";

// ---------------------------------------------------------------- unbilled

const KIND = { RENT: "Rent", FUEL: "Pump fuel", SERVICE: "Service" } as const;
const lineKey = (l: UnbilledLine) => [l.kind, l.equipmentId, l.projectId, l.partyId, l.shiftIds[0], l.usageIds[0], l.fuelIds[0], l.serviceIds[0]].join("|");

/** What the machines cost that no bill covers yet. Tick lines of one vendor and site, and make the purchase bill. */
export function UnbilledPanel({ projectId }: { projectId: number | null }) {
  const can = useCan();
  const pName = useProjectNames();
  const canBill = can(["VYAPAR_PURCHASE_BILL:CREATE", "PROCUREMENT_PURCHASES:CREATE"]);
  const [rows, setRows] = useState<UnbilledLine[] | null>(null);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [billing, setBilling] = useState(false);
  const [made, setMade] = useState<{ id: number; no: string | null; total: number } | null>(null);
  const load = useCallback(async () => {
    try { setRows(await listUnbilled(projectId)); setPicked(new Set()); setError(""); } catch (e) { setError(errText(e, "Couldn't load the unbilled entries.")); }
  }, [projectId]);
  useEffect(() => { void load(); }, [load]);

  if (error && !rows) return <Problem text={error} />;
  if (!rows) return <Loading what="unbilled entries" />;
  const chosen = rows.filter((r) => picked.has(lineKey(r)));
  const first = chosen[0];
  const fits = (r: UnbilledLine) => !first || (r.projectId === first.projectId && (r.partyId === first.partyId || r.partyId == null || chosen.every((c) => c.partyId == null)));
  const toggle = (r: UnbilledLine) => setPicked((p) => { const n = new Set(p); const k = lineKey(r); if (!n.delete(k)) n.add(k); return n; });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-sm text-gray-500">Rent, pump fuel and services with no purchase bill yet. Total <b className="text-gray-800">{inr(rows.reduce((s, r) => s + Number(r.amount), 0))}</b></p>
        {canBill && <button disabled={chosen.length === 0} onClick={() => setBilling(true)} className="rounded-lg bg-brand-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40">Make bill{chosen.length ? ` · ${inr(chosen.reduce((s, r) => s + Number(r.amount), 0))}` : ""}</button>}
      </div>
      {made && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Purchase bill {made.no ?? ""} for {inr(made.total)} is made. <Link href={`/vyapar/purchase?open=${made.id}`} className="font-medium underline">Open it</Link></p>}
      {rows.length === 0 ? <Empty title="Everything is billed" /> : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead><tr className="border-b border-gray-100 bg-gray-50 text-left text-xs text-gray-500">{canBill && <th className="w-10 px-3 py-2" />}<th className={TH}>For</th><th className={TH}>Equipment</th>{!projectId && <th className={TH}>Project</th>}<th className={TH}>Vendor</th><th className={TH}>Days</th><th className={`${TH} text-right`}>Quantity</th><th className={`${TH} text-right`}>Amount</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const k = lineKey(r), on = picked.has(k), ok = on || (r.projectId != null && fits(r));
                return (
                  <tr key={k} onClick={() => canBill && ok && toggle(r)} className={`border-b border-gray-50 last:border-b-0 ${canBill && ok ? "cursor-pointer hover:bg-cyan-50/40" : canBill ? "opacity-40" : ""}`}>
                    {canBill && <td className="px-3 py-2.5"><input type="checkbox" checked={on} disabled={!ok} readOnly aria-label={`Pick ${KIND[r.kind]} of ${r.equipmentName}`} title={r.projectId == null ? "Give this service a project first" : undefined} /></td>}
                    <td className="px-3 py-2.5"><Tag tone={r.kind === "RENT" ? "bg-indigo-50 text-indigo-700" : r.kind === "FUEL" ? "bg-amber-50 text-amber-700" : "bg-sky-50 text-sky-700"}>{KIND[r.kind]}</Tag></td>
                    <td className="px-3 py-2.5 font-medium text-gray-800">{machineName({ name: r.equipmentName, code: r.equipmentCode })}</td>
                    {!projectId && <td className="px-3 py-2.5 text-gray-600">{pName(r.projectId)}</td>}
                    <td className="px-3 py-2.5 text-gray-600">{r.partyName ?? <span className="text-amber-700">Not set</span>}</td>
                    <td className="px-3 py-2.5 text-xs text-gray-500">{bookDate(r.from)}{r.to !== r.from ? ` to ${bookDate(r.to)}` : ""}</td>
                    <td className="px-3 py-2.5 text-right text-gray-700">{num2(r.qty)} {r.unit}</td>
                    <td className="px-3 py-2.5 text-right"><b className="tabular-nums text-gray-800">{inr(Number(r.amount))}</b>{Number(r.fuelToRecover) > 0 && <div className="text-[11px] text-gray-400">less our fuel {inr(Number(r.fuelToRecover))}</div>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {billing && first && <BillDrawer lines={chosen} project={pName(first.projectId)} onClose={() => setBilling(false)} onDone={(b) => { setMade(b); void load(); }} />}
    </div>
  );
}

function BillDrawer({ lines, project, onClose, onDone }: { lines: UnbilledLine[]; project: string; onClose: () => void; onDone: (b: { id: number; no: string | null; total: number }) => void }) {
  const parties = useParties();
  const known = lines.find((l) => l.partyId != null)?.partyId ?? null;
  const [party, setParty] = useState(known ? String(known) : "");
  const [no, setNo] = useState("");
  const [date, setDate] = useState(todayIST());
  const [tax, setTax] = useState("0");
  const [recover, setRecover] = useState(true);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const amount = lines.reduce((s, l) => s + Number(l.amount), 0);
  const fuel = lines.reduce((s, l) => s + Number(l.fuelToRecover), 0);
  const gst = (amount * Number(tax)) / 100;
  const off = recover ? fuel : 0;

  async function save() {
    if (busy) return;
    if (!party) { setError("Pick the vendor."); return; }
    setBusy(true);
    setError("");
    try {
      const b = await makeBill({
        partyId: Number(party), projectId: lines[0].projectId!, invoiceNo: no.trim() || null, invoiceDate: date, taxPercent: Number(tax), notes: notes.trim() || null,
        shiftIds: lines.flatMap((l) => l.shiftIds), usageIds: lines.flatMap((l) => l.usageIds), fuelIds: lines.flatMap((l) => l.fuelIds),
        recoverFuelIds: recover ? lines.flatMap((l) => l.recoverFuelIds) : [], serviceIds: lines.flatMap((l) => l.serviceIds),
      });
      onDone({ id: b.invoiceId, no: b.invoiceNo, total: Number(b.total) });
      onClose();
    } catch (e) {
      setError(errText(e, "The bill could not be made."));
      setBusy(false);
    }
  }
  const row = (label: string, v: number, strong = false) => <div className={`flex justify-between ${strong ? "border-t border-gray-200 pt-2 font-semibold text-gray-900" : "text-gray-600"}`}><span>{label}</span><span className="tabular-nums">{inr(v)}</span></div>;

  return (
    <Drawer title="Purchase bill" onClose={onClose} onSave={() => void save()} saveLabel={busy ? "Saving…" : "Make bill"}>
      <div className="space-y-4">
        {error && <Problem text={error} />}
        <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm font-medium text-gray-700">{project}</p>
        <DrawerField label="Vendor *"><Select searchable disabled={known != null} value={party} onChange={setParty} placeholder="Select vendor" options={parties.map((p) => ({ value: String(p.id), label: p.name }))} /></DrawerField>
        <div className="grid grid-cols-2 gap-3">
          <DrawerField label="Vendor's bill no."><input value={no} onChange={(e) => setNo(e.target.value)} className="input w-full" aria-label="Bill number" /></DrawerField>
          <DrawerField label="Bill date"><DatePicker value={date} onChange={setDate} /></DrawerField>
          <DrawerField label="GST"><Select value={tax} onChange={setTax} options={["0", "5", "12", "18", "28"].map((v) => ({ value: v, label: v === "0" ? "No GST" : `${v}%` }))} /></DrawerField>
        </div>
        {fuel > 0 && <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={recover} onChange={(e) => setRecover(e.target.checked)} /> Take off the fuel we supplied ({inr(fuel)})</label>}
        <DrawerField label="Notes"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="input w-full" /></DrawerField>
        <div className="space-y-1.5 rounded-xl border border-gray-200 p-3 text-sm">
          {lines.map((l) => <div key={lineKey(l)}>{row(`${KIND[l.kind]}: ${l.equipmentName}, ${num2(l.qty)} ${l.unit}`, Number(l.amount))}</div>)}
          {gst > 0 && row(`GST ${tax}%`, gst)}
          {off > 0 && row("Less fuel supplied", -off)}
          {row("Total", amount + gst - off, true)}
        </div>
      </div>
    </Drawer>
  );
}

// ---------------------------------------------------------------- service board

type Filter = "UNDER" | "OVERDUE" | "SOON" | "IDLE" | "ALL";

/** Which machines need the workshop, and every service done (Onsite's Company → Equipment → Service). */
export function ServicesPanel({ projectId, machines, onChanged }: { projectId: number | null; machines: Equipment[]; onChanged: () => void }) {
  const can = useCan();
  const costs = useEquipmentCosts();
  const pName = useProjectNames();
  const [rows, setRows] = useState<ServiceEntry[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [form, setForm] = useState<null | { row?: ServiceEntry; machine?: Equipment }>(null);
  const load = useCallback(async () => { try { setRows(await listServices(projectId)); setError(""); } catch (e) { setError(errText(e, "Couldn't load the services.")); } }, [projectId]);
  useEffect(() => { void load(); }, [load]);
  const live = machines.filter((m) => m.active);
  const of = { UNDER: live.filter((m) => m.service.status === "UNDER_SERVICE"), OVERDUE: live.filter((m) => m.service.status === "OVERDUE"), SOON: live.filter((m) => m.service.status === "DUE_SOON"), IDLE: live.filter((m) => m.idleDays != null && m.idleDays >= IDLE_AFTER) };

  if (error && !rows) return <Problem text={error} />;
  if (!rows) return <Loading what="services" />;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={filter} onChange={setFilter} options={[{ value: "ALL", label: "All services", count: rows.length }, { value: "UNDER", label: "Under service", count: of.UNDER.length }, { value: "OVERDUE", label: "Overdue", count: of.OVERDUE.length }, { value: "SOON", label: "Due soon", count: of.SOON.length }, { value: "IDLE", label: `Idle ${IDLE_AFTER}+ days`, count: of.IDLE.length }]} />
        {can("EQUIPMENT:EDIT") && <button onClick={() => setForm({})} className="ml-auto flex items-center gap-1.5 rounded-lg bg-brand-accent px-3.5 py-2 text-sm font-semibold text-white hover:opacity-90"><Plus size={15} /> New service</button>}
      </div>
      {filter === "ALL" ? (rows.length === 0 ? <Empty title="No service recorded" /> : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead><tr className="border-b border-gray-100 bg-gray-50 text-left text-xs text-gray-500"><th className="px-4 py-2 font-medium">Equipment</th><th className={TH}>Type</th><th className={TH}>Project</th><th className={TH}>Vendor</th><th className={TH}>Sent</th><th className={TH}>Completed</th>{costs && <th className={`${TH} text-right`}>Cost</th>}</tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} onClick={() => can("EQUIPMENT:EDIT") && !s.billNo && setForm({ row: s })} className={`border-b border-gray-50 last:border-b-0 ${can("EQUIPMENT:EDIT") && !s.billNo ? "cursor-pointer hover:bg-cyan-50/40" : ""}`}>
                  <td className="px-4 py-2.5 font-medium text-gray-800">{machineName({ name: s.equipmentName ?? "—", code: s.equipmentCode })}</td>
                  <td className="px-3 py-2.5 text-gray-600">{SERVICE_LABEL[s.kind]}</td><td className="px-3 py-2.5 text-gray-600">{pName(s.projectId)}</td><td className="px-3 py-2.5 text-gray-600">{s.vendorName ?? <Dash />}</td>
                  <td className="px-3 py-2.5 text-gray-600">{bookDate(s.sentOn)}</td>
                  <td className="px-3 py-2.5 text-gray-600">{s.completedOn ? bookDate(s.completedOn) : <Tag tone="bg-amber-50 text-amber-700">{s.expectedOn && s.expectedOn < todayIST() ? `Late, expected ${bookDate(s.expectedOn)}` : "Under service"}</Tag>}</td>
                  {costs && <td className="px-3 py-2.5 text-right"><b className="tabular-nums text-gray-800">{inr(Number(s.total ?? 0))}</b>{s.billNo && <div className="text-[11px] text-gray-400">bill {s.billNo}</div>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )) : of[filter].length === 0 ? <Empty title="No machine here" /> : (
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
          {of[filter].map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <Link href={`/equipment/${m.id}`} className="font-medium text-gray-800 hover:text-brand-accent">{machineName(m)}</Link>
              <ServiceTag e={m} always />
              <span className="flex-1 text-xs text-gray-500">
                {filter === "IDLE" ? `No reading or shift for ${m.idleDays} days` : [m.serviceEveryUsage && m.service.usedSince != null ? `${num2(m.service.usedSince)} of ${num2(m.serviceEveryUsage)} ${unitShort(m.unit)}` : "", m.service.dueOn ? `due ${bookDate(m.service.dueOn)}` : ""].filter(Boolean).join(" · ")}
              </span>
              {can("EQUIPMENT:EDIT") && filter !== "IDLE" && (
                <button onClick={() => setForm({ machine: m, row: rows.find((s) => s.id === m.service.openServiceId) })} className="rounded-lg bg-cyan-50 px-3 py-1.5 text-xs font-semibold text-brand-accent hover:bg-cyan-100">{m.service.openServiceId ? "Update service" : "Add service"}</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {form && (
        <ServiceForm
          machine={form.machine ?? (form.row ? { id: form.row.equipmentId, name: form.row.equipmentName ?? "", code: form.row.equipmentCode, activeProjectIds: [] } : undefined)}
          machines={live} projectId={projectId} existing={form.row} onClose={() => setForm(null)} onDone={() => { void load(); onChanged(); }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- reports

type Report = "MACHINES" | "PROJECTS" | "DAYS" | "MONTHS";
const SORT = {
  name: (r: ReportRow) => r.name.toLowerCase(), used: (r: ReportRow) => Number(r.used), shifts: (r: ReportRow) => Number(r.shifts), fuel: (r: ReportRow) => Number(r.fuelQty),
  fuelCost: (r: ReportRow) => Number(r.fuelCost), rent: (r: ReportRow) => Number(r.rent), service: (r: ReportRow) => Number(r.serviceCost), total: (r: ReportRow) => Number(r.totalCost), per: (r: ReportRow) => r.costPerUnit,
};
const monthStart = () => `${todayIST().slice(0, 7)}-01`;

/** Usage, mileage and cost over any dates: by machine, project, day or month. */
export function ReportPanel({ projectId }: { projectId: number | null }) {
  const costs = useEquipmentCosts();
  const pName = useProjectNames();
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(todayIST());
  const [view, setView] = useState<Report>("MACHINES");
  const [data, setData] = useState<EquipmentReport | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let off = false;
    getReport(from, to, projectId).then((r) => { if (!off) { setData(r); setError(""); } }).catch((e) => { if (!off) setError(errText(e, "Couldn't load the report.")); });
    return () => { off = true; };
  }, [from, to, projectId]);
  const { sorted, sortKey, sortDir, toggle } = useTableSort(data?.rows ?? [], SORT, { key: costs ? "total" : "used", dir: "desc" });
  const byProject = useMemo(() => {
    const m = new Map<number | null, { machines: Set<number>; hours: number; shifts: number; fuel: number; fuelCost: number; rent: number; unbilled: number; service: number; total: number }>();
    (data?.rows ?? []).forEach((r) => {
      const x = m.get(r.projectId) ?? { machines: new Set<number>(), hours: 0, shifts: 0, fuel: 0, fuelCost: 0, rent: 0, unbilled: 0, service: 0, total: 0 };
      x.machines.add(r.equipmentId); x.hours += Number(r.hours); x.shifts += Number(r.shifts); x.fuel += Number(r.fuelQty); x.fuelCost += Number(r.fuelCost ?? 0);
      x.rent += Number(r.rent ?? 0); x.unbilled += Number(r.unbilledRent ?? 0); x.service += Number(r.serviceCost ?? 0); x.total += Number(r.totalCost ?? 0);
      m.set(r.projectId, x);
    });
    return [...m.entries()].sort((a, b) => b[1].total - a[1].total || b[1].hours - a[1].hours);
  }, [data]);

  const money = (v: number | null) => (costs ? [Number(v ?? 0)] : []);
  const heads = (...h: string[]) => (costs ? h : []);
  function exportCsv() {
    if (!data) return;
    const name = `equipment-${view.toLowerCase()}-${from}-${to}`;
    if (view === "MACHINES") exportRowsToCsv(name, ["Equipment", "Number", "Project", "Vendor", "Unit", "Used", "Trips", "Shifts", "Fuel (L)", "Mileage", "Expected", ...heads("Fuel cost", "Rent", "Unbilled rent", "Service", "Total", "Cost per unit")],
      sorted.map((r) => [r.name, r.code ?? "", pName(r.projectId), r.vendorName ?? "", r.unit, Number(r.used), r.trips, Number(r.shifts), Number(r.fuelQty), r.actualMileage ?? "", Number(r.expectedMileage) || "", ...money(r.fuelCost), ...money(r.rent), ...money(r.unbilledRent), ...money(r.serviceCost), ...money(r.totalCost), ...money(r.costPerUnit)]));
    else if (view === "PROJECTS") exportRowsToCsv(name, ["Project", "Machines", "Hours", "Shifts", "Fuel (L)", ...heads("Fuel cost", "Rent", "Unbilled rent", "Service", "Total")], byProject.map(([p, x]) => [pName(p), x.machines.size, x.hours, x.shifts, x.fuel, ...(costs ? [x.fuelCost, x.rent, x.unbilled, x.service, x.total] : [])]));
    else if (view === "DAYS") exportRowsToCsv(name, ["Date", "Equipment", "Number", "Project", "Vendor", "Shifts", "Used", "Unit", "Trips", "Load", "Fuel (L)", ...heads("Rent"), "Notes"], data.days.map((d) => [d.onDate, d.name, d.code ?? "", pName(d.projectId), d.vendorName ?? "", Number(d.shifts), Number(d.used), d.unit, d.trips, Number(d.loadQty), Number(d.fuelQty), ...money(d.rent), d.notes]));
    else exportRowsToCsv(name, ["Month", "Hours", "Shifts", "Fuel (L)", ...heads("Cost")], data.months.map((m) => [m.month, Number(m.used), Number(m.shifts), Number(m.fuelQty), ...money(m.cost)]));
  }

  const sum = (f: (r: ReportRow) => number | null) => (data?.rows ?? []).reduce((s, r) => s + Number(f(r) ?? 0), 0);
  const num = "px-3 py-2.5 text-right tabular-nums text-gray-700";
  const sort = (label: string, key: string, right = true) => <SortTh label={label} sortKey={key} activeKey={sortKey} dir={sortDir} onSort={toggle} align={right ? "right" : "left"} className="px-3" />;
  const DAY_LIMIT = 300;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <DatePicker className="w-40" value={from} onChange={(v) => setFrom(v || monthStart())} max={to} />
        <span className="text-sm text-gray-400">to</span>
        <DatePicker className="w-40" value={to} onChange={(v) => setTo(v || todayIST())} min={from} />
        <Tabs value={view} onChange={setView} options={[{ value: "MACHINES", label: "Machines" }, { value: "PROJECTS", label: "Projects" }, { value: "DAYS", label: "Daily log" }, { value: "MONTHS", label: "Months" }]} />
        <button onClick={exportCsv} className="ml-auto flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 hover:bg-gray-50"><FileSpreadsheet size={14} /> Export</button>
      </div>
      {error && <Problem text={error} />}
      {!data ? !error && <Loading what="report" /> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label="Hours run" value={num2(sum((r) => r.hours))} hint={`${num2(sum((r) => r.shifts))} shifts`} />
            <Stat label="Fuel added" value={`${num2(sum((r) => r.fuelQty))} L`} hint={costs ? inr(sum((r) => r.fuelCost)) : undefined} />
            {costs && <><Stat label="Rent" value={inr(sum((r) => r.rent))} hint={`${inr(sum((r) => r.unbilledRent))} unbilled`} /><Stat label="Service" value={inr(sum((r) => r.serviceCost))} /><Stat label="Total cost" value={inr(sum((r) => r.totalCost))} /></>}
          </div>
          {data.rows.length === 0 ? <Empty title="Nothing recorded in these dates" /> : (
            <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
              <table className="w-full min-w-[900px] border-collapse text-sm">
                {view === "MACHINES" && (
                  <>
                    <thead><tr className="border-b border-gray-100 bg-gray-50 text-left text-xs text-gray-500">{sort("Equipment", "name", false)}{!projectId && <th className={TH}>Project</th>}{sort("Used", "used")}{sort("Shifts", "shifts")}{sort("Fuel", "fuel")}<th className={`${TH} text-right`}>Mileage</th>{costs && <>{sort("Fuel cost", "fuelCost")}{sort("Rent", "rent")}{sort("Service", "service")}{sort("Total", "total")}{sort("Cost per unit", "per")}</>}</tr></thead>
                    <tbody>{sorted.map((r) => (
                      <tr key={`${r.equipmentId}|${r.projectId}`} className="border-b border-gray-50 last:border-b-0">
                        <td className="px-3 py-2.5"><Link href={`/equipment/${r.equipmentId}`} className="font-medium text-gray-800 hover:text-brand-accent">{machineName(r)}</Link>{r.vendorName && <div className="text-xs text-gray-400">{r.vendorName}</div>}</td>
                        {!projectId && <td className="px-3 py-2.5 text-xs text-gray-600">{pName(r.projectId)}</td>}
                        <td className={num}>{num2(r.used)} {unitShort(r.unit)}{r.trips > 0 && r.unit !== "trips" && <div className="text-xs text-gray-400">{r.trips} trips</div>}</td>
                        <td className={num}>{num2(r.shifts)}</td><td className={num}>{num2(r.fuelQty)} L</td>
                        <td className={`${num} ${r.overConsuming ? "font-semibold text-rose-600" : ""}`}>{mileageText(r.actualMileage, r.unit, r.mileageBasis)}{Number(r.expectedMileage) > 0 && <div className="text-xs font-normal text-gray-400">expected {num2(r.expectedMileage)}</div>}</td>
                        {costs && <><td className={num}>{inr(Number(r.fuelCost))}</td><td className={num}>{inr(Number(r.rent))}</td><td className={num}>{inr(Number(r.serviceCost))}</td><td className={`${num} font-semibold`}>{inr(Number(r.totalCost))}</td><td className={num}>{r.costPerUnit == null ? <Dash /> : inr(Number(r.costPerUnit))}</td></>}
                      </tr>))}</tbody>
                  </>
                )}
                {view === "PROJECTS" && (
                  <>
                    <thead><tr className="border-b border-gray-100 bg-gray-50 text-left text-xs text-gray-500"><th className={TH}>Project</th>{["Machines", "Hours", "Shifts", "Fuel", ...heads("Fuel cost", "Rent", "Service", "Total")].map((h) => <th key={h} className={`${TH} text-right`}>{h}</th>)}</tr></thead>
                    <tbody>{byProject.map(([p, x]) => <tr key={String(p)} className="border-b border-gray-50 last:border-b-0"><td className="px-3 py-2.5 font-medium text-gray-800">{pName(p)}</td><td className={num}>{x.machines.size}</td><td className={num}>{num2(x.hours)}</td><td className={num}>{num2(x.shifts)}</td><td className={num}>{num2(x.fuel)} L</td>{costs && <><td className={num}>{inr(x.fuelCost)}</td><td className={num}>{inr(x.rent)}</td><td className={num}>{inr(x.service)}</td><td className={`${num} font-semibold`}>{inr(x.total)}</td></>}</tr>)}</tbody>
                  </>
                )}
                {view === "DAYS" && (
                  <>
                    <thead><tr className="border-b border-gray-100 bg-gray-50 text-left text-xs text-gray-500"><th className={TH}>Date</th><th className={TH}>Equipment</th>{!projectId && <th className={TH}>Project</th>}{["Shifts", "Used", "Trips", "Load", "Fuel", ...heads("Rent")].map((h) => <th key={h} className={`${TH} text-right`}>{h}</th>)}<th className={TH}>Notes</th></tr></thead>
                    <tbody>{data.days.slice(0, DAY_LIMIT).map((d) => <tr key={`${d.onDate}|${d.equipmentId}|${d.projectId}`} className="border-b border-gray-50 last:border-b-0"><td className="px-3 py-2.5 whitespace-nowrap text-gray-700">{bookDate(d.onDate)}</td><td className="px-3 py-2.5 font-medium text-gray-800">{machineName(d)}</td>{!projectId && <td className="px-3 py-2.5 text-xs text-gray-600">{pName(d.projectId)}</td>}<td className={num}>{num2(d.shifts)}</td><td className={num}>{num2(d.used)} {unitShort(d.unit)}</td><td className={num}>{d.trips || <Dash />}</td><td className={num}>{Number(d.loadQty) ? num2(d.loadQty) : <Dash />}</td><td className={num}>{Number(d.fuelQty) ? `${num2(d.fuelQty)} L` : <Dash />}</td>{costs && <td className={num}>{Number(d.rent) ? inr(Number(d.rent)) : <Dash />}</td>}<td className="px-3 py-2.5 text-xs text-gray-500">{d.notes}</td></tr>)}</tbody>
                  </>
                )}
                {view === "MONTHS" && (
                  <>
                    <thead><tr className="border-b border-gray-100 bg-gray-50 text-left text-xs text-gray-500"><th className={TH}>Month</th>{["Hours", "Shifts", "Fuel", ...heads("Cost")].map((h) => <th key={h} className={`${TH} text-right`}>{h}</th>)}</tr></thead>
                    <tbody>{data.months.map((m) => <tr key={m.month} className="border-b border-gray-50 last:border-b-0"><td className="px-3 py-2.5 font-medium text-gray-800">{new Date(`${m.month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</td><td className={num}>{num2(m.used)}</td><td className={num}>{num2(m.shifts)}</td><td className={num}>{num2(m.fuelQty)} L</td>{costs && <td className={`${num} font-semibold`}>{inr(Number(m.cost))}</td>}</tr>)}</tbody>
                  </>
                )}
              </table>
              {view === "DAYS" && data.days.length > DAY_LIMIT && <p className="border-t border-gray-100 px-3 py-2 text-xs text-gray-400">Showing the latest {DAY_LIMIT} of {data.days.length}. Export has them all.</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Project → Equipment and the module page both need the machines for the service board. */
export function useMachines(projectId: number | null) {
  const [items, setItems] = useState<Equipment[] | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => { try { setItems(await listEquipment(projectId)); setError(""); } catch (e) { setError(errText(e, "Couldn't load the equipment.")); } }, [projectId]);
  useEffect(() => { void reload(); }, [reload]);
  return { items, error, reload };
}
