"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { inr } from "@/lib/format";

/** −99% keeps every rate above zero; +500% is far past any real mark-up. */
const clamp = (n: number) => Math.min(Math.max(Math.round(n * 100) / 100, -99), 500);

/** Rate after a rise or cut, to the paisa so quantity × rate is the amount shown. */
export const adjusted = (rate: number, percent: number) =>
  percent === 0 ? rate : Math.round(rate * (1 + percent / 100) * 100) / 100;

/**
 * Raise or lower every rate of a BOQ being imported. The box holds the percentage; ▲ makes it a
 * rise, ▼ makes it a cut, and pressing the one already on turns the change off again.
 */
export function BoqRateAdjust({
  size,
  direction,
  onChange,
  before,
  after,
}: {
  /** What is in the box, always positive. */
  size: string;
  direction: "UP" | "DOWN" | null;
  onChange: (size: string, direction: "UP" | "DOWN" | null) => void;
  before: number;
  after: number;
}) {
  const press = (d: "UP" | "DOWN") => onChange(size, direction === d ? null : d);
  const n = Number(size) || 0;
  return (
    <div>
      <div className="mb-1 text-[11px] font-medium tracking-wide text-gray-400 uppercase">Raise or lower all rates by %</div>
      <div className="flex items-stretch gap-1.5">
        <input
          value={size}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""), direction)}
          inputMode="decimal"
          placeholder="0"
          aria-label="Percentage to raise or lower all rates by"
          className="input"
        />
        <button
          type="button"
          onClick={() => press("UP")}
          aria-pressed={direction === "UP"}
          disabled={n === 0}
          title={`Raise every rate by ${n || 0}%`}
          className={`flex w-11 shrink-0 items-center justify-center rounded-lg border transition-colors disabled:opacity-40 ${
            direction === "UP" ? "border-emerald-600 bg-emerald-600 text-white" : "border-emerald-200 text-emerald-600 hover:bg-emerald-50"
          }`}
        >
          <ChevronUp size={18} />
        </button>
        <button
          type="button"
          onClick={() => press("DOWN")}
          aria-pressed={direction === "DOWN"}
          disabled={n === 0}
          title={`Lower every rate by ${n || 0}%`}
          className={`flex w-11 shrink-0 items-center justify-center rounded-lg border transition-colors disabled:opacity-40 ${
            direction === "DOWN" ? "border-rose-600 bg-rose-600 text-white" : "border-rose-200 text-rose-600 hover:bg-rose-50"
          }`}
        >
          <ChevronDown size={18} />
        </button>
      </div>
      <span className="mt-1 block text-[11px] text-gray-400">
        {direction && n > 0
          ? `${inr(before)} in the file becomes ${inr(after)} (${direction === "UP" ? "+" : "−"}${n}%).`
          : "Type a percentage, then press up or down. Every rate and amount below changes."}
      </span>
    </div>
  );
}

export const percentOf = (size: string, direction: "UP" | "DOWN" | null) =>
  direction == null ? 0 : clamp((Number(size) || 0) * (direction === "UP" ? 1 : -1));
