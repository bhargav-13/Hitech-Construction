import * as XLSX from "xlsx";
import type { BoqRow } from "@/lib/boqPdf";

/**
 * KAN-113: read a BOQ from an Excel / CSV sheet.
 *
 * Department BOQs come in every shape, so the header row is found rather than assumed: the first
 * row (in the first 30) that names a description column and at least a quantity or a rate. Columns
 * are matched by name — "Item Description", "Particulars", "Qty", "Quantity", "Unit", "Rate",
 * "Amount", "Sr. No." … A row with a description but no quantity and no rate is a heading.
 */
export async function readBoqExcel(file: File): Promise<{ rows: BoqRow[]; sheet: string; gstPercent: number | null }> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  let best: { rows: BoqRow[]; sheet: string; gstPercent: number | null } = { rows: [], sheet: wb.SheetNames[0] ?? "", gstPercent: null };
  for (const name of wb.SheetNames) {
    const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: null });
    const rows = readGrid(grid);
    if (rows.length > best.rows.length) best = { rows, sheet: name, gstPercent: sheetGstPercent(grid, rows) };
  }
  return best;
}

/**
 * The GST a sheet charges on its total.
 *
 * Department BOQs rarely carry a GST column: the tax is one line under the total — "GST 18%" beside
 * `=F55*18%` — and the import used to skip it with the other total rows, so every line came in at
 * 0% and the BOQ total was short by the whole tax. The rate is read from that line's own label; a
 * label with no figure ("GST") is worked back from its amount against the items' total. A sheet
 * that splits it ("CGST 9%", "SGST 9%") adds up.
 */
export function sheetGstPercent(grid: unknown[][], rows: BoqRow[]): number | null {
  const found = new Map<string, number>();
  const itemsTotal = rows.reduce((s, r) => s + (r.heading ? 0 : (r.amount ?? r.qty * r.rate)), 0);
  for (const row of grid) {
    const cells = row ?? [];
    for (let c = 0; c < cells.length; c++) {
      const text = typeof cells[c] === "string" ? (cells[c] as string).trim() : "";
      // A short label, not an item description that happens to mention GST.
      if (!text || text.length > 40) continue;
      const m = /\b(igst|cgst|sgst|utgst|gst)\b/i.exec(text);
      if (!m || /\b(no|gstin|number|excl|incl)/i.test(text)) continue;
      const kind = m[1].toLowerCase();
      if (found.has(kind)) continue;
      const pct = /(\d+(?:\.\d+)?)\s*%/.exec(text);
      if (pct) {
        found.set(kind, Number(pct[1]));
        continue;
      }
      // No rate in the label: the next figure on the row is either the rate (0.18) or the amount.
      const figure = cells.slice(c + 1).map(num).find((n) => n > 0);
      if (!figure) continue;
      if (figure < 1) found.set(kind, figure * 100);
      else if (itemsTotal > 0 && figure < itemsTotal) found.set(kind, Math.round((figure / itemsTotal) * 10000) / 100);
    }
  }
  const split = (found.get("cgst") ?? 0) + (found.get("sgst") ?? found.get("utgst") ?? 0);
  const rate = found.get("gst") ?? found.get("igst") ?? (split || null);
  return rate != null && rate > 0 && rate <= 40 ? Math.round(rate * 100) / 100 : null;
}

type Col = "sr" | "desc" | "unit" | "qty" | "rate" | "amount" | "gst";

const norm = (v: unknown) => String(v ?? "").toLowerCase().replace(/[^a-z]/g, "");

function colOf(header: unknown): Col | null {
  const h = norm(header);
  if (!h) return null;
  if (/^(sr|srno|sno|slno|serial|itemno|no|sn)$/.test(h) || h.startsWith("srno") || h.startsWith("slno")) return "sr";
  if (h.includes("desc") || h.includes("particular") || h.includes("nameofwork") || h === "item" || h.includes("itemofwork") || h.includes("work")) return "desc";
  // A per-line "GST %" column; "GST Amount" is a figure, not a rate, and is left out.
  if (h.includes("gst") || h === "tax" || h === "taxrate") return /amount|value|amt/.test(h) ? null : "gst";
  if (h.includes("amount") || h === "total" || h.includes("value")) return "amount";
  if (h.includes("qty") || h.includes("quantity") || h.includes("quantities")) return "qty";
  if (h.includes("rate") || h.includes("price")) return "rate";
  if (h.includes("unit") || h === "uom") return "unit";
  return null;
}

function num(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const n = Number(String(v ?? "").replace(/[₹,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function readGrid(grid: unknown[][]): BoqRow[] {
  let headerAt = -1;
  let map: Partial<Record<Col, number>> = {};
  for (let r = 0; r < Math.min(grid.length, 30); r++) {
    const m: Partial<Record<Col, number>> = {};
    (grid[r] ?? []).forEach((c, i) => {
      const k = colOf(c);
      if (k && m[k] === undefined) m[k] = i;
    });
    if (m.desc !== undefined && (m.qty !== undefined || m.rate !== undefined)) {
      headerAt = r;
      map = m;
      break;
    }
  }
  if (headerAt < 0) return [];

  const out: BoqRow[] = [];
  for (let r = headerAt + 1; r < grid.length; r++) {
    const row = grid[r] ?? [];
    const description = String(row[map.desc!] ?? "").replace(/\s+/g, " ").trim();
    if (!description) continue;
    // Totals rows close a section; they aren't work.
    if (/^(sub\s*-?\s*total|grand\s*total|total)\b/i.test(description)) continue;
    const qty = map.qty !== undefined ? num(row[map.qty]) : 0;
    const rate = map.rate !== undefined ? num(row[map.rate]) : 0;
    const amountRaw = map.amount !== undefined ? num(row[map.amount]) : 0;
    // Excel keeps a percentage cell as a fraction (18% → 0.18); a typed "18" is already percent.
    const gstRaw = map.gst !== undefined ? num(String(row[map.gst] ?? "").replace("%", "")) : 0;
    const gstPercent = gstRaw > 0 && gstRaw < 1 ? gstRaw * 100 : gstRaw;
    out.push({
      srNo: map.sr !== undefined ? String(row[map.sr] ?? "").trim() : "",
      description,
      unit: map.unit !== undefined ? String(row[map.unit] ?? "").trim() : "",
      qty,
      rate,
      amount: amountRaw || (qty && rate ? qty * rate : null),
      heading: !qty && !rate,
      ...(gstPercent > 0 && gstPercent <= 40 ? { gstPercent: Math.round(gstPercent * 100) / 100 } : {}),
    });
  }
  return out;
}
