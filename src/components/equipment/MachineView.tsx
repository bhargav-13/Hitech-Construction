"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { RowMenu, RowMenuItem } from "@/components/RowMenu";
import { Select } from "@/components/Select";
import { AssignForm, FuelForm, MachineForm, PaperForm, ReadingForm, ServiceForm, rentLine, useEquipmentCosts } from "@/components/equipment/EquipmentForms";
import { Alerts, Dash, Empty, Loading, OwnerTag, PaperTag, Problem, Remaining, ServiceTag, Stat, Tabs, Tag } from "@/components/equipment/EquipmentBits";
import {
  PAPER_LABEL, SERVICE_LABEL, SOURCE_LABEL, deleteDeployment, deleteEquipment, deleteFuel, deletePaper, deleteService, deleteUsage, getEquipment,
  machineName, mileageText, num2, unitShort,
} from "@/lib/equipmentApi";
import type { Deployment, EquipmentDetail, Paper, ServiceEntry, UsageEntry } from "@/lib/equipmentApi";
import { useProjects } from "@/lib/useProjects";
import { useCan } from "@/lib/permissions";
import { useAuthStore } from "@/lib/authStore";
import { formatTimeIST, todayIST } from "@/lib/datetime";
import { bookDate, inr } from "@/lib/format";
import { exportRowsToCsv } from "@/lib/vyaparExport";
import { Droplets, FileSpreadsheet, Pencil, Play, Plus, Trash2, Wrench } from "lucide-react";

type Form =
  | null | { kind: "MACHINE" } | { kind: "READING"; row?: UsageEntry; projectId: number } | { kind: "FUEL" | "ADJUST"; projectId: number }
  | { kind: "ASSIGN"; row?: Deployment } | { kind: "PAPER"; row?: Paper } | { kind: "SERVICE"; row?: ServiceEntry };
type Tab = "BILLS" | "LOG" | "SITES" | "PAPERS" | "SERVICE" | "DETAILS";

/**
 * One machine, whole: tank, running, history, sites and rent, papers, services. The same view is the
 * drawer on a project (`projectId` fixed) and the machine's own page (every project). The private
 * books pass `bills`: a Bills tab in front, and everything else to look at only.
 */
