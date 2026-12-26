"use client";

import { useEffect } from "react";
import { ApiError, apiRequest } from "@/lib/api";
import { useAuthStore } from "@/lib/authStore";
import { markAnalysisSynced, unsyncedAnalysisIds, useAnalysisStore } from "@/lib/tenderAnalysisStore";
import type { RateLibraryItem, TenderAnalysis } from "@/lib/tenderAnalysisTypes";

const BASE = "/api/v1/tender-analysis-docs";
const SAVE_DELAY_MS = 800;

interface DocsResponse {
  analyses: TenderAnalysis[];
  library: RateLibraryItem[] | null;
}

/**
 * A copy of analyses dropped because the server no longer has them — kept in this browser in case
 * one was work that had never been uploaded (made before uploads were tracked). The last 20.
 */
function keepDropped(dropped: TenderAnalysis[]) {
  if (dropped.length === 0) return;
  const KEY = "hitech.tenderAnalysis.dropped";
  try {
    const old: TenderAnalysis[] = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    const ids = new Set(dropped.map((a) => a.id));
    localStorage.setItem(KEY, JSON.stringify([...dropped, ...old.filter((a) => !ids.has(a.id))].slice(0, 20)));
  } catch {
    /* storage full or private window — nothing to keep it in */
  }
}

/** Same as the server's stripping (TenderAnalysisDocService), applied before anything renders. */
function withoutCosts(a: TenderAnalysis): TenderAnalysis {
  return {
    ...a,
    boqLines: a.boqLines.map((l) => ({ ...l, materialRate: null, labourRate: null, otherRate: null, materials: undefined, labour: undefined })),
    expenseLines: [],
    scenarios: [],
    bidPct: 0,
  };
}

/**
 * KAN-87: health analyses live on the server, not just in this browser.
 *
 * <p>On sign-in the server's analyses and rate library replace the local copy — for a role without
 * Costs & Margins they arrive with every buying rate removed by the server, and the local copy is
 * stripped the same way before it is ever shown, so nothing cost-related survives in this browser.
 * Every edit is saved back (debounced). An analysis made in this browser that never reached the
 * server is uploaded by a role that holds the costs; a restricted role never uploads (it would only
 * hold a stripped copy).
 *
 * <p>Anything else this browser holds that the server doesn't was deleted — by this user elsewhere
 * or by a colleague — and is dropped, never uploaded. Uploading it is what made deleted analyses
 * come back: every browser that had ever seen one put it back on its next visit.
 */
