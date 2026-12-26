"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Drawer } from "@/components/Drawer";
import { Select } from "@/components/Select";
import { DatePicker } from "@/components/DatePicker";
import { DrawerField, NumBox } from "@/components/resources/DrawerBits";
import { BookTag } from "@/components/vyapar/BookTag";
import { Alerts, Dash, Empty, Loading, OwnerTag, Problem, Stat, Tabs, Tag } from "@/components/equipment/EquipmentBits";
import { Choice, useEquipmentCosts, useParties } from "@/components/equipment/EquipmentForms";
import { useMachines } from "@/components/equipment/MoneyPanels";
import { MachineView } from "@/components/equipment/MachineView";
import { SIDE_BILL_LABEL, deleteSideBill, getEquipment, listSideBills, machineName, num2, rentByShift, saveSideBill, unitShort } from "@/lib/equipmentApi";
import type { Equipment, EquipmentDetail, SideBill, SideBillKind } from "@/lib/equipmentApi";
import { getInvoice, type Invoice } from "@/lib/vyaparApi";
import { useProjects } from "@/lib/useProjects";
import { useCan } from "@/lib/permissions";
import { useVyaparProjectId } from "@/lib/projectScope";
import { todayIST } from "@/lib/datetime";
import { bookDate, inr } from "@/lib/format";

/**
 * Private books → Equipment. The company's machines, to look at, and the private bills against them.
 * Machines, readings, rents and normal bills are kept in Equipment itself; nothing here changes them.
 */

const errText = (e: unknown, what: string) => (e instanceof Error ? e.message : what);
const TH = "px-3 py-2 font-medium";
const sum = <T,>(rows: T[], of: (r: T) => number | null) => rows.reduce((s, r) => s + Number(of(r) ?? 0), 0);

function useSideBills(equipmentId: number | null, projectId: number | null) {
  const [bills, setBills] = useState<SideBill[] | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try { setBills(await listSideBills(equipmentId, projectId)); setError(""); } catch (e) { setError(errText(e, "Couldn't load the bills.")); }
  }, [equipmentId, projectId]);
  useEffect(() => { void reload(); }, [reload]);
  return { bills, error, reload };
}

