"use client";

import { useState } from "react";

/** Label above a control. A div, not a <label>: a label re-clicks the first button inside it. */
export function DrawerField({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 text-xs font-medium text-gray-500">{label}</div>
      {children}
      {hint && <div className="mt-1 text-[11px] text-gray-400">{hint}</div>}
    </div>
  );
}

const trim = (n: number, dp: number) => String(Math.round(n * 10 ** dp) / 10 ** dp);

/** A small number box that keeps what is being typed ("0.", "1.50") and reports a number. */
export function NumBox({
  value,
  onChange,
  label,
  decimals = 4,
  className = "w-24",
  warn = false,
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
  decimals?: number;
  className?: string;
  warn?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      value={draft ?? (value ? trim(value, decimals) : "")}
      onChange={(e) => {
        const t = e.target.value.replace(/[^0-9.]/g, "");
        setDraft(t);
        onChange(Number(t) || 0);
      }}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={() => setDraft(null)}
      inputMode="decimal"
      placeholder="0"
      aria-label={label}
      className={`rounded-lg border bg-white px-2 py-1.5 text-right text-sm tabular-nums focus:border-brand-accent focus:outline-none ${
        warn ? "border-amber-300 bg-amber-50/60" : "border-gray-200"
      } ${className}`}
    />
  );
}
