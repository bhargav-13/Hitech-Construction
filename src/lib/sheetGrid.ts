/**
 * Read the first sheet of an uploaded .xlsx / .xls / .csv as rows of text, with every date as
 * YYYY-MM-DD.
 *
 * Read plainly, a CSV's "2026-12-01" is turned into a date and printed back as "12/1/26", and an
 * Excel date cell prints in its own format — so an import asking for YYYY-MM-DD rejected them. Here
 * CSV text stays exactly as typed, and Excel date cells are converted from Excel's day number
 * (no time zone involved, so a date never shifts by a day).
 */
export async function readSheetGrid(file: File): Promise<string[][]> {
  const XLSX = await import("xlsx");
  // raw: CSV cells stay text; cellNF: keep number formats so date cells can be told apart.
  const book = XLSX.read(await file.arrayBuffer(), { type: "array", raw: true, cellNF: true });
  const sheet = book.Sheets[book.SheetNames[0]];
  const pad = (n: number) => String(n).padStart(2, "0");
  for (const ref of Object.keys(sheet)) {
    if (ref.startsWith("!")) continue;
    const cell = sheet[ref] as { t: string; v: unknown; z?: string; w?: string };
    if (cell.t !== "n" || !cell.z || !XLSX.SSF.is_date(cell.z)) continue;
    const d = XLSX.SSF.parse_date_code(cell.v as number);
    const iso = `${d.y}-${pad(d.m)}-${pad(d.d)}`;
    sheet[ref] = { t: "s", v: iso, w: iso };
  }
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, blankrows: false });
  return rows.map((r) => Array.from(r, (c) => (c == null ? "" : String(c))));
}
