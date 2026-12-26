"use client";

import { buildUpRate, type LibraryKind, type ResourceUse } from "./resourceLibraryApi";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type {
  AnalysisScenario,
  BoqGroup,
  BoqLine,
  ExpenseLine,
  RateLibraryItem,
  TenderAnalysis,
} from "./tenderAnalysisTypes";
import { absorbIntoLibrary, familyLabel, findLibraryRate, srStem } from "./tenderAnalysisCalc";
import {
  ANALYSIS_BOQ_SEED,
  ANALYSIS_EXPENSE_SEED,
  ANALYSIS_GROUP_SEED,
  RATE_LIBRARY_SEED,
} from "./tenderAnalysisSeed";

/**
 * UI-first store for tender health analysis, same shape as the rest of the Tender module: seeded
 * from the client's workbook, persisted to localStorage, backend swapped in later.
 *
 * <p>The seed carries one complete analysis — the ₹20.90 Cr Rajkot Ward 8 job — because an empty
 * estimating screen teaches nobody anything, and because every figure in it can be checked against
 * the sheet it came from.
 */

/**
 * The tender the worked example belongs to.
 *
 * <p>Identified from the workbook rather than guessed: the "20cr" sheet totals ₹20,90,49,236, and
 * exactly one tender in the pipeline carries that estimate — 287517, Rajkot Municipal Corporation,
 * DI pipe lines and road restoration on Kalawad / Nirmala / Sahakar Main Road, Ward 8. Its recorded
 * variance is −0.1147, which is the same 11.47% the sheet's summary bids at. The sheet is that job.
 */
const SEED_TENDER_REF = "tnd-212";
const SEED_TENDER_ID = "287517";

const nowIso = () => new Date().toISOString();

/**
 * Analyses made in this browser that the server has not confirmed yet.
 *
 * <p>The sync (TenderAnalysisSync) uploads whatever this browser holds that the server doesn't. It
 * could not tell "made here, not saved yet" from "deleted by someone else since I last looked" — so
 * every other browser still holding a deleted analysis quietly uploaded it again, and a brand-new
 * browser uploaded the worked example. Deleted analyses kept coming back. Only ids on this list are
 * uploaded now; anything else the server no longer has is gone.
 */
const UNSYNCED_KEY = "hitech.tenderAnalysis.unsynced";

export function unsyncedAnalysisIds(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(UNSYNCED_KEY) ?? "[]");
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch {
    return new Set();
  }
}

function writeUnsynced(ids: Set<string>) {
  try {
    localStorage.setItem(UNSYNCED_KEY, JSON.stringify([...ids]));
  } catch {
    /* private window — the analysis is still saved by the live sync */
  }
}

export function markAnalysisUnsynced(id: string) {
  const ids = unsyncedAnalysisIds();
  ids.add(id);
  writeUnsynced(ids);
}

export function markAnalysisSynced(id: string) {
  const ids = unsyncedAnalysisIds();
  if (ids.delete(id)) writeUnsynced(ids);
}
const uid = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

const SEED_ANALYSIS: TenderAnalysis = {
  id: "tan-001",
  tenderRef: SEED_TENDER_REF,
  tenderId: SEED_TENDER_ID,
  title: "DI Pipe Lines & Road Restoration — Ward 8, Rajkot",
  // What the client actually quoted on this job — the tender's own recorded variance.
  bidPct: 11.47,
  status: "DRAFT",
  boqLines: ANALYSIS_BOQ_SEED,
  groups: ANALYSIS_GROUP_SEED,
  expenseLines: ANALYSIS_EXPENSE_SEED,
  scenarios: [
    { id: "sc-1", name: "Aggressive", bidPct: 15 },
    { id: "sc-2", name: "Our bid", bidPct: 11.47 },
    { id: "sc-3", name: "Safe", bidPct: 8 },
  ],
  notes: null,
  createdAt: "2026-05-06T10:00:00+05:30",
  updatedAt: "2026-05-06T10:00:00+05:30",
};

/** Default site overheads for a new analysis — the percentages the client uses on every job. */
const DEFAULT_EXPENSES = (): ExpenseLine[] => [
  { id: uid("ex"), item: "Profit reserve", basis: "PCT_OF_TENDER", value: 5 },
  { id: uid("ex"), item: "Site supervision", basis: "PCT_OF_TENDER", value: 1.5 },
  { id: uid("ex"), item: "Overhead", basis: "PCT_OF_TENDER", value: 0 },
  { id: uid("ex"), item: "RMC cost", basis: "FLAT", value: 0 },
];

