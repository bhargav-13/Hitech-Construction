"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { Spinner } from "@/components/Spinner";
import { NewLibraryRow } from "@/components/resources/NewLibraryRow";
import { NumBox } from "@/components/resources/DrawerBits";
import { SortTh } from "@/components/vyapar/SortTh";
import { inr } from "@/lib/format";
import { useCan } from "@/lib/permissions";
import { KIND_LABEL, deleteLabour, setMaterialRate, updateLabour, useResourceLibrary } from "@/lib/resourceLibraryApi";
import type { LibraryKind, LibraryRow } from "@/lib/resourceLibraryApi";
import { useAnalysisStore } from "@/lib/tenderAnalysisStore";
import type { TenderAnalysis } from "@/lib/tenderAnalysisTypes";
import { useTableSort } from "@/lib/useTableSort";

interface Row extends LibraryRow {
  /** How much of it this tender needs, from the items it was picked on. */
  needed: number;
  amount: number;
  items: number;
}

const qtyText = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 3 });

/**
 * The Materials and Labour tabs beside the Rate library: the list everyone picks from, where a new
 * one is added, and — because the items already say what one unit takes — how much of each this
 * tender needs in total.
 */
export function AnalysisResourceTab({ analysis, kind }: { analysis: TenderAnalysis; kind: LibraryKind }) {
  const can = useCan();
  const canWrite = can(["TENDER_ANALYSIS:EDIT", "TENDER_ANALYSIS:CREATE"]);
  const canRate = kind === "MATERIAL" ? can("VYAPAR_ITEM:EDIT") : can("TENDER_ANALYSIS:EDIT");
  const refreshResourceRates = useAnalysisStore((s) => s.refreshResourceRates);
  const { rows: library, loading, error, reload, put, drop } = useResourceLibrary(kind);
  const [search, setSearch] = useState("");
  const [usedOnly, setUsedOnly] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<{ id: number; rate: number } | null>(null);
  const [message, setMessage] = useState("");
  const what = KIND_LABEL[kind];
  const lower = what.toLowerCase();

  const { rows, stale } = useMemo(() => {
    const use = new Map<number, { needed: number; amount: number; items: Set<string>; name: string; unit: string; rate: number }>();
    let outdated = 0;
    const rateNow = new Map(library.map((l) => [l.id, l.rate]));
    for (const line of analysis.boqLines) {
      for (const r of (kind === "MATERIAL" ? line.materials : line.labour) ?? []) {
        if (r.refId == null) continue;
        const u = use.get(r.refId) ?? { needed: 0, amount: 0, items: new Set<string>(), name: r.name, unit: r.unit, rate: r.rate };
        u.needed += r.qty * line.qty;
        u.amount += r.qty * line.qty * r.rate;
        u.items.add(line.id);
        use.set(r.refId, u);
        const now = rateNow.get(r.refId);
        if (now != null && now !== r.rate) outdated += 1;
      }
    }
    const out: Row[] = library.map((l) => {
      const u = use.get(l.id);
      use.delete(l.id);
      return { ...l, needed: u?.needed ?? 0, amount: u?.amount ?? 0, items: u?.items.size ?? 0 };
    });
    // Picked here and since removed from the list: still part of this tender's cost.
    for (const [id, u] of use) out.push({ id, name: u.name, category: "No longer in the list", unit: u.unit, rate: u.rate, needed: u.needed, amount: u.amount, items: u.items.size });
    return { rows: out, stale: outdated };
  }, [analysis.boqLines, kind, library]);

  const usedCount = rows.filter((r) => r.items > 0).length;
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => (!usedOnly || r.items > 0) && (!q || r.name.toLowerCase().includes(q) || (r.category ?? "").toLowerCase().includes(q)));
  }, [rows, search, usedOnly]);
  const { sorted, sortKey, sortDir, toggle } = useTableSort<Row>(
    filtered,
    { name: (r) => r.name.toLowerCase(), category: (r) => (r.category ?? "").toLowerCase(), unit: (r) => r.unit, rate: (r) => r.rate ?? 0, needed: (r) => r.needed, amount: (r) => r.amount },
    { key: "amount", dir: "desc" },
  );
  const categories = useMemo(() => [...new Set(library.map((l) => l.category).filter((c): c is string => !!c))].sort(), [library]);

  async function saveRate(r: Row, rate: number) {
    setEditing(null);
    if (rate === r.rate) return;
    try {
      put(kind === "MATERIAL" ? await setMaterialRate(r.id, rate) : await updateLabour(r.id, { name: r.name, category: r.category, unit: r.unit, rate }));
      setMessage("");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "The rate could not be saved.");
    }
  }

  async function remove(r: Row) {
    if (!confirm(`Remove ${r.name} from the labour list? Items that already use it keep it.`)) return;
    try {
      await deleteLabour(r.id);
      drop(r.id);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "It could not be removed.");
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={14} className="absolute top-2.5 left-3 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${lower}`}
            className="w-60 rounded-lg border border-gray-200 py-2 pr-3 pl-9 text-sm focus:border-brand-accent focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => setUsedOnly((v) => !v)}
          className={`rounded-lg border px-3 py-2 text-xs font-medium ${usedOnly ? "border-brand-accent bg-cyan-50 text-brand-accent" : "border-gray-200 text-gray-600 hover:bg-gray-50"}`}
        >
          Used in this tender {usedCount}
        </button>
        <span className="text-xs text-gray-400 tabular-nums">{filtered.length} of {rows.length}</span>
        <span className="ml-auto text-sm text-gray-500">
          {what} for this tender <b className="text-gray-800 tabular-nums">{inr(total)}</b>
        </span>
        {canWrite && (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-accent px-3 py-2 text-xs font-semibold text-white hover:opacity-90"
          >
            <Plus size={13} /> New {lower}
          </button>
        )}
      </div>

      {stale > 0 && canWrite && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <span>{stale} place{stale === 1 ? "" : "s"} in this tender use{stale === 1 ? "s" : ""} an older rate than the list has now.</span>
          <button
            type="button"
            onClick={() => {
              const n = refreshResourceRates(analysis.id, kind, new Map(library.filter((l) => l.rate != null).map((l) => [l.id, l.rate!])));
              setMessage(`${n} rate${n === 1 ? "" : "s"} updated.`);
            }}
            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold hover:bg-amber-50"
          >
            <RefreshCw size={12} /> Use today&apos;s rates
          </button>
        </div>
      )}
      {message && <p className="rounded-lg bg-cyan-50 px-3 py-2 text-xs text-gray-700">{message}</p>}
      {creating && (
        <div className="max-w-2xl">
          <NewLibraryRow kind={kind} initialName={search.trim()} categories={categories} onCancel={() => setCreating(false)} onSaved={(row) => { put(row); setCreating(false); setSearch(""); }} />
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-[11px] tracking-wide text-gray-500 uppercase">
            <tr>
              <SortTh label={what} sortKey="name" activeKey={sortKey} dir={sortDir} onSort={toggle} />
              <SortTh label="Category" sortKey="category" activeKey={sortKey} dir={sortDir} onSort={toggle} />
              <SortTh label="Unit" sortKey="unit" activeKey={sortKey} dir={sortDir} onSort={toggle} />
              <SortTh label="Rate" sortKey="rate" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" />
              <SortTh label="Needed here" sortKey="needed" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" />
              <SortTh label="Amount" sortKey="amount" activeKey={sortKey} dir={sortDir} onSort={toggle} align="right" />
              <th className="w-16" />
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.id} className="border-b border-gray-50 hover:bg-gray-50/60">
                <td className="max-w-[320px] truncate px-4 py-2 text-gray-700" title={r.name}>{r.name}</td>
                <td className="px-4 py-2 text-xs text-gray-400">{r.category ?? "—"}</td>
                <td className="px-4 py-2 text-gray-500">{r.unit}</td>
                <td className="px-4 py-2 text-right tabular-nums text-gray-700">
                  {editing?.id === r.id ? (
                    <span onKeyDown={(e) => { if (e.key === "Enter") void saveRate(r, editing.rate); if (e.key === "Escape") setEditing(null); }} onBlur={() => void saveRate(r, editing.rate)}>
                      <NumBox value={editing.rate} onChange={(rate) => setEditing({ id: r.id, rate })} label={`Rate of ${r.name}`} decimals={2} />
                    </span>
                  ) : (
                    inr(r.rate ?? 0)
                  )}
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-gray-600">
                  {r.items > 0 ? <>{qtyText(r.needed)} {r.unit}<span className="block text-[10px] text-gray-400">on {r.items} item{r.items === 1 ? "" : "s"}</span></> : <span className="text-gray-300">—</span>}
                </td>
                <td className="px-4 py-2 text-right font-medium tabular-nums text-gray-700">{r.items > 0 ? inr(r.amount) : <span className="text-gray-300">—</span>}</td>
                <td className="px-2 py-2">
                  <div className="flex justify-end gap-2">
                    {canRate && library.some((l) => l.id === r.id) && (
                      <button type="button" onClick={() => setEditing({ id: r.id, rate: r.rate ?? 0 })} aria-label={`Change the rate of ${r.name}`} className="text-gray-300 hover:text-brand-accent"><Pencil size={13} /></button>
                    )}
                    {kind === "LABOUR" && canRate && library.some((l) => l.id === r.id) && (
                      <button type="button" onClick={() => void remove(r)} aria-label={`Remove ${r.name}`} className="text-gray-300 hover:text-rose-600"><Trash2 size={13} /></button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {sorted.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-sm text-gray-400">
                  {loading ? <Spinner /> : error ? (
                    <>{error} <button type="button" onClick={() => void reload()} className="underline">Try again</button></>
                  ) : rows.length === 0 ? `No ${lower} in the list yet. Add the first one with “New ${lower}”.` : usedOnly ? `No ${lower} picked on this tender's items yet.` : "Nothing matches that search."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
