"use client";

import { LayoutGrid, SlidersHorizontal } from "lucide-react";
import type { WidgetDef } from "@/lib/dashboardWidgets";

/**
 * A dashboard's widgets on one six-column grid, in the person's order (Customize). Each widget's
 * `span` is the width it had in the fixed layout — full, two-thirds, half or a third — so the
 * default order looks exactly as before, and a hidden widget's neighbours move up into its place.
 * Below `breakpoint` every widget takes the full width, as the dashboards always did.
 *
 * <p>Each widget fills its cell's height, so widgets sharing a row still line up.
 */
export function DashboardWidgetGrid({
  items,
  render,
  onCustomize,
  breakpoint = "lg",
  className = "gap-4",
  cellClassName,
}: {
  items: WidgetDef[];
  /** The widget's content; null leaves it out (e.g. a list with nothing to show today). */
  render: (id: string) => React.ReactNode;
  onCustomize: () => void;
  /** The screen width from which widgets sit side by side. */
  breakpoint?: "lg" | "xl";
  /** Gaps between widgets, e.g. "gap-x-4 gap-y-5". */
  className?: string;
  /** Extra classes for one widget's cell, e.g. "self-start" to keep it at its own height. */
  cellClassName?: (w: WidgetDef) => string | undefined;
}) {
  if (items.length === 0) {
    return (
      <div className="flex h-40 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white">
        <LayoutGrid size={24} className="text-gray-300" />
        <span className="text-sm text-gray-500">Every widget is switched off.</span>
        <button onClick={onCustomize} className="text-xs font-medium text-brand-accent hover:underline">
          Customize
        </button>
      </div>
    );
  }
  const spans = SPAN[breakpoint];
  return (
    <div className={`grid grid-cols-1 ${breakpoint === "xl" ? "xl:grid-cols-6" : "lg:grid-cols-6"} ${className}`}>
      {items.map((w) => {
        const content = render(w.id);
        if (content == null || content === false) return null;
        return (
          <div key={w.id} className={`flex min-w-0 flex-col *:flex-1 ${spans[w.span]} ${cellClassName?.(w) ?? ""}`}>
            {content}
          </div>
        );
      })}
    </div>
  );
}

// Written out in full so Tailwind sees every class.
const SPAN: Record<"lg" | "xl", Record<WidgetDef["span"], string>> = {
  lg: { full: "lg:col-span-6", "two-thirds": "lg:col-span-4", half: "lg:col-span-3", third: "lg:col-span-2" },
  xl: { full: "xl:col-span-6", "two-thirds": "xl:col-span-4", half: "xl:col-span-3", third: "xl:col-span-2" },
};

/** The Customize button, the same on every dashboard. */
export function CustomizeButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-600 hover:border-brand-accent hover:text-brand-accent"
    >
      <SlidersHorizontal size={15} /> Customize
    </button>
  );
}