export interface AnalysisState {
  analyses: TenderAnalysis[];
  library: RateLibraryItem[];

  analysisFor: (tenderRef: string) => TenderAnalysis | null;
  /** Create an empty analysis against a tender, or return the one that already exists. */
  createAnalysis: (tenderRef: string, tenderId: string, title: string) => TenderAnalysis;
  removeAnalysis: (id: string) => void;
  patchAnalysis: (id: string, patch: Partial<TenderAnalysis>) => void;
  setBidPct: (id: string, bidPct: number) => void;

  /**
   * Create a family. It starts empty and stays that way until lines are added — which is how a
   * schedule is actually built, headings first. Returns the key the lines should point at.
   */
  addGroup: (id: string, label: string) => string;
  renameGroup: (id: string, key: string, label: string) => void;
  /**
   * Remove a family. Its lines move to `moveLinesTo`; without one, a family that still holds lines
   * is left alone — deleting a heading must not quietly take priced work with it.
   */
  removeGroup: (id: string, key: string, moveLinesTo?: string) => void;

  addBoqLine: (id: string, line?: Partial<BoqLine>) => void;
  updateBoqLine: (id: string, lineId: string, patch: Partial<BoqLine>) => void;
  /** Save the picked materials or labour of a line and set the rate they come to. */
  setLineResources: (id: string, lineId: string, kind: LibraryKind, rows: ResourceUse[]) => void;
  /** Re-price every picked row of this kind from the library's rates today. Returns rows changed. */
  refreshResourceRates: (id: string, kind: LibraryKind, rates: Map<number, number>) => number;
  removeBoqLine: (id: string, lineId: string) => void;
  /** Replace the whole schedule — what an import means here. */
  importBoqLines: (id: string, lines: BoqLine[], groups: BoqGroup[]) => void;
  /**
   * Add rows read from a BOQ PDF. All go under one title (an existing one, or a new one named
   * `newTitle`) unless `headingsAsTitles`, when each heading row opens its own title.
   */
  appendBoqRows: (
    id: string,
    rows: { srNo: string; description: string; unit: string; qty: number; rate: number; heading: boolean }[],
    opts: { groupKey?: string; newTitle?: string; headingsAsTitles?: boolean },
  ) => number;
  /** Re-file lines under another title, keeping their order. */
  moveBoqLines: (id: string, lineIds: string[], groupKey: string) => void;
  removeBoqLines: (id: string, lineIds: string[]) => void;
  /**
   * Turn a line into a title: it opens a new title just after its own, taking the lines below it
   * up to the next line with no quantity (the next heading). The line itself goes.
   */
  lineToTitle: (id: string, lineId: string) => void;
  /** Pull a line's rates in from the rate library, matched on its description + unit. */
  applyLibraryRates: (id: string, lineId: string) => boolean;

  addExpenseLine: (id: string) => void;
  updateExpenseLine: (id: string, lineId: string, patch: Partial<ExpenseLine>) => void;
  removeExpenseLine: (id: string, lineId: string) => void;

  addScenario: (id: string, s: Omit<AnalysisScenario, "id">) => void;
  removeScenario: (id: string, scenarioId: string) => void;

  /** File this analysis's rates into the library so the next tender starts from them. */
  publishRates: (id: string) => void;
  updateLibraryItem: (libraryItemId: string, patch: Partial<RateLibraryItem>) => void;
  removeLibraryItem: (libraryItemId: string) => void;

  /** Re-point an analysis at its tender's current id (see findAnalysis). */
  rebind: (id: string, tenderRef: string) => void;

  reset: () => void;
}

/**
 * Keep the group list in step with the lines, without ever destroying one.
 *
 * <p>This used to rebuild the families from scratch on every edit: it dropped any family nothing
 * pointed at and re-derived each label from its members. Both had to go.
 *
 * <ul>
 *   <li><b>An empty family has to survive.</b> A schedule is laid out as headings first and priced
 *       over the following days, so a family with nothing in it yet is the normal state, not a
 *       leftover. Dropping it meant there was nowhere to put the first line.
 *   <li><b>A name somebody typed has to stick.</b> Re-deriving "DI K7 pipe supply" from whatever
 *       happens to be inside it means renaming the family behind their back every time a line moves.
 * </ul>
 *
 * <p>So families are authoritative and this only appends: any key a line references that has no
 * family yet gets one, named from its members as a starting point.
 */
