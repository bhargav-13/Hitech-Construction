"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Pencil, Plus, Search, Trash2, Truck } from "lucide-react";
import { Drawer } from "@/components/Drawer";
import { Modal } from "@/components/Modal";
import { DatePicker } from "@/components/DatePicker";
import { InvoiceBuilder } from "@/components/vyapar/InvoiceBuilder";
import { getVendors } from "@/lib/purchaseApi";
import { vyaparUnit, type PoDraft } from "@/lib/poHandoff";
import { todayIST } from "@/lib/datetime";
import { gstCodeForPercent } from "@/lib/gstRates";
import { getItems, getParties, type Item, type Party } from "@/lib/vyaparApi";
import { Select } from "@/components/Select";
import { useCan, useOwnsMaterialEntry } from "@/lib/permissions";
import * as wh from "@/lib/warehouseApi";
import type { ApiUnbilledReceipt } from "@/lib/warehouseApi";

const fmt = (n: number | null | undefined) => (n ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 3 });
const dateLabel = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${y}`;
};

/** How many deliveries on this project still have no bill — the badge on the Unbilled button. */
export async function countUnbilled(projectId: number | null): Promise<number> {
  if (projectId == null) return (await wh.getUnbilledAll().catch(() => [] as ApiUnbilledReceipt[])).length;
  return (await wh.getUnbilled(projectId).catch(() => [] as ApiUnbilledReceipt[])).length;
}

/**
 * Unbilled Materials, as Onsite has it under Project → Transaction: material a vendor delivered to
 * this site (a GRN) that no purchase bill covers yet. Pick a vendor, tick the deliveries, Next —
 * the Purchase Bill opens filled with them (quantity, rate, project, vendor). Saving it marks those
 * deliveries billed, so they leave this list; delete or cancel the bill and they come back.
 */
export function UnbilledMaterialDrawer({
  projectId,
  onClose,
  onBilled,
}: {
  /** Fixed to one project (Project → Transaction / Material); omitted = every site (Procurement). */
  projectId?: number | null;
  onClose: () => void;
  onBilled?: () => void;
}) {
  const can = useCan();
  const ownsEntry = useOwnsMaterialEntry();
  // A delivery is a site GRN; the bill is a Vyapar purchase bill — two separate rights.
  const canReceive = can(["WAREHOUSE_STOCK:CREATE", "PROJECT_MAT_RECEIVE:CREATE"]);
  const canBill = can(["VYAPAR_PURCHASE_BILL:CREATE", "PROCUREMENT_PURCHASES:CREATE", "PROJECT_UNBILLED:CREATE"]);
  const [projectPick, setProjectPick] = useState("");
  const [rows, setRows] = useState<ApiUnbilledReceipt[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [vendor, setVendor] = useState<number | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [bill, setBill] = useState<{ draft: PoDraft; parties: Party[]; items: Item[]; ids: number[]; projectId: number } | null>(null);
  const [opening, setOpening] = useState(false);
  // Add / edit a delivery: "new" (optionally for a vendor) or the row being corrected.
  const [form, setForm] = useState<{ row: ApiUnbilledReceipt | null; vendorId: number | null } | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      setRows(projectId != null ? await wh.getUnbilled(projectId) : await wh.getUnbilledAll());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load unbilled material.");
      setRows([]);
    }
  }, [projectId]);
  useEffect(() => {
    void load();
  }, [load]);

  /** Every-site view: narrow to one project. */
  const projectOptions = useMemo(() => {
    const m = new Map<number, string>();
    for (const r of rows ?? []) m.set(r.projectId, r.projectName ?? `Project #${r.projectId}`);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows]);
  const scoped = useMemo(
    () => (rows ?? []).filter((r) => projectId != null || !projectPick || String(r.projectId) === projectPick),
    [rows, projectId, projectPick],
  );

  const vendors = useMemo(() => {
    const m = new Map<number, { id: number; name: string; count: number }>();
    for (const r of scoped) {
      const v = m.get(r.partyId) ?? { id: r.partyId, name: r.partyName ?? `Vendor #${r.partyId}`, count: 0 };
      v.count += 1;
      m.set(r.partyId, v);
    }
    const q = search.trim().toLowerCase();
    return [...m.values()].filter((v) => !q || v.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  }, [scoped, search]);

  const vendorRows = useMemo(() => scoped.filter((r) => r.partyId === vendor), [scoped, vendor]);
  const vendorName = vendorRows[0]?.partyName ?? "";
  const allPicked = vendorRows.length > 0 && vendorRows.every((r) => picked.has(r.id));

  /** The project a new delivery goes to: the drawer's own, or the one picked in the every-site view. */
  const addProject = projectId ?? (projectPick ? Number(projectPick) : null);

  async function remove(r: ApiUnbilledReceipt) {
    if (!window.confirm(`Delete ${r.number} (${fmt(r.quantity)} ${r.unit ?? ""} ${r.itemName ?? ""})? It also comes off the site's stock. It goes to the Recycle Bin.`)) return;
    setDeleting(r.id);
    setError("");
    try {
      await wh.deleteUnbilled(r.id);
      setPicked((s) => { const n = new Set(s); n.delete(r.id); return n; });
      setNotice(`${r.number} deleted.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete that delivery.");
    } finally {
      setDeleting(null);
    }
  }

  async function next() {
    const chosen = vendorRows.filter((r) => picked.has(r.id));
    if (!chosen.length) return;
    if (new Set(chosen.map((r) => r.projectId)).size > 1) {
      setError("A bill is for one site — tick deliveries from one project at a time.");
      return;
    }
    const billProject = chosen[0].projectId;
    setOpening(true);
    setError("");
    try {
      const [vendors, items] = await Promise.all([getVendors().catch(() => getParties()), getItems()]);
      // A delivery can come from a party saved as a Customer (imports often type everyone so); the
      // supplier list leaves it out, and the bill then can't read its GSTIN for GST vs IGST (KAN-156).
      let parties = vendors;
      if (!vendors.some((p) => p.id === chosen[0].partyId)) {
        const all = await getParties().catch(() => [] as Party[]);
        const own = all.find((p) => p.id === chosen[0].partyId);
        if (own) parties = [...vendors, own];
      }
      const byId = new Map(items.map((i) => [i.id, i]));
      const numbers = [...new Set(chosen.map((r) => r.number))];
      const pos = [...new Set(chosen.map((r) => r.poNo).filter(Boolean))] as string[];
      const draft: PoDraft = {
        rfqId: 0,
        rfqNo: numbers.join(", ").slice(0, 120),
        partyId: chosen[0].partyId,
        partyName: chosen[0].partyName,
        projectId: billProject,
        orderDate: todayIST(),
        deliveryDate: null,
        terms: null,
        notes: `Material received: ${numbers.join(", ")}${pos.length ? ` (PO ${pos.join(", ")})` : ""}`,
        discountAmount: 0,
        lines: chosen.map((r) => {
          const item = byId.get(r.itemId);
          const tax = r.taxPercent || item?.taxPercent || 0;
          return {
            itemId: r.itemId,
            itemName: item?.name ?? r.itemName ?? `Item #${r.itemId}`,
            description: `${r.number}${r.poNo ? ` · ${r.poNo}` : ""} · ${dateLabel(r.movedOn)}`,
            unit: vyaparUnit(item?.unit ?? r.unit),
            quantity: r.quantity,
            rate: r.rate || item?.purchasePrice || 0,
            // GST@18% — the picker's own code; a bare "GST@18" matched nothing and the bill lost its tax.
            taxCode: gstCodeForPercent(tax),
          };
        }),
      };
      setBill({ draft, parties, items, ids: chosen.map((r) => r.id), projectId: billProject });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't open the purchase bill.");
    } finally {
      setOpening(false);
    }
  }

  if (bill) {
    return (
      <InvoiceBuilder
        docType="PURCHASE"
        parties={bill.parties}
        items={bill.items}
        projectId={bill.projectId}
        prefill={bill.draft}
        hideSaveAndNew
        createNew={(body) => wh.billUnbilled({ ...body, docType: "PURCHASE" }, bill.ids)}
        onClose={() => setBill(null)}
        onSaved={() => {
          setBill(null);
          setPicked(new Set());
          setVendor(null);
          setNotice("Purchase bill saved — those deliveries are now billed.");
          void load();
          onBilled?.();
        }}
      />
    );
  }

  return (
    <Drawer
      title={vendor == null ? "Unbilled Materials" : `Select material received · ${vendorName}`}
      onClose={onClose}
      width="max-w-2xl"
      guardOnClose={false}
      onSave={vendor == null || !canBill ? undefined : () => void next()}
      saveLabel={opening ? "Opening…" : `Next${picked.size ? ` (${picked.size})` : ""}`}
    >
      <div className="space-y-3">
        {notice && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</p>}
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

        {rows == null ? (
          <p className="py-10 text-center text-sm text-gray-400">Loading…</p>
        ) : vendor == null ? (
          <>
            {projectId == null && projectOptions.length > 1 && (
              <Select
                value={projectPick}
                onChange={setProjectPick}
                placeholder="All projects"
                options={[{ value: "", label: "All projects" }, ...projectOptions.map(([id, name]) => ({ value: String(id), label: name }))]}
              />
            )}
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-gray-500">Material delivered to site that no purchase bill covers yet.</p>
              {canReceive && (
                <button
                  onClick={() => setForm({ row: null, vendorId: null })}
                  disabled={addProject == null}
                  title={addProject == null ? "Pick a project first" : "Record material received from a vendor"}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-brand-accent px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40"
                >
                  <Plus size={14} /> Add delivery
                </button>
              )}
            </div>
            <div className="relative">
              <Search size={14} className="absolute top-2.5 left-3 text-gray-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search vendor…"
                className="w-full rounded-lg border border-gray-200 py-2 pr-3 pl-9 text-sm focus:border-brand-accent focus:outline-none"
              />
            </div>
            {vendors.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-200 py-10 text-center text-sm text-gray-500">
                <Truck size={22} className="mx-auto mb-2 text-gray-300" />
                {rows.length ? "No vendor matches." : "Everything received on this site has been billed."}
              </div>
            ) : (
              <div className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
                {vendors.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => {
                      setVendor(v.id);
                      setPicked(new Set());
                    }}
                    className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-gray-50"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-accent text-xs font-semibold text-white">
                      {v.name
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((w) => w[0])
                        .join("")
                        .toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-800">{v.name}</span>
                    <span className="text-sm text-gray-500">
                      <b className="text-gray-700">{v.count}</b> item{v.count === 1 ? "" : "s"}
                    </span>
                    <ChevronRight size={16} className="text-gray-400" />
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <button
                onClick={() => {
                  setVendor(null);
                  setPicked(new Set());
                }}
                className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-brand-accent"
              >
                <ChevronLeft size={15} /> All vendors
              </button>
              <span className="flex items-center gap-3 text-xs text-gray-500">
                {vendorRows.length} unbilled
                {canReceive && addProject != null && (
                  <button
                    onClick={() => setForm({ row: null, vendorId: vendor })}
                    className="inline-flex items-center gap-1 rounded-lg border border-brand-accent px-2.5 py-1 font-semibold text-brand-accent hover:bg-cyan-50"
                  >
                    <Plus size={13} /> Add delivery
                  </button>
                )}
              </span>
            </div>
            {/* Ticking only leads to the bill, so there is nothing to tick without the right to make one. */}
            {canBill && (
            <label className="flex cursor-pointer items-center gap-3 rounded-lg bg-gray-50 px-3 py-2 text-sm font-medium text-gray-700">
              <input
                type="checkbox"
                checked={allPicked}
                onChange={() => setPicked(allPicked ? new Set() : new Set(vendorRows.map((r) => r.id)))}
                className="h-4 w-4 accent-cyan-600"
              />
              Select all ({picked.size})
            </label>
            )}
            <div className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
              {vendorRows.map((r) => (
                <label key={r.id} className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-gray-50">
                  {canBill && (
                    <input
                      type="checkbox"
                      checked={picked.has(r.id)}
                      onChange={() =>
                        setPicked((s) => {
                          const n = new Set(s);
                          if (n.has(r.id)) n.delete(r.id);
                          else n.add(r.id);
                          return n;
                        })
                      }
                      className="h-4 w-4 accent-cyan-600"
                    />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-gray-800">{r.itemName}</span>
                    <span className="block truncate text-[11px] text-gray-500">
                      {projectId == null && r.projectName && <>{r.projectName} · </>}
                      {dateLabel(r.movedOn)} | {r.number}
                      {r.poNo && <> · {r.poNo}</>}
                      {r.sourceDocNo && <> · Challan {r.sourceDocNo}</>}
                      {r.rate > 0 && <> · ₹{fmt(r.rate)}/{r.unit ?? "unit"}</>}
                    </span>
                    {r.note && <span className="block truncate text-[11px] text-gray-400">{r.note}</span>}
                  </span>
                  <span className="text-right text-sm font-semibold whitespace-nowrap text-gray-800">
                    {fmt(r.quantity)} <span className="text-xs font-normal text-gray-500">{r.unit ?? ""}</span>
                  </span>
                  {canReceive && (
                    <>
                      <button
                        type="button"
                        title="Edit delivery"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setForm({ row: r, vendorId: r.partyId }); }}
                        className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-brand-accent"
                      >
                        <Pencil size={14} />
                      </button>
                      {ownsEntry(r.byUserId) && (
                        <button
                          type="button"
                          title="Delete delivery"
                          disabled={deleting === r.id}
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); void remove(r); }}
                          className="rounded-md p-1.5 text-gray-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </>
                  )}
                </label>
              ))}
            </div>
          </>
        )}
      </div>
      {form && (
        <DeliveryForm
          row={form.row}
          vendorId={form.vendorId}
          projectId={form.row?.projectId ?? addProject}
          onClose={() => setForm(null)}
          onSaved={async (msg) => {
            setForm(null);
            setNotice(msg);
            await load();
          }}
        />
      )}
    </Drawer>
  );
}

