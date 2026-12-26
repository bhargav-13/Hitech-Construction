"use client";

import { useMemo, useState } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import { Drawer } from "@/components/Drawer";
import { Spinner } from "@/components/Spinner";
import { DrawerField, NumBox } from "@/components/resources/DrawerBits";
import { NewLibraryRow } from "@/components/resources/NewLibraryRow";
import { inr } from "@/lib/format";
import { KIND_LABEL, useResourceLibrary } from "@/lib/resourceLibraryApi";
import type { LibraryKind, LibraryRow, ResourceUse } from "@/lib/resourceLibraryApi";

const newId = () => `ru-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const qtyText = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 3 });

/**
 * "Materials" / "Labour" on one piece of work — the list on the left of Onsite's task resources.
 *
 * <p>Rows are picked from the library (or added to it here), and each takes either the quantity for
 * one unit of the work or the total for all of it: 0.188 cum of sand per nos, or 18.8 cum for 100.
 * Whichever is typed, the other follows.
 */
export function ResourceDrawer({
  kind,
  workName,
  workQty: qtyOfWork,
  workUnit,
  totalOnly = false,
  initial,
  showCosts = true,
  canAddNew = true,
  canRemove = true,
  note,
  onClose,
  onSave,
}: {
  kind: LibraryKind;
  workName: string;
  workQty: number;
  workUnit: string;
  /** Ask only for the total (machine days on a target) — "per unit of work" means nothing there. */
  totalOnly?: boolean;
  /** `qty` is per unit of the work, or the total when `totalOnly`. */
  initial: ResourceUse[];
  showCosts?: boolean;
  canAddNew?: boolean;
  canRemove?: boolean;
  note?: React.ReactNode;
  onClose: () => void;
  onSave: (rows: ResourceUse[]) => void | Promise<void>;
}) {
  const { rows: library, loading, error: loadError, reload, put } = useResourceLibrary(kind);
  const [rows, setRows] = useState<ResourceUse[]>(initial);
  const [picking, setPicking] = useState(initial.length === 0);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const what = KIND_LABEL[kind];
  const workQty = totalOnly ? 0 : qtyOfWork;
  const unit = workUnit || "unit";
  const perUnit = rows.reduce((s, r) => s + r.qty * r.rate, 0);
  const patch = (id: string, p: Partial<ResourceUse>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...p } : r)));

  const picked = useMemo(() => new Set(rows.map((r) => r.refId).filter((x) => x != null)), [rows]);
  const categories = useMemo(() => [...new Set(library.map((l) => l.category).filter((c): c is string => !!c))].sort(), [library]);
  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return library.filter((l) => !q || l.name.toLowerCase().includes(q) || (l.category ?? "").toLowerCase().includes(q));
  }, [library, search]);

  const pick = (l: LibraryRow) =>
    setRows((p) =>
      p.some((r) => r.refId === l.id)
        ? p
        : [...p, { id: newId(), refId: l.id, name: l.name, unit: l.unit, qty: 0, rate: l.rate ?? 0 }],
    );

  async function save() {
    if (busy) return;
    const empty = rows.find((r) => !(r.qty > 0));
    if (empty) {
      setError(`Enter the quantity of ${empty.name}, or remove it.`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSave(rows);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That could not be saved.");
      setBusy(false);
    }
  }

  return (
    <Drawer
      title={kind === "MATERIAL" ? "Materials" : what}
      width="max-w-2xl"
      onClose={onClose}
      onSave={() => void save()}
      saveLabel={busy ? "Saving…" : "Save"}
      dirty={rows !== initial}
      footer={
        showCosts ? (
          <div className="flex w-full flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="text-gray-500">
              {totalOnly ? `${what} total` : `${what} per ${unit}`} <b className="ml-1 text-base text-gray-900 tabular-nums">{inr(perUnit)}</b>
            </span>
            {workQty > 0 && (
              <span className="text-gray-500">
                For {qtyText(workQty)} {unit} <b className="ml-1 text-base text-gray-900 tabular-nums">{inr(perUnit * workQty)}</b>
              </span>
            )}
          </div>
        ) : undefined
      }
    >
      <div className="space-y-4">
        <div className="rounded-lg bg-gray-50 px-3 py-2">
          <p className="line-clamp-2 text-sm font-medium text-gray-700" title={workName}>{workName || "Untitled item"}</p>
          <p className="text-xs text-gray-400">{qtyOfWork > 0 ? `${qtyText(qtyOfWork)} ${unit}` : "No quantity on this item yet"}</p>
        </div>
        {note}
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</p>}

        {rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-300 px-4 py-6 text-center text-sm text-gray-400">
            No {what.toLowerCase()} on this item yet. Pick from the list below.
          </p>
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.id} className="rounded-xl border border-gray-200 bg-white p-3">
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 text-sm font-medium text-gray-800">{r.name}</p>
                  {showCosts && <span className="text-sm font-semibold text-gray-800 tabular-nums">{inr(r.qty * r.rate)}</span>}
                  {(canRemove || r.id.startsWith("ru-")) && (
                    <button
                      type="button"
                      onClick={() => setRows((p) => p.filter((x) => x.id !== r.id))}
                      aria-label={`Remove ${r.name}`}
                      className="mt-0.5 text-gray-300 hover:text-rose-600"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-end gap-3">
                  <DrawerField label={totalOnly ? "Quantity" : `Qty for 1 ${unit}`}>
                    <div className="flex items-center gap-1.5">
                      <NumBox value={r.qty} onChange={(qty) => patch(r.id, { qty })} label={`Quantity of ${r.name} for one ${unit}`} decimals={6} warn={!(r.qty > 0)} />
                      <span className="text-xs text-gray-400">{r.unit}</span>
                    </div>
                  </DrawerField>
                  {workQty > 0 && (
                    <DrawerField label={`Total for ${qtyText(workQty)} ${unit}`}>
                      <div className="flex items-center gap-1.5">
                        <NumBox value={r.qty * workQty} onChange={(t) => patch(r.id, { qty: t / workQty })} label={`Total quantity of ${r.name}`} decimals={3} />
                        <span className="text-xs text-gray-400">{r.unit}</span>
                      </div>
                    </DrawerField>
                  )}
                  {showCosts && (
                    <DrawerField label={`Rate per ${r.unit} (₹)`}>
                      <NumBox value={r.rate} onChange={(rate) => patch(r.id, { rate })} label={`Rate of ${r.name}`} decimals={2} />
                    </DrawerField>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {creating ? (
          <NewLibraryRow
            kind={kind}
            initialName={search.trim()}
            categories={categories}
            showRate={showCosts}
            onCancel={() => setCreating(false)}
            onSaved={(row) => {
              put(row);
              pick(row);
              setCreating(false);
              setSearch("");
            }}
          />
        ) : !picking ? (
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-gray-300 py-2 text-sm text-gray-500 hover:border-brand-accent hover:bg-cyan-50/40 hover:text-brand-accent"
          >
            <Plus size={14} /> Add {what}
          </button>
        ) : (
          <div className="overflow-hidden rounded-xl border border-gray-200">
            <div className="flex items-center gap-2 border-b border-gray-100 bg-gray-50 p-2">
              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 focus-within:border-brand-accent">
                <Search size={14} className="text-gray-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={`Search ${what.toLowerCase()}`}
                  className="w-full bg-transparent text-sm outline-none"
                />
              </div>
              {canAddNew && (
                <button
                  type="button"
                  onClick={() => setCreating(true)}
                  className="flex shrink-0 items-center gap-1 rounded-lg bg-brand-accent px-2.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                >
                  <Plus size={13} /> New {what.toLowerCase()}
                </button>
              )}
            </div>
            {loading ? (
              <div className="flex justify-center py-8"><Spinner /></div>
            ) : loadError ? (
              <p className="px-4 py-6 text-center text-sm text-rose-600">
                {loadError}{" "}
                <button type="button" onClick={() => void reload()} className="underline">Try again</button>
              </p>
            ) : matches.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-gray-400">
                {library.length === 0 ? `The ${what.toLowerCase()} list is empty.` : "Nothing matches that search."}
                {canAddNew && ` Use “New ${what.toLowerCase()}” to add it.`}
              </p>
            ) : (
              <ul className="max-h-72 divide-y divide-gray-50 overflow-y-auto">
                {matches.slice(0, 200).map((l) => (
                  <li key={l.id}>
                    <button
                      type="button"
                      disabled={picked.has(l.id)}
                      onClick={() => pick(l)}
                      className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-cyan-50/50 disabled:cursor-default disabled:opacity-50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-gray-700">{l.name}</span>
                        {l.category && <span className="text-[11px] text-gray-400">{l.category}</span>}
                      </span>
                      {showCosts && l.rate != null && <span className="text-xs text-gray-500 tabular-nums">{inr(l.rate)} / {l.unit}</span>}
                      <span className="w-14 text-right text-xs font-semibold text-brand-accent">{picked.has(l.id) ? "Added" : "+ Add"}</span>
                    </button>
                  </li>
                ))}
                {matches.length > 200 && <li className="px-3 py-2 text-center text-xs text-gray-400">{matches.length - 200} more. Search to narrow the list.</li>}
              </ul>
            )}
          </div>
        )}
      </div>
    </Drawer>
  );
}
