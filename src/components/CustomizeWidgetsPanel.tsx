"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, GripVertical, RotateCcw } from "lucide-react";
import { Drawer } from "@/components/Drawer";
import type { DashboardTab, useWidgetLayout } from "@/lib/dashboardWidgets";

/**
 * KAN-148: "Customize widgets" — switch each Dashboard widget on or off and drag it into the order
 * you want, per tab. Changes apply straight away and are kept for this user.
 */
export function CustomizeWidgetsPanel({
  widgets,
  initialTab,
  onClose,
}: {
  widgets: ReturnType<typeof useWidgetLayout>;
  /** The Company Dashboard's tab to open on; leave out on a dashboard without tabs. */
  initialTab?: DashboardTab;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<DashboardTab | undefined>(initialTab);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const list = widgets.ordered(tab);

  return (
    <Drawer title="Customize widgets" onClose={onClose} width="max-w-md" guardOnClose={false}>
      <div className="space-y-4">
        {tab && (
        <div className="flex gap-5 border-b border-gray-200">
          {(["Operational", "Financial"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`-mb-px border-b-2 px-1 pb-2 text-sm font-medium ${
                tab === t ? "border-brand-accent text-brand-accent" : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        )}

        <p className="text-xs text-gray-500">Switch a widget off to hide it. Drag the handle (or use the arrows) to change the order.</p>

        <ul className="space-y-2">
          {list.map((w, i) => {
            const on = widgets.isShown(w.id);
            return (
              <li
                key={w.id}
                draggable
                onDragStart={(e) => {
                  setDragging(w.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (over !== w.id) setOver(w.id);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragging) widgets.move(dragging, w.id);
                  setDragging(null);
                  setOver(null);
                }}
                onDragEnd={() => {
                  setDragging(null);
                  setOver(null);
                }}
                className={`flex items-center gap-2 rounded-lg border bg-white px-2 py-2.5 shadow-sm transition-colors ${
                  over === w.id && dragging && dragging !== w.id ? "border-brand-accent" : "border-gray-200"
                } ${dragging === w.id ? "opacity-50" : ""}`}
              >
                <GripVertical size={16} className="shrink-0 cursor-grab text-gray-400" aria-hidden />
                <span className={`min-w-0 flex-1 truncate text-sm ${on ? "text-gray-800" : "text-gray-400"}`}>{w.label}</span>
                <button
                  type="button"
                  onClick={() => widgets.nudge(w.id, -1)}
                  disabled={i === 0}
                  aria-label={`Move ${w.label} up`}
                  className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30"
                >
                  <ChevronUp size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => widgets.nudge(w.id, 1)}
                  disabled={i === list.length - 1}
                  aria-label={`Move ${w.label} down`}
                  className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30"
                >
                  <ChevronDown size={14} />
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={`${on ? "Hide" : "Show"} ${w.label}`}
                  onClick={() => widgets.toggle(w.id)}
                  className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${on ? "bg-brand-accent" : "bg-gray-300"}`}
                >
                  <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
                </button>
              </li>
            );
          })}
        </ul>

        <button
          type="button"
          onClick={widgets.reset}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-brand-accent"
        >
          <RotateCcw size={12} /> Reset to default
        </button>
      </div>
    </Drawer>
  );
}
