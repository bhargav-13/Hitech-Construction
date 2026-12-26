"use client";

import { useId, useState } from "react";
import { DrawerField } from "@/components/resources/DrawerBits";
import { KIND_LABEL, LABOUR_UNITS, MATERIAL_UNITS, addLibraryRow } from "@/lib/resourceLibraryApi";
import type { LibraryKind, LibraryRow } from "@/lib/resourceLibraryApi";

/** Add a material or a labour trade that isn't in the list yet. */
export function NewLibraryRow({
  kind,
  initialName = "",
  categories,
  showRate = true,
  onSaved,
  onCancel,
}: {
  kind: LibraryKind;
  initialName?: string;
  categories: string[];
  showRate?: boolean;
  onSaved: (row: LibraryRow) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [unit, setUnit] = useState(kind === "MATERIAL" ? "Nos" : "Day");
  const [category, setCategory] = useState("");
  const [rate, setRate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const listId = useId();
  const what = KIND_LABEL[kind].toLowerCase();

  async function save() {
    if (!name.trim()) return setError(`Enter the ${what} name.`);
    if (!unit.trim()) return setError("Enter the unit.");
    setBusy(true);
    setError("");
    try {
      onSaved(
        await addLibraryRow(kind, {
          name: name.trim(),
          unit: unit.trim(),
          category: category.trim() || null,
          rate: Number(rate) || 0,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "That could not be saved.");
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-cyan-200 bg-cyan-50/40 p-3">
      <p className="text-sm font-semibold text-gray-700">New {what}</p>
      <DrawerField label="Name">
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={kind === "MATERIAL" ? "e.g. M Sand" : "e.g. Mason"}
          className="input w-full bg-white"
        />
      </DrawerField>
      <div className={`grid gap-3 ${showRate ? "grid-cols-3" : "grid-cols-2"}`}>
        <DrawerField label="Unit">
          <input list={`${listId}-u`} value={unit} onChange={(e) => setUnit(e.target.value)} className="input w-full bg-white" />
          <datalist id={`${listId}-u`}>
            {(kind === "MATERIAL" ? MATERIAL_UNITS : LABOUR_UNITS).map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
        </DrawerField>
        {showRate && (
          <DrawerField label={`Rate per ${unit.trim() || "unit"} (₹)`}>
            <input value={rate} onChange={(e) => setRate(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="0" className="input w-full bg-white text-right" />
          </DrawerField>
        )}
        <DrawerField label="Category">
          <input list={`${listId}-c`} value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Optional" className="input w-full bg-white" />
          <datalist id={`${listId}-c`}>
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </DrawerField>
      </div>
      <p className="text-[11px] text-gray-400">
        {kind === "MATERIAL"
          ? "Saved to the item catalogue, so purchase orders, bills and site stock can use it too."
          : "Saved to the labour list for every tender and project."}
      </p>
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-lg px-3 py-1.5 text-sm text-gray-500 hover:bg-white">
          Cancel
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void save()}
          className="rounded-lg bg-brand-accent px-3.5 py-1.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40"
        >
          {busy ? "Saving…" : `Save ${what}`}
        </button>
      </div>
    </div>
  );
}
