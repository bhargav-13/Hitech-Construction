"use client";

import { useCallback, useMemo, useState } from "react";
import { categoryIndex, usePayrollSetting } from "@/lib/payrollSettings";
import type { StaffCategory } from "@/lib/payrollSettings";

/** "all" = no category filter; otherwise a StaffCategory id. */
export type CategoryFilter = "all" | string;

/**
 * Staff categories from Payroll ▸ Setup plus the tab the user picked on this page. `matches` says
 * whether a staff member (by user id) is in the selected category.
 */
export function useStaffCategoryFilter() {
  const { value: categories, loading } = usePayrollSetting("STAFF_CATEGORIES");
  const [selected, setSelected] = useState<CategoryFilter>("all");
  const index = useMemo(() => categoryIndex(categories), [categories]);
  // A category deleted in Setup while this page was open falls back to "All".
  const active = selected !== "all" && categories.some((c) => c.id === selected) ? selected : "all";
  const matches = useCallback((userId: number) => active === "all" || index.get(userId) === active, [active, index]);
  return { categories, loading, selected: active, setSelected, matches, index };
}

/**
 * The Office Staff / Site Staff switch shown beside the search box on Staff list, Attendance and
 * Payroll. `userIds` are the people the page lists before this filter, so each tab shows its count.
 */
export function StaffCategoryTabs({
  categories,
  selected,
  onChange,
  userIds,
  index,
}: {
  categories: StaffCategory[];
  selected: CategoryFilter;
  onChange: (v: CategoryFilter) => void;
  userIds: number[];
  index: Map<number, string>;
}) {
  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const id of userIds) {
      const cat = index.get(id);
      if (cat) c.set(cat, (c.get(cat) ?? 0) + 1);
    }
    return c;
  }, [userIds, index]);

  if (categories.length === 0) return null;
  const tabs: { id: CategoryFilter; label: string; count: number }[] = [
    { id: "all", label: "All", count: userIds.length },
    ...categories.map((c) => ({ id: c.id, label: c.name, count: counts.get(c.id) ?? 0 })),
  ];

  return (
    <div role="tablist" aria-label="Staff category" className="flex shrink-0 items-center gap-1 rounded-full border border-gray-200 bg-white p-1">
      {tabs.map((t) => {
        const on = selected === t.id;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.id)}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
              on ? "bg-brand-accent text-white shadow-sm" : "text-brand-accent hover:bg-cyan-50"
            }`}
          >
            {t.label}
            <span className={`rounded-full px-1.5 text-[11px] ${on ? "bg-white/25 text-white" : "bg-gray-100 text-gray-500"}`}>{t.count}</span>
          </button>
        );
      })}
    </div>
  );
}
