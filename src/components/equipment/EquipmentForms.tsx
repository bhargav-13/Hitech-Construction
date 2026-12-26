"use client";

import { useEffect, useMemo, useState } from "react";
import { Drawer } from "@/components/Drawer";
import { Select } from "@/components/Select";
import { DatePicker } from "@/components/DatePicker";
import { DrawerField, NumBox } from "@/components/resources/DrawerBits";
import { ModuleAttachments, PendingAttachmentList, usePendingAttachments } from "@/components/files/ModuleAttachments";
import { useProjects } from "@/lib/useProjects";
import { useProjectAccess } from "@/lib/projectAccess";
import { getItems, getParties, type Item, type Party } from "@/lib/vyaparApi";
import { getBoq, getTargets, type ApiTarget } from "@/lib/projectTargetApi";
import { todayIST, wallClockIST } from "@/lib/datetime";
import { bookDate, inr } from "@/lib/format";
import {
  MEASURES, PAPER_LABEL, RENT_TYPES, SERVICE_LABEL,
  addFuel, createEquipment, deployEquipment, getFuelStock, logUsage, machineName, mileageText, num2, rentByShift,
  savePaper, saveService, unitOne, unitShort, updateDeployment, updateEquipment, updateUsage,
} from "@/lib/equipmentApi";
import type {
  Deployment, Equipment, FuelKind, FuelRecovery, FuelSource, FuelStock, Measure, MileageBasis, Ownership, Paper, PaperKind,
  RentType, ServiceEntry, ServiceKind, ServicePart, UsageEntry,
} from "@/lib/equipmentApi";
import { Plus, Trash2 } from "lucide-react";

/** The Equipment forms: machine, assign to a project, reading, fuel, paper, service. */

const errText = (e: unknown) => (e instanceof Error ? e.message : "That could not be saved.");
const orNull = (s: string) => s.trim() || null;
const numOrNull = (n: number) => (n > 0 ? n : null);
export const costHidden = (can: (n: string) => boolean, seesCost: boolean) => can("PROJECT:VIEW") && !seesCost;

/** Whether this role sees rents and fuel prices — the server's own rule (EquipmentService.seesCosts). */
export function useEquipmentCosts() {
  const { can, seesCost } = useProjectAccess();
  return !costHidden((n) => can(n as never), seesCost);
}

export function useParties() {
  const [parties, setParties] = useState<Party[]>([]);
  useEffect(() => { getParties().then(setParties).catch(() => setParties([])); }, []);
  return useMemo(() => parties.filter((p) => p.isActive !== false), [parties]);
}

function PartyPick({ value, onChange, empty = "No vendor" }: { value: number | null; onChange: (id: number | null) => void; empty?: string }) {
  const parties = useParties();
  return (
    <Select
      searchable
      value={value ? String(value) : ""}
      onChange={(v) => onChange(v ? Number(v) : null)}
      options={[{ value: "", label: empty }, ...parties.map((p) => ({ value: String(p.id), label: p.name }))]}
    />
  );
}

