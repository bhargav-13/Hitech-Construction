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
  tab: DashboardTab;
  /** Half-width widgets sit two to a row; full-width ones take the row. */
  span: "full" | "half";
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

interface Layout {
  /** Widget ids in display order (both tabs together). */
  order: string[];
  hidden: string[];
}

const DEFAULT: Layout = { order: DASHBOARD_WIDGETS.map((w) => w.id), hidden: [] };
const keyFor = (userId: number | string) => `hitech.dashboard.widgets.v1.${userId}`;

function read(userId: number | string | undefined): Layout {
  if (userId == null || typeof window === "undefined") return DEFAULT;
  try {
    const raw = JSON.parse(localStorage.getItem(keyFor(userId)) ?? "null") as Partial<Layout> | null;
    if (!raw) return DEFAULT;
    const known = new Set(DEFAULT.order);
    const order = (raw.order ?? []).filter((id) => known.has(id));
    for (const id of DEFAULT.order) if (!order.includes(id)) order.push(id);
    return { order, hidden: (raw.hidden ?? []).filter((id) => known.has(id)) };
  } catch {
    return DEFAULT;
  }
}

export function useDashboardWidgets() {
  const userId = useAuthStore((s) => s.user?.id);
  const [layout, setLayout] = useState<Layout>(DEFAULT);

  // Read once the signed-in user is known (and again if it changes).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLayout(read(userId));
  }, [userId]);

  const save = useCallback(
    (next: Layout) => {
      setLayout(next);
      if (userId == null) return;
      try {
        localStorage.setItem(keyFor(userId), JSON.stringify(next));
      } catch {
        /* storage blocked — the change still applies until reload */
      }
    },
    [userId],
  );

  /** The tab's visible widgets, in the user's order. */
  const visible = (tab: DashboardTab): WidgetDef[] =>
    layout.order
      .map((id) => DASHBOARD_WIDGETS.find((w) => w.id === id))
      .filter((w): w is WidgetDef => !!w && w.tab === tab && !layout.hidden.includes(w.id));

  /** The tab's widgets, in order, for the Customize panel. */
  const ordered = (tab: DashboardTab): WidgetDef[] =>
    layout.order.map((id) => DASHBOARD_WIDGETS.find((w) => w.id === id)).filter((w): w is WidgetDef => !!w && w.tab === tab);

  const isShown = (id: string) => !layout.hidden.includes(id);

  const toggle = (id: string) =>
    save({ ...layout, hidden: layout.hidden.includes(id) ? layout.hidden.filter((x) => x !== id) : [...layout.hidden, id] });

  /** Put `id` where `beforeId` is (same tab), shifting the rest down. */
  const move = (id: string, beforeId: string) => {
    if (id === beforeId) return;
    const order = layout.order.filter((x) => x !== id);
    const at = order.indexOf(beforeId);
    order.splice(at < 0 ? order.length : at, 0, id);
    save({ ...layout, order });
  };

  /** One step up or down within the tab (keyboard-friendly alternative to dragging). */
  const nudge = (id: string, dir: -1 | 1) => {
    const w = DASHBOARD_WIDGETS.find((x) => x.id === id);
    if (!w) return;
    const tabIds = ordered(w.tab).map((x) => x.id);
    const i = tabIds.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= tabIds.length) return;
    const order = [...layout.order];
    const a = order.indexOf(tabIds[i]);
    const b = order.indexOf(tabIds[j]);
    [order[a], order[b]] = [order[b], order[a]];
    save({ ...layout, order });
  };

  const reset = () => save(DEFAULT);

  return { visible, ordered, isShown, toggle, move, nudge, reset };
}