export function PrivateEquipment() {
  const router = useRouter();
  const costs = useEquipmentCosts();
  const projectId = useVyaparProjectId() ?? null;
  const { projects } = useProjects();
  const { items, error } = useMachines(projectId);
  const { bills, error: billError, reload } = useSideBills(null, projectId);
  const [view, setView] = useState<"MACHINES" | "BILLS">("MACHINES");
  const [show, setShow] = useState("active");
  const [search, setSearch] = useState("");

  const of = useMemo(() => {
    const m = new Map<number, { n: number; billed: number; paid: number }>();
    (bills ?? []).forEach((b) => {
      const x = m.get(b.equipmentId) ?? { n: 0, billed: 0, paid: 0 };
      m.set(b.equipmentId, { n: x.n + 1, billed: x.billed + Number(b.amount), paid: x.paid + Number(b.paid) });
    });
    return m;
  }, [bills]);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (items ?? [])
      .filter((e) => (show === "all" || (show === "billed" ? of.has(e.id) : e.active)) && (!q || [e.name, e.code, e.vendorName, e.category].some((x) => (x ?? "").toLowerCase().includes(q))))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [items, show, search, of]);
  const site = (p: number) => projects.find((x) => Number(x.id) === p)?.name ?? `#${p}`;
  const billed = sum(bills ?? [], (b) => b.amount), paid = sum(bills ?? [], (b) => b.paid);

  if (!costs) return <Empty title="Your role doesn't show costs">Ask an administrator for it to see bills here.</Empty>;
  if (error || billError) return <Problem text={error || billError} />;
  if (!items || !bills) return <Loading what="equipment" />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 className="text-lg font-semibold text-gray-800">Equipment</h1>
          <p className="text-sm text-gray-500">Open a machine to add its private bills. Normal bills are shown for reference.</p>
        </div>
        <Tabs value={view} onChange={setView} options={[{ value: "MACHINES", label: "Machines" }, { value: "BILLS", label: "Private bills", count: bills.length }]} />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Machines" value={String(items.filter((e) => e.active).length)} hint={`${items.filter((e) => e.active && e.ownership === "RENTED").length} rented`} onClick={() => { setView("MACHINES"); setShow("active"); }} />
        <Stat label="Billed privately" value={inr(billed)} hint={`${bills.length} bill${bills.length === 1 ? "" : "s"}`} onClick={() => setView("BILLS")} />
        <Stat label="Still to pay" value={inr(billed - paid)} hint={`${inr(paid)} paid`} />
        <Stat label="Rent not billed" value={inr(sum(items, (e) => e.unbilledRent))} hint="in no normal bill yet" />
      </div>

      {view === "BILLS" ? <BillList bills={bills} machines={items} projectId={projectId} onChanged={() => void reload()} /> : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 focus-within:border-brand-accent">
              <Search size={15} className="text-gray-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, number, vendor" className="w-full bg-transparent text-sm outline-none" />
            </div>
            <div className="w-48"><Select value={show} onChange={setShow} options={[{ value: "active", label: "Active" }, { value: "billed", label: "With private bills" }, { value: "all", label: "All" }]} /></div>
          </div>
          {rows.length === 0 ? <Empty title={items.length === 0 ? "No equipment yet" : "No machine matches"}>{items.length === 0 && "Machines are added in Equipment, outside the private books."}</Empty> : (
            <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
              <table className="w-full min-w-[900px] border-collapse text-sm">
                <thead><tr className="border-b border-gray-100 bg-gray-50 text-left text-xs text-gray-500"><th className={TH}>Equipment</th><th className={TH}>Vendor</th><th className={TH}>On site</th><th className={`${TH} text-right`}>Ran</th><th className={TH}>Last used</th><th className={`${TH} text-right`}>Rent not billed</th><th className={`${TH} text-right`}>Billed privately</th><th className={`${TH} text-right`}>To pay</th></tr></thead>
                <tbody>
                  {rows.map((e) => {
                    const b = of.get(e.id);
                    return (
                      <tr key={e.id} onClick={() => router.push(`/vyapar/equipment/${e.id}`)} className="cursor-pointer border-b border-gray-50 last:border-b-0 hover:bg-cyan-50/40">
                        <td className="px-3 py-2.5"><div className="font-medium text-gray-800">{machineName(e)}</div><div className="mt-0.5 flex flex-wrap gap-1"><OwnerTag e={e} /><Alerts e={e} /></div></td>
                        <td className="px-3 py-2.5 text-gray-700">{e.vendorName ?? <Dash />}</td>
                        <td className="px-3 py-2.5 text-xs text-gray-600">{e.activeProjectIds.map(site).join(", ") || <Dash />}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-gray-700">{num2(e.usedQty)} {unitShort(e.unit)}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{e.lastUsedOn ? bookDate(e.lastUsedOn) : <Dash />}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-gray-700">{Number(e.unbilledRent) > 0 ? inr(Number(e.unbilledRent)) : <Dash />}</td>
                        <td className="px-3 py-2.5 text-right font-medium tabular-nums text-gray-800">{b ? inr(b.billed) : <Dash />}{b && <div className="text-[11px] font-normal text-gray-400">{b.n} bill{b.n === 1 ? "" : "s"}</div>}</td>
                        <td className={`px-3 py-2.5 text-right tabular-nums ${b && b.billed - b.paid > 0 ? "text-rose-600" : "text-gray-400"}`}>{b ? inr(b.billed - b.paid) : <Dash />}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** One machine, as its own page shows it, with Bills in front. */
export function PrivateMachine({ id }: { id: number }) {
  return (
    <div>
      <Link href="/vyapar/equipment" className="mb-3 inline-flex items-center gap-1 text-sm text-gray-500 hover:text-brand-accent"><ChevronLeft size={15} /> All equipment</Link>
      <MachineView id={id} bills={(data) => <MachineBills data={data} />} />
    </div>
  );
}

function MachineBills({ data }: { data: EquipmentDetail }) {
  const { bills, error, reload } = useSideBills(data.equipment.id, null);
  const [normal, setNormal] = useState<Invoice[]>([]);
  // The normal purchase bills its rent, fuel and services are on.
  const ids = useMemo(
    () => [...new Set([...data.shifts, ...data.usage, ...data.fuel, ...data.services].map((x) => x.billInvoiceId).filter((x): x is number => x != null))].sort((a, b) => a - b).join(","),
    [data],
  );
  useEffect(() => {
    let live = true;
    void Promise.all((ids ? ids.split(",") : []).map((i) => getInvoice(Number(i)).catch(() => null))).then((r) => { if (live) setNormal(r.filter((x): x is Invoice => x != null)); });
    return () => { live = false; };
  }, [ids]);
  if (error) return <Problem text={error} />;
  if (!bills) return <Loading what="bills" />;
  return <BillList bills={bills} normal={normal} machines={[data.equipment]} machine={data.equipment} projectId={null} onChanged={() => void reload()} />;
}

type Row = { key: string; privateBook: boolean; date: string; bill?: SideBill; no: string | null; machine: string; projectId: number | null; party: string | null; what: string; detail: string; amount: number; paid: number; href: string | null };

function BillList({ bills, normal = [], machines, machine, projectId, onChanged }: {
  bills: SideBill[]; normal?: Invoice[]; machines: Equipment[]; machine?: Equipment; projectId: number | null; onChanged: () => void;
}) {
  const can = useCan();
  const { projects } = useProjects();
  const [form, setForm] = useState<null | { existing?: SideBill }>(null);
  const [error, setError] = useState("");
  const pName = (p: number | null) => (p == null ? "No project" : projects.find((x) => Number(x.id) === p)?.name ?? `Project #${p}`);
  const rows: Row[] = [
    ...bills.map((b): Row => ({
      key: `p${b.id}`, privateBook: true, date: b.billDate, bill: b, no: b.billNo ?? b.invoiceNo, machine: b.equipmentName ?? "", projectId: b.projectId, party: b.partyName, what: SIDE_BILL_LABEL[b.kind],
      detail: [b.from ? `${bookDate(b.from)}${b.to && b.to !== b.from ? ` to ${bookDate(b.to)}` : ""}` : "", `${num2(b.qty)} ${b.unit} × ${inr(Number(b.rate))}`, b.note].filter(Boolean).join(" · "),
      amount: Number(b.amount), paid: Number(b.paid), href: b.invoiceId ? `/vyapar/purchase?open=${b.invoiceId}` : null,
    })),
    ...normal.map((i): Row => ({
      key: `n${i.id}`, privateBook: false, date: i.invoiceDate ?? "", no: i.invoiceNo, machine: machine?.name ?? "", projectId: i.projectId, party: i.partyName, what: "Purchase bill",
      detail: i.lines.map((l) => l.itemName).filter(Boolean).join(", "), amount: i.total, paid: i.paidAmount, href: `/vyapar/purchase?open=${i.id}`,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  async function remove(b: SideBill) {
    if (!confirm(`Delete this private bill of ${inr(Number(b.amount))}? Its purchase bill in Vyapar goes too.`)) return;
    setError("");
    try { await deleteSideBill(b.id); onChanged(); } catch (e) { setError(errText(e, "The bill could not be deleted.")); }
  }
  const iconBtn = "rounded p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-sm text-gray-500">
          Private <b className="text-gray-800">{inr(sum(bills, (b) => b.amount))}</b>{normal.length > 0 && <> · Normal <b className="text-gray-800">{inr(sum(normal, (i) => i.total))}</b></>}
        </p>
        {can("VYAPAR_PURCHASE_BILL:CREATE") && machines.length > 0 && <button onClick={() => setForm({})} className="flex items-center gap-1.5 rounded-lg bg-brand-accent px-3.5 py-2 text-sm font-semibold text-white hover:opacity-90"><Plus size={15} /> Private bill</button>}
      </div>
      {error && <Problem text={error} />}
      {rows.length === 0 ? <Empty title="No bill yet">A bill added here stays in the private books and is added to the vendor&apos;s balance there.</Empty> : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full min-w-[860px] border-collapse text-sm">
            <thead><tr className="border-b border-gray-100 bg-gray-50 text-left text-xs text-gray-500"><th className={TH}>Date</th><th className={TH}>Bill</th>{!machine && <th className={TH}>Equipment</th>}<th className={TH}>For</th><th className={TH}>Vendor</th><th className={TH}>Project</th><th className={`${TH} text-right`}>Amount</th><th className={`${TH} text-right`}>To pay</th><th className="w-20" /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-b border-gray-50 align-top last:border-b-0">
                  <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{r.date ? bookDate(r.date) : <Dash />}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{r.href ? <Link href={r.href} title="Open the purchase bill in Vyapar" className="font-medium text-brand-accent hover:underline">{r.no || "Open"}</Link> : r.no} <BookTag of={r} /></td>
                  {!machine && <td className="px-3 py-2.5"><Link href={`/vyapar/equipment/${r.bill!.equipmentId}`} className="font-medium text-gray-800 hover:text-brand-accent">{r.machine}</Link></td>}
                  <td className="px-3 py-2.5"><Tag tone="bg-indigo-50 text-indigo-700">{r.what}</Tag><div className="mt-0.5 max-w-[280px] text-xs text-gray-500">{r.detail}</div></td>
                  <td className="px-3 py-2.5 text-gray-700">{r.party ?? <Dash />}</td>
                  <td className="px-3 py-2.5 text-xs text-gray-600">{pName(r.projectId)}</td>
                  <td className="px-3 py-2.5 text-right font-medium tabular-nums text-gray-800">{inr(r.amount)}</td>
                  <td className={`px-3 py-2.5 text-right tabular-nums ${r.amount - r.paid > 0 ? "text-rose-600" : "text-gray-400"}`}>{inr(r.amount - r.paid)}</td>
                  <td className="px-2 py-2 text-right whitespace-nowrap">
                    {r.bill && can("VYAPAR_PURCHASE_BILL:EDIT") && <button aria-label="Edit bill" className={iconBtn} onClick={() => setForm({ existing: r.bill })}><Pencil size={14} /></button>}
                    {r.bill && can("VYAPAR_PURCHASE_BILL:DELETE") && <button aria-label="Delete bill" className={iconBtn} onClick={() => void remove(r.bill!)}><Trash2 size={14} /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {form && <BillForm existing={form.existing} machines={machines} machine={machine} projectId={projectId} others={bills} onClose={() => setForm(null)} onDone={onChanged} />}
    </div>
  );
}

/** What the machine's own log says for these days: how much, worth what, and what no normal bill covers yet. */
function fromLog(d: EquipmentDetail, kind: SideBillKind, projectId: number | null, from: string, to: string) {
  const inDays = (on: string) => (!from || on >= from) && (!to || on <= to);
  const here = <T extends { projectId: number | null }>(rows: T[], on: (r: T) => string) => rows.filter((r) => (projectId == null || r.projectId === projectId) && inDays(on(r)));
  type Part = { qty: number; value: number; billed: boolean };
  let unit = "Nos", parts: Part[] = [];
  if (kind === "RENT") {
    const site = d.deployments.find((x) => x.projectId === projectId && x.rentType) ?? d.deployments.find((x) => x.rentType);
    const type = site?.rentType ?? "daily";
    unit = rentByShift(type) ? "Shift" : type === "hourly" ? "Hour" : type === "trip" ? "Trip" : "Km";
    parts = rentByShift(type)
      ? here(d.shifts, (s) => s.onDate).map((s) => ({ qty: Number(s.shifts), value: Number(s.rentAmount ?? 0), billed: s.billInvoiceId != null }))
      : here(d.usage, (u) => u.usedOn).map((u) => ({ qty: type === "hourly" ? Number(u.usedHours) : type === "trip" ? u.trips : Number(u.distance), value: Number(u.rentAmount ?? 0), billed: u.billInvoiceId != null || u.billedElsewhere }));
  } else if (kind === "FUEL") {
    unit = "Ltr";
    parts = here(d.fuel, (f) => f.onDate).filter((f) => f.kind === "ADD" && f.source === "PUMP").map((f) => ({ qty: Number(f.qty), value: Number(f.amount ?? 0), billed: f.billInvoiceId != null }));
  } else if (kind === "SERVICE") {
    parts = here(d.services, (s) => s.sentOn).map((s) => ({ qty: 1, value: Number(s.total ?? 0), billed: s.billInvoiceId != null }));
  }
  const qty = sum(parts, (p) => p.qty), value = sum(parts, (p) => p.value);
  const rest = parts.filter((p) => !p.billed);
  return { unit, qty, value, left: { qty: sum(rest, (p) => p.qty), value: sum(rest, (p) => p.value) } };
}

function BillForm({ existing: b, machines, machine, projectId, others, onClose, onDone }: {
  existing?: SideBill; machines: Equipment[]; machine?: Equipment; projectId: number | null; others: SideBill[]; onClose: () => void; onDone: () => void;
}) {
  const parties = useParties();
  const { projects } = useProjects();
  const today = todayIST();
  const [eq, setEq] = useState<number | null>(b?.equipmentId ?? machine?.id ?? null);
  const [detail, setDetail] = useState<EquipmentDetail | null>(null);
  const [project, setProject] = useState<number | null>(b ? b.projectId : projectId ?? machine?.activeProjectIds[0] ?? null);
  const [party, setParty] = useState<number | null>(b?.partyId ?? machine?.vendorPartyId ?? null);
  const [kind, setKind] = useState<SideBillKind>(b?.kind ?? "RENT");
  const [no, setNo] = useState(b?.billNo ?? "");
  const [date, setDate] = useState(b?.billDate ?? today);
  const [from, setFrom] = useState(b ? b.from ?? "" : `${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(b ? b.to ?? "" : today);
  const [qty, setQty] = useState(Number(b?.qty ?? 0));
  const [unit, setUnit] = useState(b?.unit ?? "Shift");
  const [rate, setRate] = useState(Number(b?.rate ?? 0));
  const [discount, setDiscount] = useState(Number(b?.discount ?? 0));
  const [tax, setTax] = useState(String(Number(b?.taxPercent ?? 0)));
  const [deduction, setDeduction] = useState(Number(b?.deduction ?? 0));
  const [note, setNote] = useState(b?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (eq == null) return;
    let live = true;
    getEquipment(eq).then((d) => {
      if (!live) return;
      setDetail(d);
      // No vendor on the machine itself: the one it is rented from on its current site.
      setParty((p) => p ?? (d.deployments.find((x) => x.active && x.vendorPartyId) ?? d.deployments.find((x) => x.vendorPartyId))?.vendorPartyId ?? null);
    }).catch(() => { if (live) setDetail(null); });
    return () => { live = false; };
  }, [eq]);

  function pickMachine(id: number) {
    const m = machines.find((x) => x.id === id);
    setDetail(null);
    setEq(id);
    setParty(m?.vendorPartyId ?? null);
    if (projectId == null) setProject(m?.activeProjectIds[0] ?? null);
  }

  const log = detail && kind !== "OTHER" ? fromLog(detail, kind, project, from, to) : null;
  // Same machine, same purpose, days that overlap: likely the same work billed twice.
  const again = others.filter((o) => o.id !== b?.id && o.equipmentId === eq && o.kind === kind && o.projectId === project && o.from && (o.to ?? o.from) >= (from || "0") && o.from <= (to || "9"));
  const gross = qty * rate, net = gross - discount, gst = Math.round(net * Number(tax)) / 100, total = net + gst - deduction;

  async function save() {
    if (busy) return;
    const problem = eq == null ? "Pick the machine." : party == null ? "Pick the vendor." : !(gross > 0) ? "Enter the quantity and the rate." : from && to && to < from ? "The last day is before the first." : total < 0 ? "The deduction is more than the bill." : "";
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError("");
    try {
      await saveSideBill(b?.id ?? null, {
        equipmentId: eq!, projectId: project, partyId: party!, kind, billNo: no.trim() || null, billDate: date || today, from: from || null, to: to || null,
        qty, unit: unit.trim() || "Nos", rate, discount, taxPercent: Number(tax), deduction, note: note.trim() || null,
      });
      onDone();
      onClose();
    } catch (e) {
      setError(errText(e, "The bill could not be saved."));
      setBusy(false);
    }
  }
  const line = (label: string, v: number, strong = false) => <div className={`flex justify-between ${strong ? "border-t border-gray-200 pt-2 font-semibold text-gray-900" : "text-gray-600"}`}><span>{label}</span><span className="tabular-nums">{inr(v)}</span></div>;

  return (
    <Drawer title={b ? "Edit private bill" : "Private bill"} onClose={onClose} onSave={() => void save()} saveLabel={busy ? "Saving…" : "Save bill"}>
      <div className="space-y-4">
        {error && <Problem text={error} />}
        {machine || b ? <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm font-medium text-gray-700">{machine ? machineName(machine) : b!.equipmentName}</p> : (
          <DrawerField label="Machine *"><Select searchable value={eq ? String(eq) : ""} onChange={(v) => pickMachine(Number(v))} placeholder="Select machine" options={machines.map((m) => ({ value: String(m.id), label: machineName(m) }))} /></DrawerField>
        )}
        <DrawerField label="Bill for"><Choice value={kind} onChange={setKind} options={(Object.keys(SIDE_BILL_LABEL) as SideBillKind[]).map((k) => ({ value: k, label: SIDE_BILL_LABEL[k] }))} /></DrawerField>
        <DrawerField label="Vendor *"><Select searchable value={party ? String(party) : ""} onChange={(v) => setParty(v ? Number(v) : null)} placeholder="Select vendor" options={parties.map((p) => ({ value: String(p.id), label: p.name }))} /></DrawerField>
        <DrawerField label="Project"><Select searchable value={project ? String(project) : ""} onChange={(v) => setProject(v ? Number(v) : null)} options={[{ value: "", label: "No project" }, ...projects.map((p) => ({ value: String(p.id), label: p.name }))]} /></DrawerField>
        <div className="grid grid-cols-2 gap-3">
          <DrawerField label="Vendor's bill no."><input value={no} onChange={(e) => setNo(e.target.value)} className="input w-full" aria-label="Bill number" /></DrawerField>
          <DrawerField label="Bill date"><DatePicker value={date} onChange={setDate} /></DrawerField>
          <DrawerField label="From"><DatePicker value={from} onChange={setFrom} /></DrawerField>
          <DrawerField label="To"><DatePicker value={to} onChange={setTo} min={from || undefined} /></DrawerField>
        </div>
        {log && log.qty > 0 && (
          <div className="flex items-center gap-3 rounded-lg bg-cyan-50 px-3 py-2 text-sm text-gray-700">
            <span className="flex-1">
              The log for these days: <b>{num2(log.qty)} {log.unit}</b>{log.value > 0 && <>, worth <b>{inr(log.value)}</b></>}.
              {log.left.qty < log.qty && (log.left.qty > 0 ? <> <b>{num2(log.left.qty)} {log.unit}</b> {log.left.value > 0 && <>({inr(log.left.value)}) </>}is on no normal bill.</> : <> All of it is on normal bills.</>)}
            </span>
            {log.left.qty > 0 && <button type="button" onClick={() => { setQty(log.left.qty); setUnit(log.unit); if (log.left.value > 0) setRate(Math.round((log.left.value / log.left.qty) * 10000) / 10000); }} className="shrink-0 rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-brand-accent ring-1 ring-gray-200 hover:ring-brand-accent">{log.left.qty < log.qty ? "Use the rest" : "Use this"}</button>}
          </div>
        )}
        {again.length > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">Another private bill covers some of these days: {again.map((o) => `${o.billNo ?? o.invoiceNo ?? "bill"} for ${inr(Number(o.amount))}`).join(", ")}.</p>}
        <div className="grid grid-cols-3 gap-3">
          <DrawerField label="Quantity *"><NumBox value={qty} onChange={setQty} label="Quantity" decimals={3} className="w-full" /></DrawerField>
          <DrawerField label="Unit"><input value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={20} className="input w-full" aria-label="Unit" /></DrawerField>
          <DrawerField label="Rate *"><NumBox value={rate} onChange={setRate} label="Rate" className="w-full" /></DrawerField>
          <DrawerField label="Discount"><NumBox value={discount} onChange={setDiscount} label="Discount" decimals={2} className="w-full" /></DrawerField>
          <DrawerField label="GST"><Select value={tax} onChange={setTax} options={[...new Set(["0", "5", "12", "18", "28", tax])].map((v) => ({ value: v, label: v === "0" ? "No GST" : `${v}%` }))} /></DrawerField>
          <DrawerField label="Deduct (fuel, advance)"><NumBox value={deduction} onChange={setDeduction} label="Deduction" decimals={2} className="w-full" /></DrawerField>
        </div>
        <DrawerField label="Notes"><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} className="input w-full" /></DrawerField>
        <div className="space-y-1.5 rounded-xl border border-gray-200 p-3 text-sm">
          {line(`${num2(qty)} ${unit} × ${inr(rate)}`, gross)}
          {discount > 0 && line("Discount", -discount)}
          {gst > 0 && line(`GST ${tax}%`, gst)}
          {deduction > 0 && line("Deducted", -deduction)}
          {line("Total", total, true)}
        </div>
      </div>
    </Drawer>
  );
}