export function TenderAnalysisSync() {
  const userId = useAuthStore((s) => s.user?.id);
  // Primitives, not the permissions array: that array is replaced on every live-access refresh,
  // and restarting the sync each time would re-pull for nothing.
  const has = (code: string) => (s: { user: { permissions?: string[] } | null }) => !!s.user?.permissions?.includes(code);
  const canView = useAuthStore(has("TENDER_ANALYSIS:VIEW"));
  const costs = useAuthStore(has("TENDER_ANALYSIS_COSTS:VIEW"));
  const canEdit = useAuthStore(has("TENDER_ANALYSIS:EDIT"));
  const canCreate = useAuthStore(has("TENDER_ANALYSIS:CREATE"));
  const canDelete = useAuthStore(has("TENDER_ANALYSIS:DELETE"));

  useEffect(() => {
    if (!userId || !canView) return;
    const canWrite = canEdit || canCreate;

    let stopped = false;
    let applying = false;
    let ready = false;
    const timers = new Map<string, ReturnType<typeof setTimeout>>();

    const store = useAnalysisStore;
    const apply = (fn: () => void) => {
      applying = true;
      try {
        fn();
      } finally {
        applying = false;
      }
    };

    // Before the server answers: no cost may be on screen or left in local storage.
    if (!costs) {
      apply(() =>
        store.setState((s) => ({
          analyses: s.analyses.map(withoutCosts),
          library: s.library.map((x) => ({ ...x, materialRate: null, labourRate: null, otherRate: null, materials: undefined, labour: undefined })),
        })),
      );
    }

    // Deleted here and not yet confirmed by the server — a save still on its way must not re-create it.
    const deleted = new Set<string>();
    // The server refuses (410) to re-create an analysis that was deleted — by someone else, in
    // another tab, or here before a reload. Drop this browser's stale copy instead of keeping it.
    const dropGone = (id: string) => {
      deleted.add(id);
      markAnalysisSynced(id);
      apply(() => store.setState((s) => ({ analyses: s.analyses.filter((x) => x.id !== id) })));
    };
    const saveAnalysis = (a: TenderAnalysis) =>
      deleted.has(a.id)
        ? Promise.resolve()
        : apiRequest(`${BASE}/${encodeURIComponent(a.id)}`, { method: "PUT", body: a })
            .then(() => markAnalysisSynced(a.id))
            .catch((e: unknown) => {
              if (e instanceof ApiError && e.status === 410) dropGone(a.id);
            });
    const saveLibrary = (lib: RateLibraryItem[]) =>
      apiRequest(`${BASE}/library`, { method: "PUT", body: lib }).catch(() => {});

    const schedule = (key: string, fn: () => void) => {
      const t = timers.get(key);
      if (t) clearTimeout(t);
      timers.set(key, setTimeout(() => {
        timers.delete(key);
        fn();
      }, SAVE_DELAY_MS));
    };

    async function pull(first: boolean) {
      let res: DocsResponse;
      try {
        res = await apiRequest<DocsResponse>(BASE);
      } catch {
        return;
      }
      if (stopped || (!first && timers.size > 0)) return; // don't overwrite an edit still on its way
      // A delete still on its way: the server may not have applied it yet. Never show it again.
      res = { ...res, analyses: res.analyses.filter((a) => !deleted.has(a.id)) };
      const server = new Map(res.analyses.map((a) => [a.id, a]));
      const local = store.getState().analyses;
      const localOnly = local.filter((a) => !server.has(a.id));
      // Only what was made here and never saved. The rest of `localOnly` is what the server has
      // deleted since this browser last looked (or the built-in worked example) — it goes.
      const unsynced = unsyncedAnalysisIds();
      const upload = costs && canWrite ? localOnly.filter((a) => unsynced.has(a.id)) : [];
      for (const id of res.analyses.map((a) => a.id)) if (unsynced.has(id)) markAnalysisSynced(id);
      keepDropped(localOnly.filter((a) => !unsynced.has(a.id) && a.id !== "tan-001"));
      apply(() =>
        store.setState(() => ({
          analyses: [...res.analyses, ...upload],
          library: res.library ?? (costs ? store.getState().library : []),
        })),
      );
      for (const a of upload) void saveAnalysis(a);
      if (first && costs && canWrite && res.library == null) void saveLibrary(store.getState().library);
      ready = true;
    }

    const unsub = store.subscribe((next, prev) => {
      if (applying) return;
      const before = new Map(prev.analyses.map((a) => [a.id, a]));
      for (const a of next.analyses) {
        // Edits wait for the first pull (the local copy may be stale until then); deletes below don't
        // — a delete made while the page was still loading used to stay in this browser only.
        if (ready && canWrite && before.get(a.id) !== a) {
          schedule(a.id, () => void saveAnalysis(store.getState().analyses.find((x) => x.id === a.id) ?? a));
        }
        before.delete(a.id);
      }
      // Deleting has its own switch in Roles & Access: it must not also need Edit to reach the server.
      for (const gone of before.keys()) {
        const t = timers.get(gone);
        if (t) clearTimeout(t);
        timers.delete(gone);
        if (!canDelete) {
          // Not allowed to delete on the server: a local-only delete just comes back on the next
          // load. Put it back now and say why.
          const back = prev.analyses.find((x) => x.id === gone);
          if (back) apply(() => store.setState((s) => ({ analyses: [back, ...s.analyses.filter((x) => x.id !== gone)] })));
          window.alert("You don't have permission to delete health analyses, so it has been kept.");
          continue;
        }
        markAnalysisSynced(gone);
        deleted.add(gone);
        void apiRequest(`${BASE}/${encodeURIComponent(gone)}`, { method: "DELETE" }).catch((e: unknown) => {
          // Say so and put it back, rather than letting it reappear unexplained on the next load.
          deleted.delete(gone);
          window.alert(
            `The analysis could not be deleted on the server, so it has been put back.${e instanceof Error && e.message ? `\n\n${e.message}` : ""}`,
          );
          void pull(false);
        });
      }
      if (ready && canWrite && costs && next.library !== prev.library) schedule("__library__", () => void saveLibrary(store.getState().library));
    });

    void pull(true);
    // Someone else's edits: pick them up when this tab comes back into view.
    const onVis = () => {
      if (document.visibilityState === "visible" && ready) void pull(false);
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      stopped = true;
      unsub();
      document.removeEventListener("visibilitychange", onVis);
      // Flush anything still waiting rather than dropping it.
      for (const [key, t] of timers) {
        clearTimeout(t);
        if (key === "__library__") void saveLibrary(store.getState().library);
        else {
          const a = store.getState().analyses.find((x) => x.id === key);
          if (a) void saveAnalysis(a);
        }
      }
    };
  }, [userId, canView, costs, canEdit, canCreate, canDelete]);

  return null;
}
