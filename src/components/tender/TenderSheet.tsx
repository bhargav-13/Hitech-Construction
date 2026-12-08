"use client";

import { useRef } from "react";
import { Lock } from "lucide-react";

/**
 * The layout a tender is read in and edited in.
 *
 * The detail drawer and the add / edit form are built from these same pieces — same sections in the
 * same order, same grid, same labels — so a figure read on the tender is found in exactly the same
 * spot when editing it. Change the layout here and both follow; never restyle one on its own.
 */

/** Wraps a whole sheet. The container query lets the grid open to four columns in a maximized drawer. */
export function TenderSheet({ children }: { children: React.ReactNode }) {
  return (
    <div data-tender-sheet className="@container space-y-5">
      {children}
    </div>
  );
}

/**
 * Jump links pinned to the top of the drawer. A tender has some sixty fields; scrolling for the
 * one you came to change was most of the work.
 */
export function SheetNav({ sections }: { sections: readonly { id: string; label: string }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const jump = (id: string) =>
    ref.current
      ?.closest("[data-tender-sheet]")
      ?.querySelector(`[data-sheet-section="${id}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <div
      ref={ref}
      className="sticky -top-5 z-10 -mx-6 flex flex-wrap gap-1 border-b border-gray-100 bg-white/95 px-6 py-2 backdrop-blur"
    >
      {sections.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => jump(s.id)}
          className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium text-gray-500 transition-colors duration-150 hover:bg-cyan-50 hover:text-brand-accent"
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}

export function SheetSection({
  id,
  title,
  locked,
  lockNote,
  action,
  children,
}: {
  id: string;
  title: string;
  /** Greys the block and says why, for fields that only make sense at a later stage. */
  locked?: boolean;
  lockNote?: string;
  /** A small control on the heading row ("Add field"). */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section data-sheet-section={id} className="scroll-mt-20 border-t border-gray-100 pt-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-gray-500 uppercase">
          {title}
          {locked && <Lock size={11} className="text-gray-400" />}
        </h4>
        {action}
      </div>
      {locked && lockNote && <p className="-mt-1.5 mb-3 text-xs text-gray-400">{lockNote}</p>}
      <div className={`grid grid-cols-2 gap-x-5 gap-y-3.5 @4xl:grid-cols-4 ${locked ? "opacity-60" : ""}`}>{children}</div>
    </section>
  );
}

export function SheetField({
  label,
  wide,
  required,
  children,
}: {
  label: string;
  /** Takes the whole row (long text). */
  wide?: boolean;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={wide ? "col-span-full" : "min-w-0"}>
      <div className="text-[11px] text-gray-400">
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </div>
      <div className="mt-1 text-sm whitespace-pre-wrap text-gray-700">{children}</div>
    </div>
  );
}

/** The sections of a tender, in the one order both drawers use. */
export const SHEET_SECTIONS = [
  { id: "commercials", label: "Commercials" },
  { id: "emd", label: "EMD" },
  { id: "security", label: "Security" },
  { id: "schedule", label: "Schedule" },
  { id: "eligibility", label: "Eligibility" },
  { id: "bid", label: "Bid / Award" },
  { id: "location", label: "Location" },
  { id: "extra", label: "Additional" },
  { id: "documents", label: "Documents" },
] as const;

/** The reference number means something different per instrument — say which one is wanted. */
export function instrumentNoLabel(mode: string | null | undefined): string {
  if (mode === "FDR") return "FDR No.";
  if (mode === "BG") return "BG No.";
  if (mode === "DD") return "DD No.";
  if (mode === "ONLINE") return "Transaction / UTR No.";
  return "Instrument No.";
}

/** Whole days from a to b (both YYYY-MM-DD…), or null when either is missing. */
export function daysBetween(a: string | null | undefined, b: string | null | undefined): number | null {
  if (!a || !b || !/^\d{4}-\d{2}-\d{2}/.test(a) || !/^\d{4}-\d{2}-\d{2}/.test(b)) return null;
  return Math.round((new Date(b.slice(0, 10) + "T00:00:00").getTime() - new Date(a.slice(0, 10) + "T00:00:00").getTime()) / 86_400_000);
}