export function MachineView({ id, projectId = null, date, onChanged, onDeleted, bills }: {
  bills?: (data: EquipmentDetail) => React.ReactNode;
  id: number; projectId?: number | null; date?: string; onChanged?: () => void; onDeleted?: () => void;
}) {
  const can = useCan();
  const costs = useEquipmentCosts();
  const me = useAuthStore((s) => s.user?.id);
  const { projects } = useProjects();
  const projectName = useMemo(() => new Map(projects.map((p) => [Number(p.id), p.name])), [projects]);
  const [data, setData] = useState<EquipmentDetail | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<Tab>(bills ? "BILLS" : "LOG");
  const [form, setForm] = useState<Form>(null);
  const [month, setMonth] = useState("");
  const [site, setSite] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await getEquipment(id, projectId));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the machine.");
    }
  }, [id, projectId]);
  useEffect(() => { void load(); }, [load]);
  const changed = () => { void load(); onChanged?.(); };

  /** Readings, shifts and fuel together, newest first: one line per day and site. */
  const days = useMemo(() => {
    if (!data) return [];
    type Day = { on: string; projectId: number | null; usage: UsageEntry[]; shift: EquipmentDetail["shifts"][number] | null; fuel: EquipmentDetail["fuel"] };
    const map = new Map<string, Day>();
    const at = (on: string, p: number | null) => {
      const k = `${on}|${p}`;
      if (!map.has(k)) map.set(k, { on, projectId: p, usage: [], shift: null, fuel: [] });
      return map.get(k)!;
    };
    data.usage.forEach((u) => at(u.usedOn, u.projectId).usage.push(u));
    data.shifts.forEach((s) => { at(s.onDate, s.projectId).shift = s; });
    data.fuel.forEach((f) => at(f.onDate, f.projectId).fuel.push(f));
    return [...map.values()].sort((a, b) => b.on.localeCompare(a.on));
  }, [data]);
  const months = useMemo(() => [...new Set(days.map((d) => d.on.slice(0, 7)))], [days]);
  const sites = useMemo(() => [...new Set(days.map((d) => d.projectId).filter((p): p is number => p != null))], [days]);
  const shown = days.filter((d) => (!month || d.on.startsWith(month)) && (!site || String(d.projectId) === site));

  if (error && !data) return <Problem text={error} />;
  if (!data) return <Loading what="machine" />;
  const { equipment: e, deployments, papers, services } = data;
  const u = unitShort(e.unit);
  const pName = (p: number | null) => (p == null ? "No project" : projectName.get(p) ?? `Project #${p}`);
  const canAdd = !bills && can("EQUIPMENT:CREATE"), canEdit = !bills && can("EQUIPMENT:EDIT"), canDelete = !bills && can("EQUIPMENT:DELETE");
  const mine = (by: number | null) => canAdd && by != null && by === Number(me);
  // A reading or a fill happens on a site: the fixed one, or the one it stands on.
  const here = projectId ?? (site ? Number(site) : e.activeProjectIds[0] ?? null);
  const on = date ?? todayIST();
  const sum = shown.reduce(
    (s, d) => ({
      used: s.used + d.usage.reduce((a, x) => a + Number(x.usedQty), 0),
      shifts: s.shifts + Number(d.shift?.shifts ?? 0),
      fuel: s.fuel + d.fuel.reduce((a, x) => a + (x.kind === "ADD" ? Number(x.qty) : 0), 0),
      burnt: s.burnt + d.usage.reduce((a, x) => a + Number(x.consumedQty ?? 0), 0),
    }),
    { used: 0, shifts: 0, fuel: 0, burnt: 0 },
  );

  async function remove(question: string, work: () => Promise<void>, after = changed) {
    if (!confirm(question)) return;
    setNotice("");
    try {
      await work();
      after();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "That could not be deleted.");
    }
  }

  function exportLog() {
    exportRowsToCsv(
      `equipment-${e.name}`,
      ["Date", "Project", "Shifts", `Used (${u})`, "Trips", "Fuel added (L)", "Fuel burnt (L)", ...(costs ? ["Rent"] : []), "Notes"],
      shown.map((d) => [
        d.on, pName(d.projectId), Number(d.shift?.shifts ?? 0), d.usage.reduce((a, x) => a + Number(x.usedQty), 0), d.usage.reduce((a, x) => a + x.trips, 0),
        d.fuel.reduce((a, x) => a + (x.kind === "ADD" ? Number(x.qty) : 0), 0), d.usage.reduce((a, x) => a + Number(x.consumedQty ?? 0), 0),
        ...(costs ? [Number(d.shift?.rentAmount ?? 0) + d.usage.reduce((a, x) => a + Number(x.rentAmount ?? 0), 0)] : []),
        [d.shift?.remark, ...d.usage.map((x) => x.note), ...d.fuel.map((x) => x.note)].filter(Boolean).join("; "),
      ]),
    );
  }

  const iconBtn = "rounded p-1 text-gray-300 transition-colors hover:bg-gray-100 hover:text-gray-700";
  const act = "flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:border-brand-accent hover:text-brand-accent";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-gray-800">{machineName(e)}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
            <OwnerTag e={e} />
            {!e.active && <Tag tone="bg-gray-100 text-gray-500">Inactive</Tag>}
            <Alerts e={e} />
            <span>{[e.make, e.model, e.category, e.fuel].filter(Boolean).join(" · ")}</span>
            {e.vendorPartyId && e.vendorName && <Link href={`/vyapar/parties?open=${e.vendorPartyId}`} className="text-brand-accent hover:underline">{e.vendorName}</Link>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canAdd && e.active && here != null && (
            <>
              <button onClick={() => setForm({ kind: "READING", projectId: here })} className="flex items-center gap-1.5 rounded-lg bg-brand-accent px-3 py-2 text-sm font-semibold text-white hover:opacity-90"><Play size={14} /> Reading</button>
              <button onClick={() => setForm({ kind: "FUEL", projectId: here })} className={act}><Droplets size={14} /> Add fuel</button>
            </>
          )}
          {canEdit && <button onClick={() => setForm({ kind: "SERVICE" })} className={act}><Wrench size={14} /> Service</button>}
          {(canEdit || canDelete) && (
            <RowMenu align="right" buttonLabel="Machine actions">
              {(close) => (
                <>
                  {canEdit && <RowMenuItem icon={Pencil} label="Edit machine" onClick={() => { close(); setForm({ kind: "MACHINE" }); }} />}
                  {canAdd && here != null && <RowMenuItem icon={Droplets} label="Correct the fuel" onClick={() => { close(); setForm({ kind: "ADJUST", projectId: here }); }} />}
                  {canDelete && <RowMenuItem icon={Trash2} label="Delete machine" tone="danger" onClick={() => { close(); void remove(`Delete ${machineName(e)}?`, () => deleteEquipment(e.id), () => { onChanged?.(); onDeleted?.(); }); }} />}
                </>
              )}
            </RowMenu>
          )}
        </div>
      </div>
      {(notice || error) && <Problem text={notice || error} />}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-xl border border-gray-200 bg-white p-3">
          <div className="text-xs text-gray-500">Remaining fuel</div>
          <div className="mt-1 text-lg font-semibold text-gray-900"><Remaining e={e} /></div>
          <div className="text-[11px] text-gray-400">{num2(e.fuelAdded)} L added{e.openingFuelOn ? ` since ${bookDate(e.openingFuelOn)}` : ""}</div>
        </div>
        <Stat label="Ran" value={`${num2(e.usedQty)} ${u}`} hint={e.lastUsedOn ? `last on ${bookDate(e.lastUsedOn)}` : "no readings yet"} />
        <Stat label="Mileage" value={mileageText(e.actualMileage, e.unit, e.mileageBasis)} hint={Number(e.expectedMileage) > 0 ? `expected ${mileageText(e.expectedMileage, e.unit, e.mileageBasis)}` : "no expected mileage set"} />
        {costs ? <Stat label="Unbilled rent" value={inr(Number(e.unbilledRent ?? 0))} /> : <Stat label="Entries" value={String(e.usageEntries)} />}
      </div>

      <Tabs
        value={tab}
        onChange={setTab}
        options={[...(bills ? [{ value: "BILLS" as const, label: "Bills" }] : []), { value: "LOG", label: "Log" }, { value: "SITES", label: "Sites & rent" }, { value: "PAPERS", label: "Papers", count: papers.length }, { value: "SERVICE", label: "Service", count: services.length }, { value: "DETAILS", label: "Details" }]}
      />

      {tab === "BILLS" && bills?.(data)}

      {tab === "LOG" && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-40"><Select value={month} onChange={setMonth} options={[{ value: "", label: "All months" }, ...months.map((m) => ({ value: m, label: new Date(`${m}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "numeric" }) }))]} /></div>
            {!projectId && sites.length > 1 && <div className="w-56"><Select value={site} onChange={setSite} options={[{ value: "", label: "All projects" }, ...sites.map((p) => ({ value: String(p), label: pName(p) }))]} /></div>}
            <span className="text-xs text-gray-500">{num2(sum.used)} {u} · {num2(sum.shifts)} shifts · {num2(sum.fuel)} L added · {num2(sum.burnt)} L burnt</span>
            <button onClick={exportLog} className="ml-auto flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50"><FileSpreadsheet size={14} /> Export</button>
          </div>
          {shown.length === 0 ? <Empty title="Nothing recorded yet">Readings, shifts and fuel show here day by day.</Empty> : (
            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
              {shown.map((d) => (
                <li key={`${d.on}|${d.projectId}`} className="px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium text-gray-800">{bookDate(d.on)}</span>
                    {!projectId && <span className="text-xs text-gray-500">{pName(d.projectId)}</span>}
                    {d.shift && (
                      <Tag tone="bg-indigo-50 text-indigo-700" title={d.shift.remark ?? undefined}>
                        {num2(d.shift.shifts)} shift{costs && Number(d.shift.rentAmount) > 0 ? ` · ${inr(Number(d.shift.rentAmount))}` : ""}{d.shift.billNo ? ` · bill ${d.shift.billNo}` : ""}
                      </Tag>
                    )}
                  </div>
                  {d.usage.map((x) => (
                    <div key={`u${x.id}`} className="mt-1 flex items-start gap-2 text-sm text-gray-600">
                      <div className="min-w-0 flex-1">
                        {Number(x.usedQty) === 0 && x.trips === 0 && !x.billedElsewhere ? <b className="text-emerald-700">Running</b> : <b className="text-gray-800">{num2(x.usedQty)} {u}</b>}
                        {x.startAt && <> · {formatTimeIST(x.startAt)} to {x.stopAt ? formatTimeIST(x.stopAt) : "now"}</>}
                        {x.startReading != null && <> · {num2(x.startReading)} → {x.stopReading == null ? "…" : num2(x.stopReading)}</>}
                        {x.trips > 0 && e.unit !== "trips" && <> · {x.trips} trips</>}
                        {Number(x.loadQty) > 0 && <> · {num2(x.loadQty)} {e.loadUnit}</>}
                        {x.consumedQty != null && Number(x.consumedQty) > 0 && <> · {x.consumedMeasured ? "" : "about "}{num2(x.consumedQty)} L burnt</>}
                        {x.targetName && <> · {x.targetName}</>}
                        {x.note && <> · {x.note}</>}
                        {x.enteredBy && <span className="text-[11px] text-gray-400"> · by {x.enteredBy}</span>}
                      </div>
                      {x.billNo ? <Tag tone="bg-gray-100 text-gray-500">bill {x.billNo}</Tag> : (
                        <>
                          {(canEdit || mine(x.createdBy)) && x.projectId != null && <button className={iconBtn} aria-label="Edit reading" onClick={() => setForm({ kind: "READING", row: x, projectId: x.projectId! })}><Pencil size={13} /></button>}
                          {(canDelete || mine(x.createdBy)) && <button className={iconBtn} aria-label="Delete reading" onClick={() => void remove(`Delete the ${bookDate(x.usedOn)} reading?`, () => deleteUsage(x.id))}><Trash2 size={13} /></button>}
                        </>
                      )}
                    </div>
                  ))}
                  {d.fuel.map((x) => (
                    <div key={`f${x.id}`} className="mt-1 flex items-start gap-2 text-sm text-gray-600">
                      <div className="min-w-0 flex-1">
                        <b className="text-gray-800">{x.kind === "DOWN" ? "−" : "+"}{num2(x.qty)} L</b> {x.kind === "ADD" ? "fuel" : "corrected"}
                        {x.source && <> · {SOURCE_LABEL[x.source]}</>}
                        {x.partyName && x.source === "PUMP" && <> · {x.partyName}</>}
                        {costs && Number(x.amount) > 0 && <> · {inr(Number(x.amount))}</>}
                        {x.targetName && <> · {x.targetName}</>}
                        {x.recoveredBillNo && <> · taken off bill {x.recoveredBillNo}</>}
                        {x.note && <> · {x.note}</>}
                        {x.enteredBy && <span className="text-[11px] text-gray-400"> · by {x.enteredBy}</span>}
                      </div>
                      {x.billNo ? <Tag tone="bg-gray-100 text-gray-500">bill {x.billNo}</Tag> : !x.recoveredBillNo && (canDelete || mine(x.createdBy)) && (
                        <button className={iconBtn} aria-label="Delete fuel entry" onClick={() => void remove(`Delete this ${num2(x.qty)} L entry?${x.source === "SITE_STOCK" ? " The fuel goes back to site stock." : ""}`, () => deleteFuel(x.id))}><Trash2 size={13} /></button>
                      )}
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === "SITES" && (
        <>
          {canEdit && <button onClick={() => setForm({ kind: "ASSIGN" })} className={act}><Plus size={14} /> Assign to a project</button>}
          {deployments.length === 0 ? <Empty title="Not on any project yet" /> : (
            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
              {deployments.map((d) => (
                <li key={d.id} className="flex items-start gap-3 px-4 py-3">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${d.active ? "bg-emerald-500" : "bg-gray-300"}`} />
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="font-medium text-gray-800">{pName(d.projectId)}</div>
                    <div className="text-xs text-gray-500">{d.startedOn ? bookDate(d.startedOn) : "—"} to {d.endedOn ? bookDate(d.endedOn) : d.active ? "now" : "—"}{d.vendorName ? ` · ${d.vendorName}` : ""}</div>
                    <div className="text-xs text-gray-600">{[rentLine(d.rentAmount, d.rentType), d.fuelRecovery === "DEBIT" ? "fuel debited to vendor" : ""].filter(Boolean).join(" · ")}</div>
                  </div>
                  {canEdit && (
                    <>
                      <button className={iconBtn} aria-label="Edit assignment" onClick={() => setForm({ kind: "ASSIGN", row: d })}><Pencil size={14} /></button>
                      <button className={iconBtn} aria-label="Delete assignment" onClick={() => void remove(`Remove it from ${pName(d.projectId)}?`, () => deleteDeployment(d.id))}><Trash2 size={14} /></button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === "PAPERS" && (
        <>
          {canEdit && <button onClick={() => setForm({ kind: "PAPER" })} className={act}><Plus size={14} /> Add paper</button>}
          {papers.length === 0 ? <Empty title="No papers yet">Insurance, fitness, PUC, permit. Each is flagged 30 days before it expires.</Empty> : (
            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
              {papers.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="font-medium text-gray-800">{PAPER_LABEL[p.kind]}</div>
                    <div className="text-xs text-gray-500">{[p.provider, p.refNo, p.expiryOn ? `expires ${bookDate(p.expiryOn)}` : "no expiry", p.inspectionDueOn ? `inspection ${bookDate(p.inspectionDueOn)}` : "", p.note].filter(Boolean).join(" · ")}</div>
                  </div>
                  <PaperTag status={p.status} always />
                  {canEdit && <button className={iconBtn} aria-label="Edit paper" onClick={() => setForm({ kind: "PAPER", row: p })}><Pencil size={14} /></button>}
                  {canDelete && <button className={iconBtn} aria-label="Delete paper" onClick={() => void remove(`Delete this ${PAPER_LABEL[p.kind]} paper?`, () => deletePaper(p.id))}><Trash2 size={14} /></button>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === "SERVICE" && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
            <ServiceTag e={e} always />
            {e.serviceEveryUsage != null && e.service.usedSince != null && <span>{num2(e.service.usedSince)} of {num2(e.serviceEveryUsage)} {u} since the last service</span>}
            {e.service.dueOn && <span>due by {bookDate(e.service.dueOn)}</span>}
          </div>
          {services.length === 0 ? <Empty title="No service recorded" /> : (
            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
              {services.map((s) => (
                <li key={s.id} className="flex items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="font-medium text-gray-800">{SERVICE_LABEL[s.kind]} {!s.completedOn && <Tag tone="bg-amber-50 text-amber-700">Under service</Tag>}</div>
                    <div className="text-xs text-gray-500">
                      {bookDate(s.sentOn)}{s.completedOn ? ` to ${bookDate(s.completedOn)}` : s.expectedOn ? ` · expected ${bookDate(s.expectedOn)}` : ""}{s.vendorName ? ` · ${s.vendorName}` : ""}{s.billNo ? ` · bill ${s.billNo}` : ""}
                    </div>
                    <div className="text-xs text-gray-500">{[...s.parts.map((p) => `${p.name} × ${num2(p.qty)}`), s.remarks].filter(Boolean).join(", ")}</div>
                  </div>
                  {costs && <span className="text-sm font-medium tabular-nums text-gray-800">{inr(Number(s.total ?? 0))}</span>}
                  {canEdit && !s.billNo && <button className={iconBtn} aria-label="Edit service" onClick={() => setForm({ kind: "SERVICE", row: s })}><Pencil size={14} /></button>}
                  {canDelete && !s.billNo && <button className={iconBtn} aria-label="Delete service" onClick={() => void remove("Delete this service?", () => deleteService(s.id))}><Trash2 size={14} /></button>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === "DETAILS" && (
        <dl className="grid gap-x-6 gap-y-3 rounded-xl border border-gray-200 bg-white p-4 text-sm sm:grid-cols-2">
          {([
            ["Number", e.code], ["Make", e.make], ["Model", e.model], ["Category", e.category],
            ["Measured by", `${{ CLOCK: "Clock", METER: "Meter", OUTPUT: "Output" }[e.measure]}, in ${e.unit}`],
            ["Fuel", e.fuel ? `${e.fuel}${e.fuelItemId ? "" : " (not linked to site stock)"}` : null],
            ["Expected mileage", mileageText(e.expectedMileage, e.unit, e.mileageBasis)],
            ["Fuel in tank at start", e.openingFuelOn ? `${num2(e.openingFuel)} L on ${bookDate(e.openingFuelOn)}` : null],
            ["Service every", [e.serviceEveryUsage ? `${num2(e.serviceEveryUsage)} ${u}` : "", e.serviceEveryDays ? `${e.serviceEveryDays} days` : ""].filter(Boolean).join(" or ")],
            ["Notes", e.notes],
          ] as [string, string | null][]).map(([k, v]) => (
            <div key={k}><dt className="text-xs text-gray-400">{k}</dt><dd className="text-gray-800">{v || <Dash />}</dd></div>
          ))}
        </dl>
      )}

      {form?.kind === "MACHINE" && <MachineForm existing={e} onClose={() => setForm(null)} onSaved={changed} />}
      {form?.kind === "READING" && (
        <ReadingForm
          machine={e} projectId={form.projectId} date={on} existing={form.row}
          shifts={Number(data.shifts.find((s) => s.onDate === on && s.projectId === form.projectId)?.shifts ?? 0)}
          onClose={() => setForm((f) => (f?.kind === "READING" ? null : f))} onDone={changed} onFuel={() => setForm({ kind: "FUEL", projectId: form.projectId })}
        />
      )}
      {(form?.kind === "FUEL" || form?.kind === "ADJUST") && <FuelForm machine={e} projectId={form.projectId} date={on} adjust={form.kind === "ADJUST"} onClose={() => setForm(null)} onDone={changed} />}
      {form?.kind === "ASSIGN" && <AssignForm machine={e} projectId={projectId} existing={form.row} onClose={() => setForm(null)} onDone={changed} />}
      {form?.kind === "PAPER" && <PaperForm machine={e} existing={form.row} onClose={() => setForm(null)} onDone={changed} />}
      {form?.kind === "SERVICE" && <ServiceForm machine={e} projectId={projectId} existing={form.row} onClose={() => setForm(null)} onDone={changed} />}
    </div>
  );
}