/** Save with one place for the busy state and the server's message. */
function useSave(onClose: () => void, onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(work: () => Promise<void>, problem?: string | null) {
    if (busy) return;
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError("");
    try {
      await work();
      onDone();
      onClose();
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  }
  return { busy, error, run, banner: error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</p> : null };
}

export function Choice<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-lg bg-gray-100 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`flex-1 rounded-md px-3 py-1.5 text-sm whitespace-nowrap transition-colors ${value === o.value ? "bg-white font-medium text-brand-accent shadow-sm" : "text-gray-500 hover:text-gray-800"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const Heading = ({ children }: { children: React.ReactNode }) => <h4 className="border-t border-gray-100 pt-4 text-sm font-semibold text-gray-700">{children}</h4>;
const TextBox = ({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) => (
  <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="input w-full" />
);

// ---------------------------------------------------------------- machine

const UNIT_FOR: Record<Measure, string[]> = {
  CLOCK: ["hours"],
  METER: ["hours", "km"],
  OUTPUT: ["trips", "days", "Cum", "Sqm", "Rmt", "MT"],
};

export function MachineForm({ existing, onClose, onSaved }: { existing?: Equipment; onClose: () => void; onSaved: (e: Equipment) => void }) {
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => { getItems().then(setItems).catch(() => setItems([])); }, []);
  const [f, setF] = useState(() => ({
    name: existing?.name ?? "", code: existing?.code ?? "", make: existing?.make ?? "", model: existing?.model ?? "", category: existing?.category ?? "",
    ownership: existing?.ownership ?? ("RENTED" as Ownership), measure: existing?.measure ?? ("CLOCK" as Measure), unit: existing?.unit ?? "hours",
    fuel: existing?.fuel ?? "Diesel", fuelItemId: existing?.fuelItemId ?? null,
    expectedMileage: Number(existing?.expectedMileage ?? 0), mileageBasis: existing?.mileageBasis ?? ("L_PER_UNIT" as MileageBasis),
    trackTrips: existing?.trackTrips ?? false, distanceUnit: existing?.distanceUnit ?? "km", loadUnit: existing?.loadUnit ?? "MT",
    openingFuel: Number(existing?.openingFuel ?? 0), openingFuelOn: existing?.openingFuelOn ?? "",
    serviceEveryUsage: Number(existing?.serviceEveryUsage ?? 0), serviceEveryDays: Number(existing?.serviceEveryDays ?? 0), lastServiceOn: existing?.lastServiceOn ?? "",
    vendorPartyId: existing?.vendorPartyId ?? null, notes: existing?.notes ?? "", active: existing?.active ?? true,
  }));
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  // A new machine's fuel is matched to the material of that name, so filling it can use site stock.
  const matched = useMemo(() => items.find((i) => i.name.trim().toLowerCase() === f.fuel.trim().toLowerCase())?.id ?? null, [items, f.fuel]);
  const fuelItemId = f.fuelItemId ?? (existing ? null : matched);
  const locked = (existing?.usageEntries ?? 0) > 0;
  const units = [...new Set([...UNIT_FOR[f.measure], f.unit])];
  const { busy, banner, run } = useSave(onClose, () => {});

  const save = () =>
    run(async () => {
      const body = {
        ...f, name: f.name.trim(), code: orNull(f.code), make: orNull(f.make), model: orNull(f.model), category: orNull(f.category),
        fuel: orNull(f.fuel), fuelItemId, distanceUnit: f.trackTrips ? orNull(f.distanceUnit) : null, loadUnit: f.trackTrips ? orNull(f.loadUnit) : null,
        openingFuelOn: f.openingFuelOn || null, serviceEveryUsage: numOrNull(f.serviceEveryUsage), serviceEveryDays: numOrNull(Math.round(f.serviceEveryDays)),
        lastServiceOn: f.lastServiceOn || null, notes: orNull(f.notes),
      };
      onSaved(existing ? await updateEquipment(existing.id, body) : await createEquipment(body));
    }, f.name.trim() ? null : "Enter the machine's name.");

  return (
    <Drawer title={existing ? "Edit equipment" : "New equipment"} onClose={onClose} onSave={() => void save()} saveLabel={busy ? "Saving…" : "Save"} width="max-w-2xl">
      <div className="space-y-4">
        {banner}
        <div className="grid gap-3 sm:grid-cols-2">
          <DrawerField label="Name *"><TextBox value={f.name} onChange={(name) => set({ name })} placeholder="JCB 3DX" /></DrawerField>
          <DrawerField label="Number"><TextBox value={f.code} onChange={(code) => set({ code })} placeholder="GJ 03 AB 1234" /></DrawerField>
          <DrawerField label="Make"><TextBox value={f.make} onChange={(make) => set({ make })} /></DrawerField>
          <DrawerField label="Model"><TextBox value={f.model} onChange={(model) => set({ model })} /></DrawerField>
          <DrawerField label="Category"><TextBox value={f.category} onChange={(category) => set({ category })} placeholder="Earth moving" /></DrawerField>
          <DrawerField label="Ownership">
            <Choice value={f.ownership} onChange={(ownership) => set({ ownership })} options={[{ value: "RENTED", label: "Rented" }, { value: "OWNED", label: "Owned" }]} />
          </DrawerField>
          {f.ownership === "RENTED" && <DrawerField label="Rented from"><PartyPick value={f.vendorPartyId} onChange={(vendorPartyId) => set({ vendorPartyId })} /></DrawerField>}
        </div>

        <Heading>How it is measured</Heading>
        <div className="grid gap-3 sm:grid-cols-2">
          <DrawerField label="Reading" hint={MEASURES.find((m) => m.value === f.measure)?.hint}>
            <Choice
              value={f.measure}
              onChange={(measure) => set({ measure, unit: locked || UNIT_FOR[measure].includes(f.unit) ? f.unit : UNIT_FOR[measure][0] })}
              options={MEASURES}
            />
          </DrawerField>
          <DrawerField label="Unit" hint={locked ? "Fixed: it already has readings in this unit." : undefined}>
            <Select disabled={locked} value={f.unit} onChange={(unit) => set({ unit })} options={units.map((u) => ({ value: u, label: u }))} />
          </DrawerField>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={f.trackTrips} onChange={(e) => set({ trackTrips: e.target.checked })} /> Also note trips, distance and load
        </label>
        {f.trackTrips && (
          <div className="grid gap-3 sm:grid-cols-2">
            <DrawerField label="Distance in"><TextBox value={f.distanceUnit} onChange={(distanceUnit) => set({ distanceUnit })} /></DrawerField>
            <DrawerField label="Load in"><TextBox value={f.loadUnit} onChange={(loadUnit) => set({ loadUnit })} /></DrawerField>
          </div>
        )}

        <Heading>Fuel</Heading>
        <div className="grid gap-3 sm:grid-cols-2">
          <DrawerField label="Fuel"><TextBox value={f.fuel} onChange={(fuel) => set({ fuel })} placeholder="Diesel" /></DrawerField>
          <DrawerField label="Material in site stock" hint="Filling it from the site takes this material out of stock.">
            <Select
              searchable
              value={fuelItemId ? String(fuelItemId) : ""}
              onChange={(v) => set({ fuelItemId: v ? Number(v) : null })}
              options={[{ value: "", label: "Not linked" }, ...items.filter((i) => /lit|ltr|gal|kg/i.test(i.unit) || i.id === fuelItemId).map((i) => ({ value: String(i.id), label: `${i.name} · ${i.unit}` }))]}
            />
          </DrawerField>
          <DrawerField label="Expected mileage" hint="Used to work out fuel burnt, and to flag a machine that burns more.">
            <div className="flex gap-2">
              <NumBox value={f.expectedMileage} onChange={(expectedMileage) => set({ expectedMileage })} label="Expected mileage" decimals={3} />
              <Select
                className="flex-1"
                value={f.mileageBasis}
                onChange={(v) => set({ mileageBasis: v as MileageBasis })}
                options={[{ value: "L_PER_UNIT", label: `litres per ${unitOne(f.unit)}` }, { value: "UNIT_PER_L", label: `${unitShort(f.unit)} per litre` }]}
              />
            </div>
          </DrawerField>
          <DrawerField label="Fuel in tank" hint="Counting starts from this day. Empty = from the first fill.">
            <div className="flex gap-2">
              <NumBox value={f.openingFuel} onChange={(openingFuel) => set({ openingFuel })} label="Fuel in tank" decimals={2} />
              <DatePicker className="flex-1" value={f.openingFuelOn} onChange={(openingFuelOn) => set({ openingFuelOn })} max={todayIST()} placeholder="As on" />
            </div>
          </DrawerField>
        </div>

        <Heading>Service due</Heading>
        <div className="grid gap-3 sm:grid-cols-3">
          <DrawerField label={`Every (${unitShort(f.unit)})`}><NumBox className="w-full" value={f.serviceEveryUsage} onChange={(serviceEveryUsage) => set({ serviceEveryUsage })} label="Service every" /></DrawerField>
          <DrawerField label="Or every (days)"><NumBox className="w-full" value={f.serviceEveryDays} onChange={(serviceEveryDays) => set({ serviceEveryDays })} label="Service every days" decimals={0} /></DrawerField>
          <DrawerField label="Last serviced on"><DatePicker value={f.lastServiceOn} onChange={(lastServiceOn) => set({ lastServiceOn })} max={todayIST()} /></DrawerField>
        </div>

        <DrawerField label="Notes"><textarea value={f.notes} onChange={(e) => set({ notes: e.target.value })} rows={2} className="input w-full" /></DrawerField>
        {existing && (
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={f.active} onChange={(e) => set({ active: e.target.checked })} /> Active
          </label>
        )}
      </div>
    </Drawer>
  );
}

// ---------------------------------------------------------------- on a project

/** Assign a machine to a project, or change the assignment. Without `machine`, one is picked first. */
export function AssignForm({ machine, machines, projectId, existing, onNew, onClose, onDone }: {
  machine?: Equipment;
  /** Those that can be picked when `machine` isn't given. */
  machines?: Equipment[];
  projectId?: number | null;
  existing?: Deployment;
  onNew?: () => void;
  onClose: () => void;
  onDone: () => void;
}) {
  const { projects } = useProjects();
  const costs = useEquipmentCosts();
  const [picked, setPicked] = useState("");
  const m = machine ?? machines?.find((x) => String(x.id) === picked);
  const [project, setProject] = useState(existing?.projectId ? String(existing.projectId) : projectId ? String(projectId) : "");
  const [vendor, setVendor] = useState<number | null | undefined>(existing ? existing.vendorPartyId : undefined);
  const [rent, setRent] = useState(Number(existing?.rentAmount ?? 0));
  const [rentType, setRentType] = useState<RentType>(existing?.rentType ?? "monthly");
  const [recovery, setRecovery] = useState<FuelRecovery>(existing?.fuelRecovery ?? "FREE");
  const [from, setFrom] = useState(existing ? existing.startedOn ?? "" : todayIST());
  const [to, setTo] = useState(existing?.endedOn ?? "");
  const { busy, banner, run } = useSave(onClose, onDone);
  const vendorId = vendor === undefined ? m?.vendorPartyId ?? null : vendor;
  const rented = m?.ownership !== "OWNED";

  const save = () =>
    run(async () => {
      const body = {
        projectId: Number(project), vendorPartyId: rented ? vendorId : null, rentAmount: rented ? rent : 0, rentType: rented ? rentType : null,
        fuelRecovery: rented ? recovery : ("FREE" as const), startedOn: from || null, endedOn: to || null,
      };
      if (existing) await updateDeployment(existing.id, body);
      else await deployEquipment(m!.id, body);
    }, !m ? "Pick the machine." : !project ? "Pick the project." : null);

  return (
    <Drawer title={existing ? "Edit assignment" : "Add equipment to project"} onClose={onClose} onSave={() => void save()} saveLabel={busy ? "Saving…" : "Save"}>
      <div className="space-y-4">
        {banner}
        {machine ? (
          <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm font-medium text-gray-700">{machineName(machine)}</p>
        ) : (
          <DrawerField label="Machine *">
            <Select
              searchable
              value={picked}
              onChange={setPicked}
              placeholder="Select equipment"
              onCreate={onNew}
              createLabel="New equipment"
              options={(machines ?? []).map((x) => ({ value: String(x.id), label: `${machineName(x)}${x.vendorName ? ` · ${x.vendorName}` : ""}` }))}
            />
          </DrawerField>
        )}
        {(!projectId || existing) && (
          <DrawerField label="Project *">
            <Select searchable value={project} onChange={setProject} placeholder="Select project" options={projects.map((p) => ({ value: String(p.id), label: p.name }))} />
          </DrawerField>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <DrawerField label="On site from"><DatePicker value={from} onChange={setFrom} /></DrawerField>
          <DrawerField label="Left on" hint="Leave empty while it is still here."><DatePicker value={to} onChange={setTo} min={from || undefined} /></DrawerField>
        </div>
        {rented && (
          <>
            <DrawerField label="Rented from"><PartyPick value={vendorId} onChange={setVendor} /></DrawerField>
            {costs && (
              <DrawerField
                label="Rent"
                hint={
                  rentType === "monthly" ? `One shift = rent ÷ 30${rent > 0 ? ` = ${inr(rent / 30)}` : ""}` : rentType === "daily" ? "One shift = the day's rent" : "Counted from the readings"
                }
              >
                <div className="flex gap-2">
                  <NumBox className="w-32" value={rent} onChange={setRent} label="Rent" decimals={2} />
                  <Select className="flex-1" value={rentType} onChange={(v) => setRentType(v as RentType)} options={RENT_TYPES} />
                </div>
              </DrawerField>
            )}
            {existing && costs && <p className="text-xs text-gray-400">A new rent also changes the days that aren&apos;t on a bill yet. Billed days stay as billed.</p>}
            <DrawerField label="Fuel we put in" hint={recovery === "DEBIT" ? "Its cost is taken off the vendor's rent bill." : "We bear the cost."}>
              <Choice value={recovery} onChange={setRecovery} options={[{ value: "FREE", label: "Free issue" }, { value: "DEBIT", label: "Debit to vendor" }]} />
            </DrawerField>
          </>
        )}
      </div>
    </Drawer>
  );
}

// ---------------------------------------------------------------- reading

function useTargets(projectId: number | null) {
  const [targets, setTargets] = useState<ApiTarget[]>([]);
  useEffect(() => {
    if (!projectId) return;
    let off = false;
    // No BOQ, or no right to see it: the reading is simply not linked to one.
    getBoq(projectId).then((b) => (b ? getTargets(projectId) : [])).then((t) => { if (!off) setTargets(t); }).catch(() => { if (!off) setTargets([]); });
    return () => { off = true; };
  }, [projectId]);
  return targets;
}

function TargetPick({ projectId, value, onChange }: { projectId: number | null; value: number | null; onChange: (id: number | null) => void }) {
  const targets = useTargets(projectId);
  if (targets.length === 0 && !value) return null;
  return (
    <DrawerField label="Work it did (BOQ target)">
      <Select searchable value={value ? String(value) : ""} onChange={(v) => onChange(v ? Number(v) : null)} options={[{ value: "", label: "Not linked" }, ...targets.map((t) => ({ value: String(t.id), label: t.name }))]} />
    </DrawerField>
  );
}

const hm = (iso: string | null | undefined) => (iso ? iso.slice(11, 16) : "");
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const nowHm = () => wallClockIST().slice(11, 16);

export function ReadingForm({ machine, projectId, date, existing, shifts = 0, onFuel, onClose, onDone }: {
  machine: Equipment;
  projectId: number;
  date: string;
  existing?: UsageEntry;
  /** Shifts already marked that day. */
  shifts?: number;
  /** Opens Add fuel after saving. */
  onFuel?: () => void;
  onClose: () => void;
  onDone: () => void;
}) {
  const stopping = !!existing && Number(existing.usedQty) === 0 && existing.trips === 0;
  const [on, setOn] = useState(existing?.usedOn ?? date);
  const [start, setStart] = useState(existing ? hm(existing.startAt) : machine.measure === "CLOCK" && date === todayIST() ? nowHm() : "");
  const [stop, setStop] = useState(hm(existing?.stopAt) || (stopping && machine.measure === "CLOCK" ? nowHm() : ""));
  const [from, setFrom] = useState<string>(existing?.startReading != null ? String(existing.startReading) : "");
  const [to, setTo] = useState<string>(existing?.stopReading != null ? String(existing.stopReading) : "");
  const [qty, setQty] = useState(Number(existing?.usedQty ?? 0));
  const [trips, setTrips] = useState(existing?.trips ?? 0);
  const [distance, setDistance] = useState(Number(existing?.distance ?? 0));
  const [load, setLoad] = useState(Number(existing?.loadQty ?? 0));
  const [burnt, setBurnt] = useState(existing?.consumedMeasured ? Number(existing.consumedQty) : 0);
  const [target, setTarget] = useState<number | null>(existing?.targetId ?? null);
  const [note, setNote] = useState(existing?.note ?? "");
  const [mark, setMark] = useState(true);
  const photos = usePendingAttachments("EQUIPMENT_READING", { label: `${machineName(machine)} reading` });
  const { busy, banner, run } = useSave(onClose, onDone);

  const clock = machine.measure === "CLOCK";
  const meter = machine.measure === "METER";
  const ran = clock
    ? start && stop ? ((minutes(stop) - minutes(start) + 1440) % 1440 || 1440) / 60 : 0
    : meter ? (from && to ? Number(to) - Number(from) : 0) : machine.unit === "trips" ? trips : qty;
  // An entry from before readings were kept has only its hours: leave them alone unless times are given.
  const kept = existing && !stopping && ran <= 0 ? Number(existing.usedQty) : null;
  const running = (clock && !!start && !stop && kept == null) || (meter && !!from && !to && kept == null);
  const mileage = Number(machine.expectedMileage);
  const expected = mileage > 0 && ran > 0 ? (machine.mileageBasis === "UNIT_PER_L" ? ran / mileage : ran * mileage) : null;
  const offerShift = !existing && shifts === 0;

  const save = (thenFuel: boolean) =>
    run(async () => {
      const at = (t: string) => (t ? `${on}T${t}` : null);
      const body = {
        projectId, usedOn: on, startAt: clock ? at(start) : null, stopAt: clock ? at(stop) : null,
        startReading: meter && from ? Number(from) : null, stopReading: meter && to ? Number(to) : null,
        usedQty: kept ?? (clock || meter ? null : ran), trips: machine.trackTrips || machine.unit === "trips" ? trips : null,
        distance: machine.trackTrips && machine.unit !== "km" ? distance : null, loadQty: machine.trackTrips ? load : null,
        consumedQty: numOrNull(burnt), targetId: target, note: orNull(note), markShifts: offerShift && mark ? 1 : null,
      };
      const saved = existing ? await updateUsage(existing.id, body) : await logUsage(machine.id, body);
      await photos.flush(saved.id, projectId);
      if (thenFuel) onFuel?.();
    }, meter && ran < 0 ? "The stop reading is lower than the start reading." : ran <= 0 && !running && kept == null ? (clock || meter ? "Enter the start, and the stop when it is done." : "Enter how much it did.") : null);

  return (
    <Drawer
      title={stopping ? "Stop reading" : existing ? "Edit reading" : "Start reading"}
      onClose={onClose}
      onSave={() => void save(false)}
      saveLabel={busy ? "Saving…" : running ? "Save as running" : "Save"}
      footer={onFuel ? <button type="button" onClick={() => void save(true)} className="ml-auto rounded-lg border border-brand-accent px-4 py-2 text-sm font-medium text-brand-accent hover:bg-cyan-50">Save &amp; add fuel</button> : undefined}
    >
      <div className="space-y-4">
        {banner}
        <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm font-medium text-gray-700">{machineName(machine)}</p>
        <DrawerField label="Date"><DatePicker value={on} onChange={setOn} max={todayIST()} /></DrawerField>
        {clock && (
          <div className="grid grid-cols-2 gap-3">
            <DrawerField label="Start"><input type="time" value={start} onChange={(e) => setStart(e.target.value)} className="input w-full" aria-label="Start time" /></DrawerField>
            <DrawerField label="Stop" hint="Empty while it is still running."><input type="time" value={stop} onChange={(e) => setStop(e.target.value)} className="input w-full" aria-label="Stop time" /></DrawerField>
          </div>
        )}
        {meter && (
          <div className="grid grid-cols-2 gap-3">
            <DrawerField label={`Start (${unitShort(machine.unit)})`}><input type="number" min="0" step="any" value={from} onChange={(e) => setFrom(e.target.value)} className="input w-full" aria-label="Start reading" /></DrawerField>
            <DrawerField label={`Stop (${unitShort(machine.unit)})`} hint="Empty while it is still running."><input type="number" min="0" step="any" value={to} onChange={(e) => setTo(e.target.value)} className="input w-full" aria-label="Stop reading" /></DrawerField>
          </div>
        )}
        {!clock && !meter && machine.unit !== "trips" && (
          <DrawerField label={`Work done (${machine.unit})`}><NumBox className="w-full" value={qty} onChange={setQty} label="Work done" decimals={3} /></DrawerField>
        )}
        {(machine.trackTrips || machine.unit === "trips") && (
          <div className="grid grid-cols-3 gap-3">
            <DrawerField label="Trips"><NumBox className="w-full" value={trips} onChange={(n) => setTrips(Math.round(n))} label="Trips" decimals={0} /></DrawerField>
            {machine.unit !== "km" && <DrawerField label={`Distance (${machine.distanceUnit ?? "km"})`}><NumBox className="w-full" value={distance} onChange={setDistance} label="Distance" decimals={2} /></DrawerField>}
            <DrawerField label={`Load (${machine.loadUnit ?? "MT"})`}><NumBox className="w-full" value={load} onChange={setLoad} label="Load" decimals={3} /></DrawerField>
          </div>
        )}
        {(ran > 0 || kept != null) && (
          <p className="rounded-lg bg-cyan-50 px-3 py-2 text-sm text-cyan-800">
            Ran <b>{num2(kept ?? ran)} {unitShort(machine.unit)}</b>
            {clock && stop && start && minutes(stop) <= minutes(start) && " (past midnight)"}
            {expected != null && burnt === 0 && <> · about <b>{num2(expected)} L</b> of fuel at {mileageText(mileage, machine.unit, machine.mileageBasis)}</>}
          </p>
        )}
        <DrawerField label="Fuel burnt (litres)" hint="Only if it was measured. Otherwise it is worked out from the mileage.">
          <NumBox value={burnt} onChange={setBurnt} label="Fuel burnt" decimals={2} />
        </DrawerField>
        <TargetPick projectId={projectId} value={target} onChange={setTarget} />
        {offerShift && (
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={mark} onChange={(e) => setMark(e.target.checked)} /> Mark 1 shift for this day
          </label>
        )}
        <DrawerField label="Notes"><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="input w-full" /></DrawerField>
        {existing
          ? <ModuleAttachments module="EQUIPMENT_READING" sourceId={existing.id} projectId={projectId} label={`${machineName(machine)} reading`} />
          : <PendingAttachmentList pending={photos} hint="Photos of the meter at start and stop." />}
      </div>
    </Drawer>
  );
}

// ---------------------------------------------------------------- fuel

export function FuelForm({ machine, projectId, date, adjust = false, onClose, onDone }: {
  machine: Equipment; projectId: number; date: string; adjust?: boolean; onClose: () => void; onDone: () => void;
}) {
  const costs = useEquipmentCosts();
  const [kind, setKind] = useState<FuelKind>(adjust ? "DOWN" : "ADD");
  const [source, setSource] = useState<FuelSource>("SITE_STOCK");
  const [on, setOn] = useState(date);
  const [qty, setQty] = useState(0);
  const [rate, setRate] = useState(0);
  const [party, setParty] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [stock, setStock] = useState<FuelStock | null>(null);
  const { busy, banner, run } = useSave(onClose, onDone);
  useEffect(() => { if (!adjust) getFuelStock(machine.id, projectId).then(setStock).catch(() => setStock(null)); }, [adjust, machine.id, projectId]);

  const left = machine.remainingFuel;
  const after = left == null ? null : Number(left) + (kind === "DOWN" ? -qty : qty);
  const fromStock = kind === "ADD" && source === "SITE_STOCK";
  const short = fromStock && stock != null && qty > Number(stock.inStock);
  const problem = !(qty > 0) ? "Enter the quantity." : short ? "The site doesn't have that much." : source === "PUMP" && kind === "ADD" && !party ? "Pick the petrol pump." : null;

  const save = () =>
    run(async () => {
      await addFuel(machine.id, {
        projectId, kind, onDate: on, qty, note: orNull(note), targetId: target,
        ...(kind === "ADD" ? { source, ...(source === "PUMP" ? { partyId: party, rate } : {}) } : {}),
      });
    }, problem);

  return (
    <Drawer title={adjust ? "Correct the fuel" : "Add fuel"} onClose={onClose} onSave={() => void save()} saveLabel={busy ? "Saving…" : "Save"}>
      <div className="space-y-4">
        {banner}
        <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm font-medium text-gray-700">{machineName(machine)}</p>
        {adjust ? (
          <Choice value={kind} onChange={setKind} options={[{ value: "DOWN", label: "Decrease" }, { value: "UP", label: "Increase" }]} />
        ) : (
          <DrawerField label="From">
            <Choice value={source} onChange={setSource} options={[{ value: "SITE_STOCK", label: "Site stock" }, { value: "PUMP", label: "Petrol pump" }, ...(machine.ownership === "RENTED" ? [{ value: "VENDOR" as const, label: "Vendor filled it" }] : [])]} />
          </DrawerField>
        )}
        {fromStock && stock && (
          <p className={`rounded-lg px-3 py-2 text-sm ${short || !stock.itemId || !stock.hasStore ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>
            {!stock.itemId ? "This machine's fuel isn't linked to a material. Edit the machine to link it." : !stock.hasStore ? "This project has no site stock yet." : `${num2(stock.inStock)} ${stock.unit ?? "Litre"} of ${stock.itemName} in stock on this site`}
          </p>
        )}
        {kind === "ADD" && source === "PUMP" && (
          <>
            <DrawerField label="Petrol pump *"><PartyPick value={party} onChange={setParty} empty="Select party" /></DrawerField>
            {costs && <DrawerField label="Rate per litre" hint="Goes to Unbilled, where the pump's bill is made."><NumBox value={rate} onChange={setRate} label="Rate per litre" decimals={2} /></DrawerField>}
          </>
        )}
        <div className="grid grid-cols-2 gap-3">
          <DrawerField label="Date"><DatePicker value={on} onChange={setOn} max={todayIST()} /></DrawerField>
          <DrawerField label="Quantity (litres) *"><NumBox className="w-full" value={qty} onChange={setQty} label="Quantity" decimals={2} warn={short} /></DrawerField>
        </div>
        {after != null && qty > 0 && (
          <p className="rounded-lg bg-cyan-50 px-3 py-2 text-sm text-cyan-800">In the tank: {num2(left)} → <b>{num2(after)} L</b></p>
        )}
        {kind === "ADD" && <TargetPick projectId={projectId} value={target} onChange={setTarget} />}
        <DrawerField label="Notes"><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="input w-full" /></DrawerField>
      </div>
    </Drawer>
  );
}