/**
 * Add or correct one unbilled delivery: the vendor, the material, how much, at what rate, the
 * vendor's challan number and a note. A new one is a site GRN (Material Received) like any other,
 * so it also adds to the site's stock; editing or deleting it keeps that stock in step.
 */
function DeliveryForm({
  row,
  vendorId,
  projectId,
  onClose,
  onSaved,
}: {
  row: ApiUnbilledReceipt | null;
  vendorId: number | null;
  projectId: number | null;
  onClose: () => void;
  onSaved: (message: string) => void | Promise<void>;
}) {
  const [parties, setParties] = useState<Party[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [date, setDate] = useState(row?.movedOn ?? todayIST());
  const [party, setParty] = useState(String(row?.partyId ?? vendorId ?? ""));
  const [item, setItem] = useState(row ? String(row.itemId) : "");
  const [qty, setQty] = useState(row ? String(row.quantity) : "");
  const [rate, setRate] = useState(row ? String(row.rate) : "");
  const [challan, setChallan] = useState(row?.sourceDocNo ?? "");
  const [vehicle, setVehicle] = useState("");
  const [note, setNote] = useState(row?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const onPo = row?.poId != null;

  useEffect(() => {
    Promise.all([getVendors().catch(() => [] as Party[]), getParties().catch(() => [] as Party[]), getItems().catch(() => [] as Item[])])
      .then(([v, all, it]) => {
        // Suppliers first; a delivery may already be on a party saved under another type.
        const extra = all.filter((p) => !v.some((x) => x.id === p.id) && String(p.id) === party);
        setParties([...v, ...extra]);
        setItems(it);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chosenItem = items.find((i) => String(i.id) === item);

  async function save() {
    const q = Number(qty);
    if (!party) return setError("Pick the vendor.");
    if (!item) return setError("Pick the material.");
    if (!(q > 0)) return setError("Quantity must be more than zero.");
    const rt = rate === "" ? undefined : Math.max(0, Number(rate) || 0);
    setBusy(true);
    setError("");
    try {
      if (row) {
        await wh.updateUnbilled(row.id, {
          movedOn: date,
          partyId: Number(party),
          itemId: Number(item),
          quantity: q,
          rate: rt,
          sourceDocNo: challan,
          note,
        });
        await onSaved(`${row.number} updated.`);
      } else {
        if (projectId == null) throw new Error("Pick a project first.");
        const store = await wh.getSiteStore(projectId, true);
        if (!store) throw new Error("This project has no site store.");
        const made = await wh.recordSiteEntry({
          warehouseId: store.id,
          type: "RECEIVED",
          movedOn: date,
          partyId: Number(party),
          sourceDocNo: challan.trim() || null,
          vehicleNo: vehicle.trim() || null,
          note: note.trim() || null,
          lines: [{ itemId: Number(item), quantity: q, rate: rt ?? chosenItem?.purchasePrice ?? 0 }],
        });
        await onSaved(`${made[0]?.number ?? "Delivery"} added.`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the delivery.");
    } finally {
      setBusy(false);
    }
  }

  const input = "mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-800 outline-none focus:border-brand-accent";
  return (
    <Modal onClose={onClose}>
      <div className="space-y-3 p-6">
        <div>
          <h3 className="text-base font-semibold text-gray-800">{row ? `Edit ${row.number}` : "Add delivery"}</h3>
          <p className="mt-0.5 text-xs text-gray-500">
            {row ? "Correct this delivery before it is billed." : "Material a vendor delivered to this site, still to be billed. It is added to the site's stock."}
          </p>
        </div>
        <label className="block text-xs text-gray-500">
          Received on
          <div className="mt-1"><DatePicker value={date} onChange={setDate} /></div>
        </label>
        <label className="block text-xs text-gray-500">
          Vendor
          <div className="mt-1">
            <Select
              value={party}
              onChange={setParty}
              searchable
              disabled={onPo}
              placeholder="Pick the vendor"
              options={parties.map((p) => ({ value: String(p.id), label: p.name }))}
            />
          </div>
        </label>
        <label className="block text-xs text-gray-500">
          Material
          <div className="mt-1">
            <Select
              value={item}
              onChange={(v) => {
                setItem(v);
                const it = items.find((i) => String(i.id) === v);
                if (it && rate === "") setRate(String(it.purchasePrice ?? 0));
              }}
              searchable
              disabled={onPo}
              placeholder="Pick the material"
              options={items.map((i) => ({ value: String(i.id), label: `${i.name}${i.unit ? ` (${i.unit})` : ""}` }))}
            />
          </div>
        </label>
        {onPo && <p className="text-[11px] text-amber-600">Received against {row?.poNo ?? "a PO"}: the vendor and material are fixed by the PO.</p>}
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs text-gray-500">
            Quantity{chosenItem?.unit ? ` (${chosenItem.unit})` : ""}
            <input type="number" min="0" step="any" value={qty} onChange={(e) => setQty(e.target.value)} className={input} />
          </label>
          <label className="block text-xs text-gray-500">
            Rate (₹ per {chosenItem?.unit ?? "unit"})
            <input type="number" min="0" step="any" value={rate} onChange={(e) => setRate(e.target.value)} className={input} />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs text-gray-500">
            Challan / DC no.
            <input value={challan} onChange={(e) => setChallan(e.target.value)} className={input} />
          </label>
          {!row && (
            <label className="block text-xs text-gray-500">
              Vehicle no.
              <input value={vehicle} onChange={(e) => setVehicle(e.target.value)} className={input} />
            </label>
          )}
        </div>
        <label className="block text-xs text-gray-500">
          Note
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={input} />
        </label>
        {Number(qty) > 0 && Number(rate) > 0 && (
          <p className="text-right text-sm text-gray-600">Value: <b>₹{fmt(Number(qty) * Number(rate))}</b></p>
        )}
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button onClick={onClose} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">Cancel</button>
          <button
            onClick={() => void save()}
            disabled={busy}
            className="rounded-lg bg-brand-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "Saving…" : row ? "Save changes" : "Add delivery"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
