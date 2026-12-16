"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuthStore } from "@/lib/authStore";

/**
 * KAN-148: the Dashboard's widgets, which each person can switch off and reorder (Customize).
 *
 * <p>Kept in this browser, per signed-in user — like the per-user hidden addresses (KAN-108). A
 * widget added later shows up switched on at the end of its tab; one removed from the code is
 * ignored, so an old saved layout never breaks the page.
 */
export type DashboardTab = "Operational" | "Financial";

export interface WidgetDef {
  id: string;
  label: string;
  /** The Company Dashboard's two tabs; the other dashboards have none. */
  tab?: DashboardTab;
  /**
   * Its width on a large screen: a full row, two-thirds, half or a third. (The Company Dashboard
   * uses only full and half.)
   */
  span: "full" | "two-thirds" | "half" | "third";
}

export const DASHBOARD_WIDGETS: WidgetDef[] = [
  { id: "project-status", label: "Project status counts", tab: "Operational", span: "full" },
  { id: "project-health", label: "Project health", tab: "Operational", span: "full" },
  { id: "attendance", label: "Last 7 days attendance", tab: "Operational", span: "half" },
  { id: "material-received", label: "Last 7 days material received", tab: "Operational", span: "half" },
  { id: "project-table", label: "Project list", tab: "Operational", span: "full" },
  { id: "fin-charts", label: "Sales, expense & margin charts", tab: "Financial", span: "full" },
  { id: "fin-totals", label: "Sales, expense & margin totals", tab: "Financial", span: "full" },
  { id: "payments", label: "Payments", tab: "Financial", span: "half" },
  { id: "expense-type", label: "Expense type", tab: "Financial", span: "half" },
];

export interface Layout {
  /** Widget ids in display order (both tabs together). */
  order: string[];
  hidden: string[];
}

/** The dashboards that have Customize. Each keeps its own layout. */
export type DashboardKey = "company" | "tender" | "taskopad" | "payroll";

/**
 * Where a dashboard's layout is kept for one user. The Company Dashboard keeps the key it has
 * always had, so nobody's saved layout is reset.
 */
export const layoutKey = (dashboard: DashboardKey, userId: number | string) =>
  dashboard === "company" ? `hitech.dashboard.widgets.v1.${userId}` : `hitech.${dashboard}.widgets.v1.${userId}`;

export const defaultLayout = (defs: readonly WidgetDef[]): Layout => ({ order: defs.map((w) => w.id), hidden: [] });

/**
 * A saved layout made safe for today's widgets: ids that no longer exist are dropped, and widgets
 * added since go at the end, switched on.
 */
export function sanitizeLayout(raw: Partial<Layout> | null | undefined, defs: readonly WidgetDef[]): Layout {
  const def = defaultLayout(defs);
  if (!raw) return def;
  const known = new Set(def.order);
  const order = (raw.order ?? []).filter((id, i, all) => known.has(id) && all.indexOf(id) === i);
  for (const id of def.order) if (!order.includes(id)) order.push(id);
  return { order, hidden: (raw.hidden ?? []).filter((id) => known.has(id)) };
}

function read(dashboard: DashboardKey, defs: readonly WidgetDef[], userId: number | string | undefined): Layout {
  if (userId == null || typeof window === "undefined") return defaultLayout(defs);
  try {
    return sanitizeLayout(JSON.parse(localStorage.getItem(layoutKey(dashboard, userId)) ?? "null") as Partial<Layout> | null, defs);
  } catch {
    return defaultLayout(defs);
  }
}

/** Swap `id` with its neighbour one step up or down among `ids` (the ones the panel shows). */
export function nudgeOrder(order: readonly string[], ids: readonly string[], id: string, dir: -1 | 1): string[] {
  const i = ids.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return [...order];
  const next = [...order];
  const a = next.indexOf(ids[i]);
  const b = next.indexOf(ids[j]);
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

/** Put `id` where `beforeId` is, shifting the rest down. */
export function moveBefore(order: readonly string[], id: string, beforeId: string): string[] {
  if (id === beforeId) return [...order];
  const next = order.filter((x) => x !== id);
  const at = next.indexOf(beforeId);
  next.splice(at < 0 ? next.length : at, 0, id);
  return next;
}

/** The Company Dashboard's widgets (KAN-148). */
export function useDashboardWidgets() {
  return useWidgetLayout("company", DASHBOARD_WIDGETS);
}

/**
 * One dashboard's widget layout for the signed-in user: which widgets are switched off and their
 * order. `available` (optional) is the widgets this person may see — one they can't (a manager-only
 * box) is neither shown nor offered in Customize, though its place in a saved layout is kept.
 */
export function useWidgetLayout(dashboard: DashboardKey, defs: readonly WidgetDef[], available?: (w: WidgetDef) => boolean) {
  const userId = useAuthStore((s) => s.user?.id);
  const [layout, setLayout] = useState<Layout>(() => defaultLayout(defs));

  // Read once the signed-in user is known (and again if it changes).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLayout(read(dashboard, defs, userId));
  }, [dashboard, defs, userId]);

  const save = useCallback(
    (next: Layout) => {
      setLayout(next);
      if (userId == null) return;
      try {
        localStorage.setItem(layoutKey(dashboard, userId), JSON.stringify(next));
      } catch {
        /* storage blocked — the change still applies until reload */
      }
    },
    [dashboard, userId],
  );

  /** The widgets (of a tab, when the dashboard has tabs) in the user's order, for the Customize panel. */
  const ordered = (tab?: DashboardTab): WidgetDef[] =>
    layout.order
      .map((id) => defs.find((w) => w.id === id))
      .filter((w): w is WidgetDef => !!w && (tab == null || w.tab === tab) && (!available || available(w)));

  /** The widgets to draw, in the user's order. */
  const visible = (tab?: DashboardTab): WidgetDef[] => ordered(tab).filter((w) => !layout.hidden.includes(w.id));

  const isShown = (id: string) => !layout.hidden.includes(id);

  const toggle = (id: string) =>
    save({ ...layout, hidden: layout.hidden.includes(id) ? layout.hidden.filter((x) => x !== id) : [...layout.hidden, id] });

  /** Put `id` where `beforeId` is (same tab), shifting the rest down. */
  const move = (id: string, beforeId: string) => {
    if (id === beforeId) return;
    save({ ...layout, order: moveBefore(layout.order, id, beforeId) });
  };

  /** One step up or down among the widgets the panel lists (keyboard-friendly alternative to dragging). */
  const nudge = (id: string, dir: -1 | 1) => {
    const w = defs.find((x) => x.id === id);
    if (!w) return;
    save({ ...layout, order: nudgeOrder(layout.order, ordered(w.tab).map((x) => x.id), id, dir) });
  };

  const reset = () => save(defaultLayout(defs));

  return { visible, ordered, isShown, toggle, move, nudge, reset };
}