function reconcileGroups(lines: BoqLine[], existing: BoqGroup[]): BoqGroup[] {
  const out = [...existing];
  const known = new Set(out.map((g) => g.key));
  const orphans = new Map<string, string[]>();

  for (const l of lines) {
    if (known.has(l.groupKey)) continue;
    if (!orphans.has(l.groupKey)) orphans.set(l.groupKey, []);
    orphans.get(l.groupKey)!.push(l.description);
  }

  for (const [key, descs] of orphans) {
    out.push({ key, label: descs.length > 1 ? familyLabel(descs) : descs[0] || "New title" });
  }
  return out;
}

/** A line with these materials / labour, priced from them. Clearing a list clears the rate it made. */
function withResources(l: BoqLine, kind: LibraryKind, rows: ResourceUse[]): BoqLine {
  const rate = rows.length > 0 ? buildUpRate(rows) : null;
  if (kind === "MATERIAL") {
    // Nothing picked and nothing removed: a rate typed before there was a list stays as it was.
    return rows.length === 0 && !l.materials?.length ? l : { ...l, materials: rows, materialRate: rate };
  }
  return rows.length === 0 && !l.labour?.length ? l : { ...l, labour: rows, labourRate: rate };
}

/** Apply `fn` to one analysis and stamp `updatedAt`. Every mutation goes through here. */
const edit = (
  set: (fn: (s: AnalysisState) => Partial<AnalysisState>) => void,
  id: string,
  fn: (a: TenderAnalysis) => TenderAnalysis,
) =>
  set((s) => ({
    analyses: s.analyses.map((a) => (a.id === id ? { ...fn(a), updatedAt: nowIso() } : a)),
  }));

