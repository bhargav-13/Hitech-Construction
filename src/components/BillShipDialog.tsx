"use client";

import { useEffect, useMemo, useState } from "react";
import { getInvoices, STATES_OF_SUPPLY } from "@/lib/vyaparApi";
import { stateOfGstin, validGstin } from "@/lib/docScan";
import { Trash2, X } from "lucide-react";
import { useAuthStore } from "@/lib/authStore";
import { useCompanyScope } from "@/lib/companyScope";
import { Drawer, DrawerField } from "@/components/Drawer";
import { Select } from "@/components/Select";
import type { ProjectOption } from "@/lib/useProjects";

export interface BillShip {
  billToName: string;
  billToAddress: string;
  billToGstin: string;
  shipToName: string;
  shipToAddress: string;
  shipToGstin: string;
  shipSameAsBill: boolean;
  /** Place of supply — the customer's state. Only asked for where `askState` is set. */
  state?: string;
}

/**
 * Bill To and Ship To — shared by the RFQ builder and the Vyapar purchase order.
 *
 * These are two different places and routinely differ: the bill goes to the Rajkot office, the
 * goods go to a site three hours away. A supplier quoting freight needs the second one, so an
 * enquiry that cannot state a delivery address is not really sendable — and neither is the order
 * that comes out of it.
 *
 * Bill To defaults from the firm profile; Ship To offers the project name as a starting point,
 * since the site is nearly always where the material is wanted.
 */
