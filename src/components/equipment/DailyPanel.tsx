"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Drawer } from "@/components/Drawer";
import { Modal } from "@/components/Modal";
import { Select } from "@/components/Select";
import { DatePicker } from "@/components/DatePicker";
import { RowMenu, RowMenuItem } from "@/components/RowMenu";
import { NumBox } from "@/components/resources/DrawerBits";
import { AssignForm, FuelForm, MachineForm, ReadingForm, useEquipmentCosts } from "@/components/equipment/EquipmentForms";
import { Alerts, Dash, Empty, Loading, OwnerTag, Problem, Remaining, Stat } from "@/components/equipment/EquipmentBits";
import { MachineView } from "@/components/equipment/MachineView";
import { listEquipment, machineName, num2, rentPer, setShift, unitShort } from "@/lib/equipmentApi";
import type { Equipment } from "@/lib/equipmentApi";
import { useCan } from "@/lib/permissions";
import { todayIST } from "@/lib/datetime";
import { inr } from "@/lib/format";
import { ChevronLeft, ChevronRight, Droplets, Play, Plus, Search, Square } from "lucide-react";

const SHIFTS = ["0", "0.5", "0.75", "1", "1.5", "2"];
const step = (iso: string, by: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
};

/** A site's machines on one day: shift, reading and fuel, each a click from the row (Onsite's Project → Equipment). */
export function DailyPanel({ projectId }: { projectId: number }) {
  const can = useCan();
  const costs = useEquipmentCosts();
  const canAdd = can("EQUIPMENT:CREATE"), canEdit = can("EQUIPMENT:EDIT");
  const [date, setDate] = useState(todayIST());
  const [rows, setRows] = useState<Equipment[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [past, setPast] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [form, setForm] = useState<null | { kind: "READING" | "FUEL"; m: Equipment } | { kind: "SHIFT"; m: Equipment } | { kind: "ASSIGN" } | { kind: "NEW" }>(null);
  const [all, setAll] = useState<Equipment[]>([]);
  const [saving, setSaving] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await listEquipment(projectId, date));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the equipment.");
    }
  }, [projectId, date]);
  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rows ?? []).filter((e) => (past || e.day?.deploymentId || e.day?.running || Number(e.day?.shifts) > 0 || Number(e.day?.readings) > 0) && (!q || [e.name, e.code, e.vendorName, e.category].some((x) => (x ?? "").toLowerCase().includes(q))));
  }, [rows, search, past]);
  const hidden = (rows?.length ?? 0) - (rows ?? []).filter((e) => e.day?.deploymentId).length;
  const total = visible.reduce((s, e) => ({ shifts: s.shifts + Number(e.day?.shifts ?? 0), ran: s.ran + (Number(e.day?.readings) > 0 ? 1 : 0), unbilled: s.unbilled + Number(e.unbilledRent ?? 0) }), { shifts: 0, ran: 0, unbilled: 0 });

  async function mark(e: Equipment, shifts: number, remark?: string) {
    setSaving(e.id);
    setNotice("");
    try {
      await setShift(e.id, { projectId, onDate: date, shifts, remark });
      await load();
      return true;
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "The shift could not be saved.");
      return false;
    } finally {
      setSaving(null);
    }
  }
  async function openAssign() {
    setForm({ kind: "ASSIGN" });
    setAll(await listEquipment().catch(() => []));
  }
  const here = new Set((rows ?? []).filter((e) => e.activeProjectIds.includes(projectId)).map((e) => e.id));

  if (error && !rows) return <Problem text={error} />;
  if (!rows) return <Loading what="equipment" />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button onClick={() => setDate(step(date, -1))} aria-label="Previous day" className="rounded-lg border border-gray-200 bg-white p-2 text-gray-500 hover:bg-gray-50"><ChevronLeft size={16} /></button>
          <DatePicker value={date} onChange={(v) => setDate(v || todayIST())} max={todayIST()} className="w-40" />
          <button onClick={() => setDate(step(date, 1))} disabled={date >= todayIST()} aria-label="Next day" className="rounded-lg border border-gray-200 bg-white p-2 text-gray-500 hover:bg-gray-50 disabled:opacity-40"><ChevronRight size={16} /></button>
        </div>
        <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 focus-within:border-brand-accent">
          <Search size={15} className="text-gray-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search machine or vendor" className="w-full bg-transparent text-sm outline-none" />
        </div>
        {hidden > 0 && <label className="flex items-center gap-1.5 text-xs text-gray-500"><input type="checkbox" checked={past} onChange={(e) => setPast(e.target.checked)} /> Show {hidden} not on site this day</label>}
        {canEdit && <button onClick={() => void openAssign()} className="flex items-center gap-1.5 rounded-lg bg-brand-accent px-3.5 py-2 text-sm font-semibold text-white hover:opacity-90"><Plus size={15} /> Equipment</button>}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="On site" value={String(rows.filter((e) => e.day?.deploymentId).length)} hint="on this day" />
        <Stat label="Shifts" value={num2(total.shifts)} />
        <Stat label="With a reading" value={String(total.ran)} />
        {costs ? <Stat label="Unbilled rent" value={inr(total.unbilled)} hint="all days" /> : <Stat label="Running now" value={String(rows.filter((e) => e.day?.running).length)} />}
      </div>
      {(notice || error) && <Problem text={notice || error} />}

      {visible.length === 0 ? (
        <Empty title={rows.length === 0 ? "No equipment on this project" : "No machine on site this day"}>{rows.length === 0 ? "Use + Equipment to bring one here, with its rent." : "Pick another day, or show the ones that have left."}</Empty>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full min-w-[860px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50 text-left text-xs text-gray-500">
                <th className="px-4 py-2 font-medium">Equipment</th>
                <th className="px-3 py-2 font-medium">Remaining fuel</th>
                <th className="px-3 py-2 font-medium">Vendor</th>
                <th className="px-3 py-2 font-medium">Shift</th>
                <th className="px-3 py-2 text-right font-medium">Reading</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {visible.map((e) => {
                const d = e.day!;
                const now = String(Number(d.shifts));
                return (
                  <tr key={e.id} onClick={() => setOpen(e.id)} className="cursor-pointer border-b border-gray-50 last:border-b-0 hover:bg-cyan-50/40">
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-gray-800">{machineName(e)}</div>
                      <div className="mt-0.5"><Alerts e={e} /></div>
                    </td>
                    <td className="px-3 py-2.5 text-gray-700"><Remaining e={e} /></td>
                    <td className="px-3 py-2.5 text-gray-700">
                      <div className="flex items-center gap-1.5"><span className="truncate">{e.vendorName ?? <Dash />}</span> <OwnerTag e={e} /></div>
                      {Number(d.rentAmount) > 0 && <div className="text-xs text-gray-400">{inr(Number(d.rentAmount))} {rentPer(d.rentType)}</div>}
                    </td>
                    <td className="px-3 py-2.5" onClick={(ev) => ev.stopPropagation()}>
                      {canAdd && d.deploymentId && !d.shiftBilled ? (
                        <Select
                          size="sm" className="w-28" disabled={saving === e.id} value={now} title={d.shiftRemark ?? undefined}
                          onChange={(v) => void mark(e, Number(v))}
                          onCreate={() => setForm({ kind: "SHIFT", m: e })} createLabel="Custom or remark"
                          options={(SHIFTS.includes(now) ? SHIFTS : [...SHIFTS, now]).map((s) => ({ value: s, label: s === "0" ? "No shift" : s }))}
                        />
                      ) : <span className="text-gray-700">{num2(d.shifts)}{d.shiftBilled && <span className="ml-1 text-[11px] text-gray-400">billed</span>}</span>}
                      {d.shiftRemark && <div className="mt-0.5 max-w-[160px] truncate text-[11px] text-gray-400">{d.shiftRemark}</div>}
                    </td>
                    <td className="px-3 py-2.5 text-right text-gray-800">{Number(d.used) > 0 ? <b>{num2(d.used)} {unitShort(e.unit)}</b> : d.running ? <span className="font-medium text-emerald-700">Running</span> : <Dash />}</td>
                    <td className="px-3 py-2.5" onClick={(ev) => ev.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        {canAdd && e.active && (d.running || d.deploymentId) && (
                          <>
                            <button onClick={() => setForm({ kind: "READING", m: e })} className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${d.running ? "bg-rose-50 text-rose-700 hover:bg-rose-100" : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"}`}>
                              {d.running ? <><Square size={12} /> Stop</> : <><Play size={12} /> Start</>}
                            </button>
                            <button onClick={() => setForm({ kind: "FUEL", m: e })} title="Add fuel" aria-label="Add fuel" className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700"><Droplets size={15} /></button>
                          </>
                        )}
                        <RowMenu align="right" buttonLabel="Machine actions">{(close) => <RowMenuItem icon={Search} label="Open machine" onClick={() => { close(); setOpen(e.id); }} />}</RowMenu>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {open != null && (
        <Drawer title="Equipment" width="max-w-3xl" guardOnClose={false} onClose={() => setOpen(null)}>
          <MachineView id={open} projectId={projectId} date={date} onChanged={() => void load()} onDeleted={() => setOpen(null)} />
        </Drawer>
      )}
      {form?.kind === "READING" && (
        <ReadingForm machine={form.m} projectId={projectId} date={date} existing={form.m.day?.running ?? undefined} shifts={Number(form.m.day?.shifts ?? 0)}
          onClose={() => setForm((f) => (f?.kind === "READING" ? null : f))} onDone={() => void load()} onFuel={() => setForm({ kind: "FUEL", m: form.m })} />
      )}
      {form?.kind === "FUEL" && <FuelForm machine={form.m} projectId={projectId} date={date} onClose={() => setForm(null)} onDone={() => void load()} />}
      {form?.kind === "SHIFT" && <ShiftDialog m={form.m} onClose={() => setForm(null)} onSave={(n, r) => mark(form.m, n, r)} />}
      {form?.kind === "ASSIGN" && (
        <AssignForm machines={all.filter((e) => e.active && !here.has(e.id))} projectId={projectId} onNew={can("EQUIPMENT:CREATE") ? () => setForm({ kind: "NEW" }) : undefined} onClose={() => setForm(null)} onDone={() => void load()} />
      )}
      {form?.kind === "NEW" && <MachineForm onClose={() => setForm((f) => (f?.kind === "NEW" ? null : f))} onSaved={(e) => { setAll((p) => [...p, e]); setForm({ kind: "ASSIGN" }); }} />}
    </div>
  );
}

function ShiftDialog({ m, onClose, onSave }: { m: Equipment; onClose: () => void; onSave: (shifts: number, remark: string) => Promise<boolean> }) {
  const [n, setN] = useState(Number(m.day?.shifts ?? 0) || 1);
  const [remark, setRemark] = useState(m.day?.shiftRemark ?? "");
  return (
    <Modal onClose={onClose}>
      <div className="space-y-4 p-5">
        <h3 className="text-base font-semibold text-gray-800">Shift for {machineName(m)}</h3>
        <div className="flex items-center gap-3 text-sm text-gray-600">Shifts <NumBox value={n} onChange={setN} label="Shifts" decimals={2} /></div>
        <input value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="Remark" aria-label="Remark" className="input w-full" />
        <button onClick={() => void onSave(n, remark).then(onClose)} className="w-full rounded-lg bg-brand-accent py-2 text-sm font-semibold text-white hover:opacity-90">Save</button>
      </div>
    </Modal>
  );
}