export const useAnalysisStore = create<AnalysisState>()(
  persist(
    (set, get) => ({
      analyses: [SEED_ANALYSIS],
      library: RATE_LIBRARY_SEED,

      analysisFor: (tenderRef) => get().analyses.find((a) => a.tenderRef === tenderRef) ?? null,

      createAnalysis: (tenderRef, tenderId, title) => {
        const existing = get().analyses.find((a) => a.tenderRef === tenderRef);
        if (existing) return existing;
        const a: TenderAnalysis = {
          id: uid("tan"),
          tenderRef,
          tenderId,
          title,
          bidPct: 0,
          status: "DRAFT",
          boqLines: [],
          groups: [],
          expenseLines: DEFAULT_EXPENSES(),
          scenarios: [],
          notes: null,
          createdAt: nowIso(),
          updatedAt: nowIso(),
        };
        markAnalysisUnsynced(a.id);
        set((s) => ({ analyses: [a, ...s.analyses] }));
        return a;
      },

      removeAnalysis: (id) => set((s) => ({ analyses: s.analyses.filter((a) => a.id !== id) })),

      patchAnalysis: (id, patch) => edit(set, id, (a) => ({ ...a, ...patch })),

      setBidPct: (id, bidPct) => edit(set, id, (a) => ({ ...a, bidPct })),

      addGroup: (id, label) => {
        const key = uid("g");
        edit(set, id, (a) => ({
          ...a,
          groups: [...a.groups, { key, label: label.trim() || "New title" }],
        }));
        return key;
      },

      renameGroup: (id, key, label) =>
        edit(set, id, (a) => ({
          ...a,
          groups: a.groups.map((g) => (g.key === key ? { ...g, label: label.trim() || g.label } : g)),
        })),

      removeGroup: (id, key, moveLinesTo) =>
        edit(set, id, (a) => {
          const inside = a.boqLines.filter((l) => l.groupKey === key);
          // Refuse rather than destroy. The screen asks where the lines go before calling this, so
          // reaching here with lines and no destination is a bug worth failing quietly closed on.
          if (inside.length > 0 && !moveLinesTo) return a;
          const boqLines = a.boqLines.map((l) =>
            l.groupKey === key && moveLinesTo ? { ...l, groupKey: moveLinesTo } : l,
          );
          return { ...a, boqLines, groups: a.groups.filter((g) => g.key !== key) };
        }),

      addBoqLine: (id, line) =>
        edit(set, id, (a) => {
          const lineId = uid("bl");
          const srNo = line?.srNo ?? String(a.boqLines.length + 1);
          // File the new line by its Sr number, so "7b" lands under the same family as "7a".
          const sibling = a.boqLines.find((l) => srStem(l.srNo) === srStem(srNo));
          const groupKey = line?.groupKey ?? sibling?.groupKey ?? `g-${lineId}`;
          const boqLines = [
            ...a.boqLines,
            {
              description: "",
              qty: 0,
              unit: "No",
              rate: 0,
              materialRate: null,
              labourRate: null,
              otherRate: null,
              ...line,
              // The caller supplies content; identity and filing are decided here.
              id: lineId,
              srNo,
              groupKey,
            },
          ];
          return { ...a, boqLines, groups: reconcileGroups(boqLines, a.groups) };
        }),

      updateBoqLine: (id, lineId, patch) =>
        edit(set, id, (a) => {
          const boqLines = a.boqLines.map((l) => (l.id === lineId ? { ...l, ...patch } : l));

          // Editing the Sr number re-files the line. Lines sharing a main serial ("7", "7a", "7b")
          // become one family, which is how the client's schedule already reads — so there is no
          // separate "create a group" step to learn.
          if (patch.srNo != null) {
            const line = boqLines.find((l) => l.id === lineId)!;
            const stem = srStem(line.srNo);
            const sibling = boqLines.find((l) => l.id !== lineId && srStem(l.srNo) === stem);
            line.groupKey = sibling ? sibling.groupKey : `g-${lineId}`;
          }

          return { ...a, boqLines, groups: reconcileGroups(boqLines, a.groups) };
        }),

      setLineResources: (id, lineId, kind, rows) =>
        edit(set, id, (a) => ({
          ...a,
          boqLines: a.boqLines.map((l) => (l.id === lineId ? withResources(l, kind, rows) : l)),
        })),

      refreshResourceRates: (id, kind, rates) => {
        let changed = 0;
        const field = kind === "MATERIAL" ? "materials" : "labour";
        edit(set, id, (a) => ({
          ...a,
          boqLines: a.boqLines.map((l) => {
            let touched = false;
            const rows = (l[field] ?? []).map((r) => {
              const now = r.refId == null ? undefined : rates.get(r.refId);
              if (now === undefined || now === r.rate) return r;
              touched = true;
              changed += 1;
              return { ...r, rate: now };
            });
            return touched ? withResources(l, kind, rows) : l;
          }),
        }));
        return changed;
      },

      removeBoqLine: (id, lineId) =>
        edit(set, id, (a) => {
          const boqLines = a.boqLines.filter((l) => l.id !== lineId);
          return { ...a, boqLines, groups: reconcileGroups(boqLines, a.groups) };
        }),

      importBoqLines: (id, lines, groups) => edit(set, id, (a) => ({ ...a, boqLines: lines, groups })),

      appendBoqRows: (id, rows, opts) => {
        let added = 0;
        edit(set, id, (a) => {
          const groups = [...a.groups];
          const lines: BoqLine[] = [];
          const open = (label: string) => {
            const key = uid("g");
            groups.push({ key, label: label.replace(/\s+/g, " ").trim().slice(0, 160) || "Imported BOQ" });
            return key;
          };
          let key = opts.groupKey && groups.some((g) => g.key === opts.groupKey) ? opts.groupKey : null;
          for (const r of rows) {
            if (opts.headingsAsTitles && r.heading) {
              key = open(r.description);
              continue;
            }
            key ??= open(opts.newTitle ?? "Imported BOQ");
            lines.push({
              id: uid("bl"),
              srNo: r.srNo,
              groupKey: key,
              description: r.description,
              qty: r.qty,
              unit: r.unit,
              rate: r.rate,
              materialRate: null,
              labourRate: null,
              otherRate: null,
            });
          }
          added = lines.length;
          return { ...a, boqLines: [...a.boqLines, ...lines], groups };
        });
        return added;
      },

      moveBoqLines: (id, lineIds, groupKey) =>
        edit(set, id, (a) => {
          const ids = new Set(lineIds);
          // Moved lines go to the end of their new title, in the order they had.
          const moved = a.boqLines.filter((l) => ids.has(l.id)).map((l) => ({ ...l, groupKey }));
          return { ...a, boqLines: [...a.boqLines.filter((l) => !ids.has(l.id)), ...moved] };
        }),

      removeBoqLines: (id, lineIds) =>
        edit(set, id, (a) => {
          const ids = new Set(lineIds);
          return { ...a, boqLines: a.boqLines.filter((l) => !ids.has(l.id)) };
        }),

      lineToTitle: (id, lineId) =>
        edit(set, id, (a) => {
          const line = a.boqLines.find((l) => l.id === lineId);
          if (!line) return a;
          const same = a.boqLines.filter((l) => l.groupKey === line.groupKey);
          const after = same.slice(same.indexOf(line) + 1);
          const stop = after.findIndex((l) => !l.qty && !l.rate);
          const taken = new Set((stop < 0 ? after : after.slice(0, stop)).map((l) => l.id));
          const key = uid("g");
          const at = a.groups.findIndex((g) => g.key === line.groupKey);
          const groups = [...a.groups];
          groups.splice(at < 0 ? groups.length : at + 1, 0, {
            key,
            label: line.description.replace(/\s+/g, " ").trim().slice(0, 160) || "New title",
          });
          const boqLines = a.boqLines
            .filter((l) => l.id !== lineId)
            .map((l) => (taken.has(l.id) ? { ...l, groupKey: key } : l));
          return { ...a, boqLines, groups };
        }),

      applyLibraryRates: (id, lineId) => {
        const a = get().analyses.find((x) => x.id === id);
        const line = a?.boqLines.find((l) => l.id === lineId);
        if (!a || !line) return false;
        const hit = findLibraryRate(get().library, line.description, line.unit);
        if (!hit) return false;
        // Only fill what the library actually knows — a null there must not wipe a rate the user typed.
        get().updateBoqLine(id, lineId, {
          ...(hit.materialRate != null && { materialRate: hit.materialRate, materials: hit.materials }),
          ...(hit.labourRate != null && { labourRate: hit.labourRate, labour: hit.labour }),
          otherRate: hit.otherRate ?? line.otherRate,
          libraryItemId: hit.id,
        });
        return true;
      },

      addExpenseLine: (id) =>
        edit(set, id, (a) => ({
          ...a,
          expenseLines: [...a.expenseLines, { id: uid("ex"), item: "", basis: "PCT_OF_TENDER", value: 0 }],
        })),

      updateExpenseLine: (id, lineId, patch) =>
        edit(set, id, (a) => ({
          ...a,
          expenseLines: a.expenseLines.map((e) => (e.id === lineId ? { ...e, ...patch } : e)),
        })),

      removeExpenseLine: (id, lineId) =>
        edit(set, id, (a) => ({ ...a, expenseLines: a.expenseLines.filter((e) => e.id !== lineId) })),

      addScenario: (id, s) =>
        edit(set, id, (a) => ({ ...a, scenarios: [...a.scenarios, { id: uid("sc"), ...s }] })),

      removeScenario: (id, scenarioId) =>
        edit(set, id, (a) => ({ ...a, scenarios: a.scenarios.filter((s) => s.id !== scenarioId) })),

      publishRates: (id) => {
        const a = get().analyses.find((x) => x.id === id);
        if (!a) return;
        set((s) => ({ library: absorbIntoLibrary(s.library, a, nowIso()) }));
      },

      updateLibraryItem: (libraryItemId, patch) =>
        set((s) => ({
          library: s.library.map((x) =>
            x.id === libraryItemId
              ? {
                  ...x,
                  // A rate typed here no longer comes from the list behind it.
                  ...(patch.materialRate !== undefined && { materials: undefined }),
                  ...(patch.labourRate !== undefined && { labour: undefined }),
                  ...patch,
                }
              : x,
          ),
        })),

      removeLibraryItem: (libraryItemId) =>
        set((s) => ({ library: s.library.filter((x) => x.id !== libraryItemId) })),

      rebind: (id, tenderRef) =>
        set((s) => ({ analyses: s.analyses.map((a) => (a.id === id ? { ...a, tenderRef } : a)) })),

      reset: () => set({ analyses: [SEED_ANALYSIS], library: RATE_LIBRARY_SEED }),
    }),
    {
      // Bump on every schema change — persisted state otherwise shadows a regenerated seed.
      name: "hitech.tenderAnalysis.v3",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ analyses: s.analyses, library: s.library }),
    },
  ),
);

/**
 * Find the analysis belonging to a tender.
 *
 * <p>Matching on `tenderRef` alone is not enough. `hydrateFromBackend` replaces the whole tender
 * list with backend rows, whose ids are assigned by the server — so any analysis written against a
 * locally-seeded id is orphaned the moment the backend comes up. The portal tender number survives
 * that round trip, so it is the fallback key.
 */
export function findAnalysis(
  analyses: TenderAnalysis[],
  tender: { id: string; tenderId?: string | null } | string,
): TenderAnalysis | null {
  if (typeof tender === "string") return analyses.find((a) => a.tenderRef === tender) ?? null;
  const byRef = analyses.find((a) => a.tenderRef === tender.id);
  if (byRef) return byRef;
  const num = (tender.tenderId ?? "").trim();
  if (!num) return null;
  return analyses.find((a) => a.tenderId.trim() === num) ?? null;
}