export function BillShipDialog({
  value,
  askState = false,
  projects = [],
  projectId,
  onClose,
  onSave,
}: {
  value: BillShip;
  /**
   * Ask for the customer's state (sale documents). It replaced the form's "State of supply" picker:
   * the state lives with the address, a GSTIN fills it in, and it decides GST vs IGST on the lines.
   */
  askState?: boolean;
  /** Sites the goods could go to. Picking one fills the name and address in one action. */
  projects?: ProjectOption[];
  /** The project the document is already on — offered first, since it is nearly always the answer. */
  projectId?: string | null;
  onClose: () => void;
  onSave: (next: BillShip) => void;
}) {
  const [v, setV] = useState<BillShip>(value);
  const set = (patch: Partial<BillShip>) =>
    setV((p) => {
      const next = { ...p, ...patch };
      // A GSTIN carries its state in the first two digits — typing or picking one sets the state.
      if (askState && ("billToGstin" in patch || "shipToGstin" in patch)) {
        const st = stateOfGstin(validGstin(next.billToGstin)) ?? stateOfGstin(validGstin(next.shipToGstin));
        if (st) next.state = st;
      }
      return next;
    });

  /**
   * KAN-108: every Bill To / Ship To already used on an order, bill or sale, so a buyer picks an
   * address instead of typing or copying it each time. Read from the saved documents themselves, so
   * it is the same list on every device. KAN-213: one typed here is also kept in this browser the
   * moment the panel is saved, before (or without) the document itself being saved.
   */
  const [all, setAll] = useState<SavedAddress[]>([]);
  // KAN-108: each user can remove addresses they don't use from their own list. Only hidden for
  // that user (this browser) — the orders and everyone else's list are untouched.
  const myId = useAuthStore((s) => s.user?.id);
  const hiddenKey = `hitech.hiddenAddresses.${myId ?? "anon"}`;
  const [hidden, setHidden] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(hiddenKey) ?? "[]");
    } catch {
      return [];
    }
  });
  const [manage, setManage] = useState(false);
  const companyId = useCompanyScope((s) => s.companyId);
  const typedKey = `hitech.typedAddresses.${myId ?? "anon"}.${companyId ?? 0}`;
  function save() {
    const typed = [
      { name: v.billToName, address: v.billToAddress, gstin: v.billToGstin },
      { name: v.shipToName, address: v.shipToAddress, gstin: v.shipToGstin },
    ].filter((a) => a.address.trim());
    const next = new Map([...readTyped(typedKey), ...typed].map((a) => [keyOf(a), a]));
    try {
      localStorage.setItem(typedKey, JSON.stringify([...next.values()].slice(-100)));
      // Typed again after being removed from the list: they want it back.
      const back = new Set(typed.map(keyOf));
      if (hidden.some((h) => back.has(h))) localStorage.setItem(hiddenKey, JSON.stringify(hidden.filter((h) => !back.has(h))));
    } catch {
      /* private window — the document still carries the address */
    }
    onSave(v);
  }
  const hide = (a: SavedAddress) => {
    const next = [...new Set([...hidden, keyOf(a)])];
    setHidden(next);
    try {
      localStorage.setItem(hiddenKey, JSON.stringify(next));
    } catch {
      /* private window — the list still updates for this visit */
    }
  };
  const book = useMemo(() => all.filter((a) => !hidden.includes(keyOf(a))), [all, hidden]);
  useEffect(() => {
    let off = false;
    Promise.all((["PURCHASE_ORDER", "PURCHASE", "SALE"] as const).map((t) => getInvoices(t).catch(() => [])))
      .then((lists) => {
        const rows = lists.flat();
        if (off) return;
        const seen = new Map<string, SavedAddress>(readTyped(typedKey).map((a) => [keyOf(a), a]));
        for (const r of rows) {
          for (const a of [
            { name: r.billToName, address: r.billToAddress, gstin: r.billToGstin },
            { name: r.shipToName, address: r.shipToAddress, gstin: r.shipToGstin },
          ]) {
            const name = (a.name ?? "").trim();
            const address = (a.address ?? "").trim();
            if (!name && !address) continue;
            const key = keyOf({ name, address, gstin: "" });
            if (!seen.has(key)) seen.set(key, { name, address, gstin: (a.gstin ?? "").trim() });
          }
        }
        setAll([...seen.values()].sort((x, y) => x.name.localeCompare(y.name)));
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [typedKey]);
  const bookOptions = useMemo(
    () => [
      { value: "", label: "Type it below instead" },
      ...book.map((a, i) => ({ value: String(i), label: a.address ? `${a.name || "—"} · ${a.address.slice(0, 60)}` : a.name })),
    ],
    [book],
  );
  const pickBill = (i: string) => {
    const a = book[Number(i)];
    if (a) set({ billToName: a.name, billToAddress: a.address, billToGstin: a.gstin });
  };
  const pickShip = (i: string) => {
    const a = book[Number(i)];
    if (a) set({ shipToName: a.name, shipToAddress: a.address, shipToGstin: a.gstin });
  };
  const indexOf = (name: string, address: string) =>
    String(book.findIndex((a) => a.name === name.trim() && a.address === address.trim()));

  /**
   * Ship To, filled from a project.
   *
   * It used to be a single "Use project" button that copied the name of whichever project the
   * document was on — which is the common case but not the only one: material for one site is
   * routinely delivered to another, or to the store. A picker covers both, and it brings the
   * project's own address across rather than leaving the buyer to type a site address from memory.
   */
  const current = projects.find((p) => String(p.id) === String(projectId ?? ""));
  const ordered = current ? [current, ...projects.filter((p) => p.id !== current.id)] : projects;

  function useProject(id: string) {
    const p = projects.find((x) => String(x.id) === id);
    if (!p) return;
    set({
      shipToName: p.name,
      // Only overwrite an address the user hasn't written themselves.
      shipToAddress: [p.address, p.city].filter(Boolean).join(", ") || v.shipToAddress,
    });
  }

  return (
    <Drawer title="Additional Details" onClose={onClose} onSave={save} dirty width="max-w-2xl">
      <div className="space-y-6">
        {/* ---- Bill To ---- */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-800">Bill To</h3>
            {(v.billToName || v.billToAddress) && (
              <button
                onClick={() => set({ billToName: "", billToAddress: "", billToGstin: "" })}
                className="flex items-center gap-1 text-xs font-medium text-rose-600 transition-opacity duration-150 hover:opacity-80"
              >
                <Trash2 size={12} /> Remove Address
              </button>
            )}
          </div>
          <div className="space-y-3">
            {book.length > 0 && (
              <DrawerField label="Saved address" hint="Any address already used on an order, bill or sale, or typed here before.">
                <Select
                  value={indexOf(v.billToName, v.billToAddress) === "-1" ? "" : indexOf(v.billToName, v.billToAddress)}
                  onChange={pickBill}
                  placeholder="Pick an address"
                  options={bookOptions}
                />
              </DrawerField>
            )}
            {book.length > 0 && (
              <ManageList open={manage} onToggle={() => setManage((m) => !m)} book={book} onHide={hide} />
            )}
            <DrawerField label="Name">
              <input
                value={v.billToName}
                onChange={(e) => set({ billToName: e.target.value })}
                placeholder="Your firm"
                className="input"
              />
            </DrawerField>
            <DrawerField label="Address">
              <textarea
                value={v.billToAddress}
                onChange={(e) => set({ billToAddress: e.target.value })}
                rows={3}
                placeholder="Office address"
                className="input resize-none"
              />
            </DrawerField>
            <DrawerField label="GSTIN">
              <input
                value={v.billToGstin}
                onChange={(e) => set({ billToGstin: e.target.value.toUpperCase() })}
                placeholder="24XXXXXXXXXXXZX"
                className="input font-mono"
              />
            </DrawerField>
          </div>
        </section>

        {askState && (
          <section className="border-t border-gray-100 pt-5">
            <DrawerField
              label="State"
              hint="Where the customer is. Decides GST (same state as us) or IGST (another state) on the items — filled from the GSTIN when there is one."
            >
              <Select
                value={v.state ?? ""}
                onChange={(st) => setV((p) => ({ ...p, state: st }))}
                placeholder="Select state"
                options={[{ value: "", label: "Select state" }, ...STATES_OF_SUPPLY.map((x) => ({ value: x, label: x }))]}
              />
            </DrawerField>
          </section>
        )}

        {/* ---- Ship To ---- */}
        <section className="border-t border-gray-100 pt-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-800">Ship To</h3>
            {!v.shipSameAsBill && (v.shipToName || v.shipToAddress) && (
              <button
                onClick={() => set({ shipToName: "", shipToAddress: "", shipToGstin: "" })}
                className="flex items-center gap-1 text-xs font-medium text-rose-600 transition-opacity duration-150 hover:opacity-80"
              >
                <Trash2 size={12} /> Remove Address
              </button>
            )}
          </div>

          <label className="mb-3 flex cursor-pointer items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={v.shipSameAsBill}
              onChange={(e) =>
                set(
                  e.target.checked
                    ? {
                        shipSameAsBill: true,
                        shipToName: v.billToName,
                        shipToAddress: v.billToAddress,
                        shipToGstin: v.billToGstin,
                      }
                    : { shipSameAsBill: false },
                )
              }
              className="h-4 w-4 accent-cyan-600"
            />
            Same as Bill To Address
          </label>

          {!v.shipSameAsBill && (
            <div className="space-y-3">
              {ordered.length > 0 && (
                <DrawerField label="Project / site" hint="Fills the name and address below from the site's own details.">
                  <Select
                    value={ordered.some((p) => p.name === v.shipToName) ? String(ordered.find((p) => p.name === v.shipToName)!.id) : ""}
                    onChange={useProject}
                    placeholder="Pick a site"
                    options={[
                      { value: "", label: "Type it below instead" },
                      ...ordered.map((p) => ({ value: String(p.id), label: p.name })),
                    ]}
                  />
                </DrawerField>
              )}
              {book.length > 0 && (
                <DrawerField label="Saved address" hint="Any address already used on an order, bill or sale, or typed here before.">
                  <Select
                    value={indexOf(v.shipToName, v.shipToAddress) === "-1" ? "" : indexOf(v.shipToName, v.shipToAddress)}
                    onChange={pickShip}
                    placeholder="Pick an address"
                    options={bookOptions}
                  />
                </DrawerField>
              )}
              {book.length > 0 && (
                <ManageList open={manage} onToggle={() => setManage((m) => !m)} book={book} onHide={hide} />
              )}
              <DrawerField label="Name">
                <input
                  value={v.shipToName}
                  onChange={(e) => set({ shipToName: e.target.value })}
                  placeholder="Site or store"
                  className="input"
                />
              </DrawerField>
              <DrawerField label="Address">
                <textarea
                  value={v.shipToAddress}
                  onChange={(e) => set({ shipToAddress: e.target.value })}
                  rows={3}
                  placeholder="Where the material is to be delivered"
                  className="input resize-none"
                />
              </DrawerField>
              <DrawerField label="GSTIN">
                <input
                  value={v.shipToGstin}
                  onChange={(e) => set({ shipToGstin: e.target.value.toUpperCase() })}
                  placeholder="Optional"
                  className="input font-mono"
                />
              </DrawerField>
            </div>
          )}
        </section>
      </div>
    </Drawer>
  );
}

function readTyped(key: string): SavedAddress[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

const keyOf = (a: SavedAddress) => `${a.name.trim().toLowerCase()}|${a.address.trim().toLowerCase()}`;

/** KAN-108: the saved addresses with a remove button each — removes from this user's list only. */
function ManageList({
  open,
  onToggle,
  book,
  onHide,
}: {
  open: boolean;
  onToggle: () => void;
  book: SavedAddress[];
  onHide: (a: SavedAddress) => void;
}) {
  return (
    <div className="-mt-1">
      <button type="button" onClick={onToggle} className="text-xs font-medium text-cyan-700 hover:underline">
        {open ? "Done" : `Manage saved addresses (${book.length})`}
      </button>
      {open && (
        <ul className="mt-2 max-h-56 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200">
          {book.map((a) => (
            <li key={keyOf(a)} className="flex items-start gap-2 px-3 py-2 text-xs">
              <div className="min-w-0 flex-1">
                <div className="font-medium text-gray-800">{a.name || "—"}</div>
                {a.address && <div className="truncate text-gray-500">{a.address}</div>}
              </div>
              <button
                type="button"
                onClick={() => onHide(a)}
                title="Remove from my list"
                className="rounded p-1 text-gray-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && <p className="mt-1 text-[11px] text-gray-400">Removing only hides it from your own list.</p>}
    </div>
  );
}

interface SavedAddress {
  name: string;
  address: string;
  gstin: string;
}
