const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * A date as people type it here — 05/12/2026, 5-12-26, 05122026, 5 Dec 2026 — to yyyy-MM-dd, day
 * first. Null when it isn't a real date (31/02), so a slip is refused rather than rolled over.
 */
export function parseTypedDate(raw: string): string | null {
  const s = raw.trim().toLowerCase();
  let d: number, m: number, y: number;
  let hit = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (hit) [y, m, d] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
  else if ((hit = /^(\d{1,2})[/\-. ](\d{1,2})[/\-. ](\d{4}|\d{2})$/.exec(s) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(s)))
    [d, m, y] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
  else if ((hit = /^(\d{1,2})[/\-. ]?([a-z]{3,9})[/\-. ,]*(\d{4}|\d{2})$/.exec(s)))
    [d, m, y] = [Number(hit[1]), MONTHS.indexOf(hit[2].slice(0, 3)) + 1, Number(hit[3])];
  else return null;
  if (y < 100) y += y > 50 ? 1900 : 2000;
  const date = new Date(y, m - 1, d);
  if (y < 1900 || y > 2200 || date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** yyyy-MM-dd → DD/MM/YYYY, for a field someone will edit by typing. */
export function toTypedDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

/** Puts the slashes in while someone types digits: "0512" → "05/12/". Leaves anything else alone. */
export function maskTyped(next: string, prev: string): string {
  if (next.length < prev.length || !/^[\d/]*$/.test(next)) return next;
  if (/^\d{2}$/.test(next) || /^\d{2}\/\d{2}$/.test(next)) return `${next}/`;
  return next;
}
