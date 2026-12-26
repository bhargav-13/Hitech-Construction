"use client";

import { useMemo, useState } from "react";
import type { Invoice } from "@/lib/vyaparApi";

/**
 * Private books list the company's normal entries together with the private ones. The server marks
 * each row there: `privateBook` true = private, false = normal. Outside the private books the field
 * is empty, so nothing in this file shows or changes anything in normal Vyapar.
 */
export interface InBook { privateBook?: boolean | null }

/** A normal entry seen from the private books: it can be read, not changed. */
export const isNormalHere = (r: InBook | null | undefined) => r?.privateBook === false;

const PILL = "inline-block shrink-0 rounded px-1.5 text-[10px] leading-4 font-semibold no-underline";
/** White for a normal entry, black for a private one. `quiet` marks only the private ones. */
export function BookTag({ of, quiet = false }: { of: InBook | null | undefined; quiet?: boolean }) {
  if (of?.privateBook == null || (quiet && !of.privateBook)) return null;
  return of.privateBook
    ? <span className={`${PILL} bg-[#050608] text-[#eef0f3] ring-1 ring-[#5b6472]`} title="Only in the private books">Private</span>
    : <span className={`${PILL} bg-[#eef0f3] text-[#15181e]`} title="From normal Vyapar. View only here.">Normal</span>;
}

/** The private purchase bill behind a work order's or machine's private bill: changed there, not here. */
export function sideBillHref(i: Pick<Invoice, "sourceRef"> | null | undefined): string | null {
  const m = /^PRIVATE:(WO|EQ):(\d+):/.exec(i?.sourceRef ?? "");
  return m ? `/vyapar/${m[1] === "WO" ? "work-orders" : "equipment"}/${m[2]}` : null;
}
export const isViewOnly = (i: (InBook & Pick<Invoice, "sourceRef">) | null | undefined) => isNormalHere(i) || !!sideBillHref(i);

/** "All / Normal / Private" for a list in the private books. `control` is null everywhere else. */
export function useBookFilter<T extends InBook>(rows: T[]) {
  const [book, setBook] = useState<"All" | "Normal" | "Private">("All");
  const mixed = rows.some((r) => r.privateBook != null);
  const shown = useMemo(
    () => (!mixed || book === "All" ? rows : rows.filter((r) => (r.privateBook ? "Private" : "Normal") === book)),
    [rows, book, mixed],
  );
  const control = mixed ? (
    <div className="flex gap-1 rounded-lg bg-gray-100 p-1" role="group" aria-label="Which entries">
      {(["All", "Normal", "Private"] as const).map((b) => (
        <button key={b} onClick={() => setBook(b)} aria-pressed={book === b} className={`rounded-md px-3 py-1 text-sm transition-colors ${book === b ? "bg-white font-medium text-brand-accent shadow-sm" : "text-gray-500 hover:text-gray-800"}`}>
          {b}
        </button>
      ))}
    </div>
  ) : null;
  return { shown, control };
}