// ---------------------------------------------------------------- paper

export function PaperForm({ machine, existing, onClose, onDone }: { machine: Equipment; existing?: Paper; onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState<PaperKind>(existing?.kind ?? "INSURANCE");
  const [provider, setProvider] = useState(existing?.provider ?? "");
  const [refNo, setRefNo] = useState(existing?.refNo ?? "");
  const [start, setStart] = useState(existing?.startOn ?? "");
  const [expiry, setExpiry] = useState(existing?.expiryOn ?? "");
  const [inspection, setInspection] = useState(existing?.inspectionDueOn ?? "");
  const [note, setNote] = useState(existing?.note ?? "");
  const files = usePendingAttachments("EQUIPMENT_PAPER", { label: `${machineName(machine)} ${PAPER_LABEL[kind]}` });
  const { busy, banner, run } = useSave(onClose, onDone);
  const save = () =>
    run(async () => {
      const p = await savePaper(machine.id, existing?.id ?? null, {
        kind, provider: orNull(provider), refNo: orNull(refNo), startOn: start || null, expiryOn: expiry || null, inspectionDueOn: kind === "FITNESS" ? inspection || null : null, note: orNull(note),
      });
      await files.flush(p.id, null);
    });
  return (
    <Drawer title={existing ? "Edit paper" : "Add paper"} onClose={onClose} onSave={() => void save()} saveLabel={busy ? "Saving…" : "Save"}>
      <div className="space-y-4">
        {banner}
        <DrawerField label="Paper"><Select value={kind} onChange={(v) => setKind(v as PaperKind)} options={Object.entries(PAPER_LABEL).map(([value, label]) => ({ value, label }))} /></DrawerField>
        <div className="grid gap-3 sm:grid-cols-2">
          <DrawerField label={kind === "INSURANCE" ? "Company" : "Issued by"}><TextBox value={provider} onChange={setProvider} /></DrawerField>
          <DrawerField label="Number"><TextBox value={refNo} onChange={setRefNo} /></DrawerField>
          <DrawerField label="Valid from"><DatePicker value={start} onChange={setStart} /></DrawerField>
          <DrawerField label="Expires on" hint="Flagged 30 days before."><DatePicker value={expiry} onChange={setExpiry} /></DrawerField>
          {kind === "FITNESS" && <DrawerField label="Inspection due on"><DatePicker value={inspection} onChange={setInspection} /></DrawerField>}
        </div>
        <DrawerField label="Notes"><TextBox value={note} onChange={setNote} /></DrawerField>
        {existing ? <ModuleAttachments module="EQUIPMENT_PAPER" sourceId={existing.id} projectId={null} label={`${machineName(machine)} ${PAPER_LABEL[kind]}`} /> : <PendingAttachmentList pending={files} hint="A photo or PDF of the paper." />}
      </div>
    </Drawer>
  );
}

// ---------------------------------------------------------------- service

export function ServiceForm({ machine, machines, projectId, existing, onClose, onDone }: {
  machine?: Pick<Equipment, "id" | "name" | "code" | "activeProjectIds">;
  machines?: Equipment[];
  projectId?: number | null;
  existing?: ServiceEntry;
  onClose: () => void;
  onDone: () => void;
}) {
  const costs = useEquipmentCosts();
  const { projects } = useProjects();
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => { getItems().then(setItems).catch(() => setItems([])); }, []);
  const [picked, setPicked] = useState("");
  const m = machine ?? machines?.find((x) => String(x.id) === picked);
  const [kind, setKind] = useState<ServiceKind>(existing?.kind ?? "SCHEDULED");
  const [project, setProject] = useState<string | null>(existing ? (existing.projectId ? String(existing.projectId) : "") : projectId ? String(projectId) : null);
  const [sent, setSent] = useState(existing?.sentOn ?? todayIST());
  const [expected, setExpected] = useState(existing?.expectedOn ?? "");
  const [completed, setCompleted] = useState(existing?.completedOn ?? "");
  const [vendor, setVendor] = useState<number | null>(existing?.vendorPartyId ?? null);
  const [invoiceNo, setInvoiceNo] = useState(existing?.invoiceNo ?? "");
  const [parts, setParts] = useState<ServicePart[]>(existing?.parts ?? []);
  const [otherLabel, setOtherLabel] = useState(existing?.otherLabel ?? "Labour");
  const [other, setOther] = useState(Number(existing?.otherCost ?? 0));
  const [remarks, setRemarks] = useState(existing?.remarks ?? "");
  const files = usePendingAttachments("EQUIPMENT_SERVICE", { label: "Service bill" });
  const { busy, banner, run } = useSave(onClose, onDone);
  // Where it stands now, until somebody says otherwise.
  const projectValue = project ?? (m?.activeProjectIds.length === 1 ? String(m.activeProjectIds[0]) : "");
  const total = parts.reduce((s, p) => s + Number(p.qty) * Number(p.unitCost ?? 0), 0) + other;
  const part = (i: number, p: Partial<ServicePart>) => setParts((all) => all.map((x, k) => (k === i ? { ...x, ...p } : x)));

  const save = (done: boolean) =>
    run(async () => {
      const s = await saveService(m!.id, existing?.id ?? null, {
        projectId: projectValue ? Number(projectValue) : null, kind, sentOn: sent, expectedOn: expected || null,
        completedOn: completed || (done ? (todayIST() < sent ? sent : todayIST()) : null),
        vendorPartyId: vendor, invoiceNo: orNull(invoiceNo), parts: parts.filter((p) => p.name.trim()), otherLabel: orNull(otherLabel), otherCost: other, remarks: orNull(remarks),
      });
      await files.flush(s.id, s.projectId);
    }, !m ? "Pick the machine." : !sent ? "Enter the date it was sent." : null);

  return (
    <Drawer
      title={existing ? "Edit service" : "New service"}
      width="max-w-2xl"
      onClose={onClose}
      onSave={() => void save(false)}
      saveLabel={busy ? "Saving…" : "Save"}
      footer={
        <>
          {costs ? <span className="text-sm text-gray-500">Total <b className="ml-1 text-base text-gray-900 tabular-nums">{inr(total)}</b></span> : <span />}
          {!completed && <button type="button" onClick={() => void save(true)} className="rounded-lg border border-brand-accent px-4 py-2 text-sm font-medium text-brand-accent hover:bg-cyan-50">Save &amp; mark completed</button>}
        </>
      }
    >
      <div className="space-y-4">
        {banner}
        {machine ? <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm font-medium text-gray-700">{machineName(machine)}</p> : (
          <DrawerField label="Machine *"><Select searchable value={picked} onChange={setPicked} placeholder="Select equipment" options={(machines ?? []).map((x) => ({ value: String(x.id), label: machineName(x) }))} /></DrawerField>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <DrawerField label="Type"><Select value={kind} onChange={(v) => setKind(v as ServiceKind)} options={Object.entries(SERVICE_LABEL).map(([value, label]) => ({ value, label }))} /></DrawerField>
          <DrawerField label="Cost goes to project"><Select searchable value={projectValue} onChange={setProject} options={[{ value: "", label: "No project" }, ...projects.map((p) => ({ value: String(p.id), label: p.name }))]} /></DrawerField>
          <DrawerField label="Workshop / vendor"><PartyPick value={vendor} onChange={setVendor} /></DrawerField>
          <DrawerField label="Their invoice no."><TextBox value={invoiceNo} onChange={setInvoiceNo} /></DrawerField>
          <DrawerField label="Sent on"><DatePicker value={sent} onChange={setSent} max={todayIST()} /></DrawerField>
          <DrawerField label="Expected back"><DatePicker value={expected} onChange={setExpected} min={sent || undefined} /></DrawerField>
          <DrawerField label="Completed on" hint="Empty = still under service."><DatePicker value={completed} onChange={setCompleted} min={sent || undefined} max={todayIST()} /></DrawerField>
        </div>
        {costs && (
          <>
            <Heading>Parts</Heading>
            {parts.map((p, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <div className="min-w-[180px] flex-1">
                  <input value={p.name} list="equipment-parts" onChange={(e) => { const it = items.find((x) => x.name === e.target.value); part(i, { name: e.target.value, itemId: it?.id ?? null, ...(it ? { unit: it.unit, unitCost: p.unitCost || Number(it.purchasePrice) } : {}) }); }} placeholder="Part" className="input w-full" aria-label="Part" />
                </div>
                <NumBox className="w-20" value={Number(p.qty)} onChange={(qty) => part(i, { qty })} label="Quantity" decimals={3} />
                <span className="text-xs text-gray-400">×</span>
                <NumBox className="w-28" value={Number(p.unitCost ?? 0)} onChange={(unitCost) => part(i, { unitCost })} label="Cost each" decimals={2} />
                <span className="w-24 text-right text-sm tabular-nums text-gray-700">{inr(Number(p.qty) * Number(p.unitCost ?? 0))}</span>
                <button type="button" onClick={() => setParts((all) => all.filter((_, k) => k !== i))} aria-label="Remove part" className="rounded p-1 text-gray-300 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={14} /></button>
              </div>
            ))}
            <datalist id="equipment-parts">{items.map((i) => <option key={i.id} value={i.name} />)}</datalist>
            <button type="button" onClick={() => setParts((p) => [...p, { itemId: null, name: "", unit: null, qty: 1, unitCost: 0 }])} className="flex items-center gap-1 text-sm font-medium text-brand-accent hover:underline"><Plus size={14} /> Add part</button>
            <div className="flex items-end gap-3">
              <div className="flex-1"><DrawerField label="Other cost"><TextBox value={otherLabel} onChange={setOtherLabel} /></DrawerField></div>
              <NumBox className="w-32" value={other} onChange={setOther} label="Other cost amount" decimals={2} />
            </div>
          </>
        )}
        <DrawerField label="Remarks"><textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={2} className="input w-full" /></DrawerField>
        {existing && <p className="text-xs text-gray-400">Entered {existing.enteredBy ? `by ${existing.enteredBy}, ` : ""}sent {bookDate(existing.sentOn)}</p>}
        {existing ? <ModuleAttachments module="EQUIPMENT_SERVICE" sourceId={existing.id} projectId={existing.projectId} label="Service bill" /> : <PendingAttachmentList pending={files} hint="The workshop's bill or photos." />}
      </div>
    </Drawer>
  );
}

/** "₹22,000 / month", with what a shift comes to where that helps. */
export const rentLine = (amount: number | null, type: RentType | null) =>
  amount == null || Number(amount) === 0 ? "" : `${inr(Number(amount))} ${RENT_TYPES.find((r) => r.value === type)?.per ?? ""}${type === "monthly" && rentByShift(type) ? ` · ${inr(Number(amount) / 30)} a shift` : ""}`;
