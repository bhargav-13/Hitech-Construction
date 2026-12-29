/**
 * The one PDF renderer behind every designed document — invoices, purchase orders, RFQs, work
 * orders. Callers describe *what* is on the document as a {@link PrintModel}; the company's saved
 * {@link DocTemplate} decides *how* it looks. Real vector text through jsPDF + autotable.
 *
 * Three looks. "vyapar" — the default for Vyapar's own documents, the purchase order and the work
 * order — follows Vyapar's print-outs: logo left, firm right-aligned over a rule, the title centred
 * and underlined, grey-headed ruled tables. "classic" reproduces the client's Onsite documents: logo
 * + firm block top-left, title and number top-right, a hairline, two grey detail panels, a
 * dark-headed item table, then totals, words, bank, terms and the signature over "Authorised
 * Signatory". "band" is classic under a colour band.
 */

import type { jsPDF as JsPdf } from "jspdf";
import { amountInWords, drawVyaparLetterhead, getAppLogo, getCachedFirmProfile, imageSize, registerReportFont } from "./vyaparExport";
import { getTemplate, type DocKind, type DocTemplate } from "./docTemplates";
import type { FirmProfile } from "./vyaparApi";
import { todayIST } from "@/lib/datetime";

export type Align = "left" | "right" | "center";

export interface PrintColumn {
  label: string;
  align?: Align;
  /** Points; omit to share the leftover width. */
  width?: number;
  /** Lets the template hide it: "hsn" follows show.hsn, "tax" follows show.tax. */
  key?: "hsn" | "tax";
}

export interface PrintModel {
  kind: DocKind;
  /** For the file name, e.g. "PO-7". */
  number: string;
  /** Right-aligned under the title: [["RFQ No:", "Sluice & Air Valve7"], ["RFQ Date:", "12-Oct-26"]]. */
  meta: [string, string][];
  /** Up to two grey panels under the header, left then right. Each row is label + value. */
  panels: { title?: string; rows: [string, string][] }[];
  /** Bill To / Ship To style address blocks. */
  addresses?: { title: string; lines: string[] }[];
  columns: PrintColumn[];
  /** Cell text, one array per row, same order as `columns`. A cell may hold "\n" for a sub-line. */
  rows: string[][];
  /** Rows under the item table, right side. `strong` marks the grand total. */
  totals?: { label: string; value: string; strong?: boolean }[];
  /** GST rate-wise summary, printed left of the totals. */
  taxSummary?: { head: string[]; body: string[][]; foot?: string[] };
  /** The grand total, spelled out when the template asks for it. */
  amountForWords?: number | null;
  bank?: [string, string][];
  terms?: string | null;
  /** Free notes printed above the terms. */
  notes?: string | null;
  /**
   * What the Onsite looks ("classic" / "band") print instead, where Onsite's document says it
   * differently: four grey address boxes, its own columns and totals, and the logo behind the page.
   */
  onsite?: Pick<PrintModel, "meta" | "panels" | "addresses" | "columns" | "rows" | "totals">;
}

const FONT = { small: 0.92, normal: 1, large: 1.1 } as const;

/** jsPDF's standard fonts have no ₹ glyph; it prints as "¹" and breaks column widths. */
const clean = (s: string | null | undefined) => String(s ?? "").replace(/₹\s?/g, "Rs. ");

/** Text in a script jsPDF's standard fonts can't draw — Devanagari, Gujarati and the like. */
const NON_LATIN = /[^\u0000-ɏ -⁯₹™ -ÿ]/;

/**
 * Wrap text to `widthPt` and draw each line onto a canvas with the browser's own fonts, which shape
 * Indic scripts correctly. Returns one PNG per line, sized in points for jsPDF.
 */
function scriptLines(text: string, widthPt: number, sizePt: number, lineHeightPt: number) {
  const SCALE = 4; // canvas pixels per point — keeps the text sharp when printed
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return [];
  const fontCss = `${sizePt * SCALE}px "Nirmala UI", "Noto Sans Devanagari", "Noto Sans Gujarati", Mangal, Shruti, sans-serif`;
  ctx.font = fontCss;
  const maxPx = widthPt * SCALE;
  const lines: string[] = [];
  for (const para of text.replace(/\r/g, "").split("\n")) {
    if (!para.trim()) {
      lines.push("");
      continue;
    }
    let cur = "";
    for (const word of para.split(/(\s+)/)) {
      const next = cur + word;
      if (cur && ctx.measureText(next).width > maxPx) {
        lines.push(cur.trimEnd());
        cur = word.trimStart();
      } else {
        cur = next;
      }
    }
    if (cur.trim()) lines.push(cur.trimEnd());
  }
  const hPx = Math.ceil(lineHeightPt * SCALE);
  return lines.map((line) => {
    canvas.width = Math.ceil(maxPx);
    canvas.height = hPx;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = fontCss;
    ctx.fillStyle = "rgb(60,60,60)";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(line, 0, sizePt * SCALE * 0.95);
    return { data: canvas.toDataURL("image/png"), w: widthPt, h: lineHeightPt };
  });
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [33, 37, 41];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Image format jsPDF should decode a data URL as. */
function imgFormat(dataUrl: string): "PNG" | "JPEG" {
  return /^data:image\/jpe?g/i.test(dataUrl) ? "JPEG" : "PNG";
}

async function drawImageFit(doc: JsPdf, dataUrl: string, x: number, y: number, maxW: number, maxH: number, alignRight = false) {
  try {
    const { width, height } = await imageSize(dataUrl);
    const scale = Math.min(maxW / width, maxH / height);
    const w = width * scale;
    const h = height * scale;
    doc.addImage(dataUrl, imgFormat(dataUrl), alignRight ? x + maxW - w : x, y + (maxH - h), w, h);
    return { w, h };
  } catch {
    return { w: 0, h: 0 };
  }
}

/** A 70pt company stamp whose left edge is at `x` — slightly see-through, so the signature under it still reads. */
async function drawStamp(doc: JsPdf, dataUrl: string, x: number, y: number) {
  const g = doc as unknown as { setGState: (s: unknown) => void; GState: new (o: { opacity: number }) => unknown };
  g.setGState(new g.GState({ opacity: 0.85 }));
  await drawImageFit(doc, dataUrl, x, y, 70, 64);
  g.setGState(new g.GState({ opacity: 1 }));
}

/**
 * The letterhead every designed document starts with: logo and firm block on the left, the title
 * and its meta rows (number, date) on the right, then a hairline — or a colour band in the "band"
 * style. Shared by documents and HR letters so the two can never drift apart. Returns the y to
 * continue from.
 */
async function drawLetterhead(
  doc: JsPdf,
  tpl: DocTemplate,
  firm: FirmProfile | null,
  meta: [string, string][],
  titleText: string,
): Promise<number> {
  const fs = FONT[tpl.fontScale] ?? 1;
  const accent = hexToRgb(tpl.accent);
  const pageW = doc.internal.pageSize.getWidth();
  const M = 40;
  const contentW = pageW - M * 2;
  const firmName = tpl.companyName.trim() || firm?.businessName || "";
  const firmAddress = tpl.companyAddress.trim() || firm?.address || "";
  const ink = () => doc.setTextColor(33, 37, 41);
  const font = (style: "normal" | "bold", size: number) => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size * fs);
  };

  const band = tpl.style === "band";
  let y = 30;
  let textX = M;
  if (band) {
    doc.setFillColor(accent[0], accent[1], accent[2]);
    doc.rect(0, 0, pageW, 100, "F");
  }
  const logo = tpl.showLogo ? firm?.logoDataUrl || (await getAppLogo()) : null;
  if (logo) {
    if (band) {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(M - 4, y - 4, 66, 58, 4, 4, "F");
    } else {
      doc.setFillColor(246, 247, 249);
      doc.roundedRect(M - 4, y - 4, 66, 58, 6, 6, "F");
    }
    await drawImageFit(doc, logo, M, y, 58, 50);
    textX = M + 76;
  }

  // Firm block
  const firmLines: string[] = [];
  if (firmAddress) firmLines.push(...(doc.splitTextToSize(clean(firmAddress), 250) as string[]));
  if (tpl.showContact) {
    const c = [firm?.phone, firm?.email].filter(Boolean).join("  ·  ");
    if (c) firmLines.push(c);
  }
  font("bold", 10.5);
  if (band) doc.setTextColor(255, 255, 255);
  else ink();
  if (firmName) doc.text(clean(firmName), textX, y + 8);
  font("normal", 9);
  if (band) doc.setTextColor(214, 226, 240);
  else ink();
  let fy = y + 22;
  for (const l of firmLines.slice(0, 5)) {
    doc.text(l, textX, fy);
    fy += 12;
  }
  if (tpl.showGstin && firm?.gstin) {
    font("normal", 8);
    doc.text(`GST : ${firm.gstin}`, textX, fy);
    fy += 12;
  }

  // Title + meta, right side
  const title = clean(titleText);
  font("bold", 18);
  if (band) doc.setTextColor(255, 255, 255);
  else ink();
  if (title) doc.text(title, pageW - M, y + 16, { align: "right" });
  let my = title ? y + 40 : y + 8;
  for (const [label, value] of meta) {
    font("bold", 9);
    doc.text(clean(label), pageW - M - 150, my, { align: "right" });
    font("normal", 9);
    const v = doc.splitTextToSize(clean(value), 130) as string[];
    doc.text(v, pageW - M, my, { align: "right" });
    my += 13 * Math.max(1, v.length);
  }

  y = Math.max(fy, my, logo ? y + 58 : y) + 6;
  if (band) y = Math.max(y, 110);
  if (tpl.headerNote.trim()) {
    font("normal", 8.5);
    doc.setTextColor(110, 110, 110);
    doc.text(doc.splitTextToSize(clean(tpl.headerNote), contentW) as string[], M, y + 4);
    y += 14;
  }
  if (!band) {
    doc.setDrawColor(222, 226, 230);
    doc.setLineWidth(1);
    doc.line(M, y, pageW - M, y);
  }
  return y + 18;
}

/**
 * Draw a document. Returns the jsPDF instance so the designer can preview it in an iframe; pass
 * `save: true` to download it instead.
 */
export async function renderDocPdf(
  model: PrintModel,
  opts: { template?: DocTemplate; firm?: FirmProfile | null; save?: boolean } = {},
): Promise<JsPdf> {
  const [{ jsPDF }, autoTableMod, tpl, firmLoaded] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    opts.template ? Promise.resolve(opts.template) : getTemplate(model.kind),
    opts.firm !== undefined ? Promise.resolve(opts.firm) : getCachedFirmProfile(),
  ]);
  const autoTable = (autoTableMod as unknown as { default: (doc: unknown, o: unknown) => void }).default;
  const lastY = (d: JsPdf) => (d as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  const firm = firmLoaded;
  const fs = FONT[tpl.fontScale] ?? 1;
  const accent = hexToRgb(tpl.accent);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const M = 40;
  const contentW = pageW - M * 2;
  const bottomLimit = pageH - 56;

  const saveIfAsked = () => {
    if (!opts.save) return;
    const safe = (model.number || tpl.title || "document").replace(/[\\/:*?"<>|\s]+/g, "-");
    doc.save(`${safe}-${todayIST()}.pdf`);
  };
  if (tpl.style === "vyapar") {
    await drawVyaparDocument(doc, model, tpl, firm, autoTable);
    saveIfAsked();
    return doc;
  }
  const onsite = !!model.onsite;
  if (model.onsite) model = { ...model, ...model.onsite };

  const firmName = tpl.companyName.trim() || firm?.businessName || "";
  const ink = () => doc.setTextColor(33, 37, 41);
  const grey = (n = 90) => doc.setTextColor(n, n, n);
  const font = (style: "normal" | "bold", size: number) => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size * fs);
  };
  /** Start a new page when `need` points won't fit. */
  const ensure = (y: number, need: number) => {
    if (y + need <= bottomLimit) return y;
    doc.addPage();
    return 50;
  };

  // ================= Header =================
  let y = await drawLetterhead(doc, tpl, firm, model.meta, tpl.title || "");

  // ================= Detail panels =================
  const panels = tpl.show.partyPanel ? model.panels.filter((p) => p.rows.length) : [];
  if (panels.length) {
    const gap = 12;
    const w = panels.length === 1 ? contentW : (contentW - gap) / 2;
    const heights = panels.map((p) => {
      font("normal", 9);
      let h = 12 + (p.title ? 14 : 0);
      for (const [, v] of p.rows) h += 15 * Math.max(1, (doc.splitTextToSize(clean(v) || "N/A", w - 120) as string[]).length);
      return h + 2;
    });
    const h = Math.max(...heights);
    y = ensure(y, h);
    panels.forEach((p, i) => {
      const x = M + i * (w + gap);
      doc.setFillColor(246, 247, 249);
      doc.rect(x, y, w, h, "F");
      let py = y + 16;
      if (p.title) {
        font("bold", 8.5);
        grey(110);
        doc.text(clean(p.title).toUpperCase(), x + 10, py);
        py += 14;
      }
      for (const [label, value] of p.rows) {
        font("bold", 9);
        ink();
        doc.text(clean(label), x + 10, py);
        font("normal", 9);
        const lines = doc.splitTextToSize(clean(value) || "N/A", w - 120) as string[];
        doc.text(lines, x + 108, py);
        py += 15 * Math.max(1, lines.length);
      }
    });
    y += h + 16;
  }

  // ================= Addresses =================
  const addresses = tpl.show.addresses ? (model.addresses ?? []).filter((a) => a.lines.length) : [];
  for (let from = 0; from < addresses.length; from += 2) {
    const pair = addresses.slice(from, from + 2);
    const gap = 12;
    const w = pair.length === 1 ? contentW : (contentW - gap) / 2;
    font("normal", 9);
    const wrapped = pair.map((a) => a.lines.flatMap((l) => doc.splitTextToSize(clean(l), w - 20) as string[]));
    const h = 22 + Math.max(...wrapped.map((l) => l.length)) * 12 + (onsite ? 4 : 0);
    y = ensure(y, h);
    pair.forEach((a, i) => {
      const x = M + i * (w + gap);
      if (onsite) {
        doc.setFillColor(246, 247, 249);
        doc.rect(x, y, w, h, "F");
      } else {
        doc.setDrawColor(222, 226, 230);
        doc.setLineWidth(0.75);
        doc.rect(x, y, w, h);
      }
      font("bold", onsite ? 9.5 : 8.5);
      if (onsite) ink();
      else grey(110);
      doc.text(onsite ? clean(a.title) : clean(a.title).toUpperCase(), x + 10, y + 15);
      font("normal", 9);
      ink();
      wrapped[i].forEach((l, j) => doc.text(l, x + 10, y + 29 + j * 12));
    });
    y += h + (from + 2 < addresses.length ? 10 : 16);
  }

  // ================= Item table =================
  const keep = model.columns.map((c) => (c.key === "hsn" ? tpl.show.hsn : c.key === "tax" ? tpl.show.tax : true));
  const cols = model.columns.filter((_, i) => keep[i]);
  const rows = model.rows.map((r) =>
    r
      .filter((_, i) => keep[i])
      .map((cell) => {
        const text = clean(cell);
        // The second line of an item cell is its description; the template may drop it.
        return tpl.show.itemDescription ? text : text.split("\n")[0];
      }),
  );
  const columnStyles: Record<number, { halign?: Align; cellWidth?: number }> = {};
  cols.forEach((c, i) => {
    columnStyles[i] = { halign: c.align ?? "left", ...(c.width ? { cellWidth: c.width } : {}) };
  });
  // Only a column heading carries ₹ in this look, and the built-in font has no glyph for it.
  const rupeeFont = cols.some((c) => c.label.includes("₹")) ? await registerReportFont(doc) : "helvetica";
  autoTable(doc, {
    head: [cols.map((c) => (rupeeFont === "helvetica" ? clean(c.label) : c.label))],
    body: rows,
    startY: ensure(y, 60),
    theme: "grid",
    styles: { fontSize: 9 * fs, cellPadding: 6, lineColor: [222, 226, 230], lineWidth: 0.6, textColor: [33, 37, 41], valign: "middle" },
    headStyles: { fillColor: accent, textColor: [255, 255, 255], fontStyle: "bold", lineColor: [255, 255, 255], lineWidth: 0.8 },
    // The header row's alignment follows each column's, as Onsite's does (Qty / Amount right).
    didParseCell: (data: { section: string; column: { index: number }; cell: { styles: { halign: string; font: string } } }) => {
      if (data.section !== "head") return;
      data.cell.styles.halign = cols[data.column.index]?.align ?? "left";
      if (cols[data.column.index]?.label.includes("₹")) data.cell.styles.font = rupeeFont;
    },
    columnStyles,
    margin: { left: M, right: M, bottom: 56 },
  });
  y = lastY(doc) + 2;

  // ================= Totals (right) + tax summary (left) =================
  const totals = tpl.show.totals ? (model.totals ?? []) : [];
  const summary = tpl.show.taxSummary ? model.taxSummary : undefined;
  if (totals.length || summary) {
    const startY = ensure(y + 10, 90);
    let leftEnd = startY;
    if (summary) {
      autoTable(doc, {
        head: [summary.head.map(clean)],
        body: summary.body.map((r) => r.map(clean)),
        ...(summary.foot ? { foot: [summary.foot.map(clean)] } : {}),
        startY,
        tableWidth: contentW * 0.52,
        theme: "grid",
        styles: { fontSize: 8 * fs, cellPadding: 4, lineColor: [222, 226, 230], lineWidth: 0.5, halign: "right", textColor: [33, 37, 41] },
        headStyles: { fillColor: [246, 247, 249], textColor: [33, 37, 41], fontStyle: "bold", halign: "right" },
        footStyles: { fillColor: [246, 247, 249], textColor: [33, 37, 41], fontStyle: "bold", halign: "right" },
        columnStyles: { 0: { halign: "left" } },
        margin: { left: M, right: M },
      });
      leftEnd = lastY(doc);
    }
    if (totals.length) {
      const tw = 230;
      autoTable(doc, {
        body: totals.map((t) => [clean(t.label), clean(t.value)]),
        startY,
        tableWidth: tw,
        theme: "grid",
        styles: { fontSize: 9 * fs, cellPadding: 6, lineColor: [222, 226, 230], lineWidth: 0.6, textColor: [33, 37, 41] },
        columnStyles: { 0: { halign: "right" }, 1: { halign: "right", cellWidth: 100 } },
        didParseCell: (data: { row: { index: number }; cell: { styles: { fontStyle: string; fillColor?: number[] } } }) => {
          if (totals[data.row.index]?.strong) {
            data.cell.styles.fontStyle = "bold";
            data.cell.styles.fillColor = [246, 247, 249];
          }
        },
        margin: { left: pageW - M - tw, right: M },
      });
      y = Math.max(leftEnd, lastY(doc));
    } else {
      y = leftEnd;
    }
  }
  y += 22;

  // ================= Words + bank =================
  const sigW = 190;
  const sigX = pageW - M - sigW;
  const leftW = sigX - M - 20;
  const blockTop = ensure(y, 60);
  let ly = blockTop;

  if (tpl.show.amountInWords && model.amountForWords != null) {
    font("bold", 9);
    ink();
    doc.text("Total in words", M, ly);
    font("normal", 9);
    const w = doc.splitTextToSize(amountInWords(model.amountForWords), leftW) as string[];
    doc.text(w, M, ly + 13);
    ly += 13 + w.length * 12 + 10;
  }
  if (tpl.show.bank && model.bank?.length) {
    font("bold", 9);
    ink();
    doc.text("Bank Details", M, ly);
    ly += 14;
    for (const [label, value] of model.bank) {
      font("bold", 9);
      doc.text(clean(label), M, ly);
      font("normal", 9);
      doc.text(doc.splitTextToSize(clean(value) || "N/A", leftW - 90) as string[], M + 90, ly);
      ly += 13;
    }
    ly += 8;
  }

  y = ly;

  // ================= Notes + terms =================
  const terms = (model.terms && model.terms.trim()) || tpl.defaultTerms.trim();
  const blocks: [string, string][] = [];
  if (model.notes?.trim()) blocks.push(["Notes", model.notes.trim()]);
  if (tpl.show.terms && terms) blocks.push(["Terms & Conditions", terms]);
  for (const [heading, body] of blocks) {
    y = ensure(y + 4, 40);
    font("bold", 9.5);
    ink();
    doc.text(heading, M, y);
    y += 14;
    font("normal", 9);
    grey(60);
    if (NON_LATIN.test(body)) {
      // KAN-129: jsPDF's built-in fonts only cover Latin, so Hindi/Gujarati terms printed as junk.
      // The browser shapes those scripts properly, so each line is drawn on a canvas and placed as
      // an image instead.
      for (const img of scriptLines(body, contentW, 9 * fs, 13)) {
        y = ensure(y, 12);
        doc.addImage(img.data, "PNG", M, y - 9 * fs * 0.95, img.w, img.h);
        y += 13;
      }
    } else {
      for (const para of clean(body).split("\n")) {
        // "2. Quality & Rejection: Materials must…" — the heading up to the colon prints bold.
        const lead = onsite ? (/^\s*(?:\d+[.)]\s*)?[^:]{3,60}:(?=\s|$)/.exec(para)?.[0] ?? "") : "";
        font("bold", 9);
        const leadW = lead ? doc.getTextWidth(`${lead} `) : 0;
        font("normal", 9);
        const words = para.slice(lead.length).trim().split(/\s+/).filter(Boolean);
        const lines: string[] = [""];
        for (const word of words) {
          const next = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
          const room = contentW - (lines.length === 1 ? leadW : 0);
          if (doc.getTextWidth(next) > room && lines[lines.length - 1]) lines.push(word);
          else lines[lines.length - 1] = next;
        }
        lines.forEach((line, i) => {
          y = ensure(y, 12);
          if (i === 0 && lead) {
            font("bold", 9);
            ink();
            doc.text(lead, M, y);
            font("normal", 9);
            grey(60);
          }
          doc.text(line, M + (i === 0 ? leadW : 0), y);
          y += 12;
        });
      }
    }
    y += 10;
  }

  // ================= Signature, bottom right (after terms, as on Onsite's documents) =================
  if (tpl.show.signature) {
    let sy = ensure(y + 6, 100);
    if (tpl.forFirmLine && firmName) {
      font("normal", 9);
      grey(90);
      doc.text(`For ${clean(firmName)}`, pageW - M, sy, { align: "right" });
      sy += 6;
    }
    const signed = tpl.signatureImage ? await drawImageFit(doc, tpl.signatureImage, sigX + 30, sy, sigW - 30, 64, true) : { w: 0, h: 0 };
    if (tpl.stampImage) await drawStamp(doc, tpl.stampImage, signed.w ? sigX + sigW - signed.w - 35 : sigX - 6, sy);
    const lineY = sy + 70;
    doc.setDrawColor(200, 204, 208);
    doc.setLineWidth(0.8);
    doc.line(sigX, lineY, pageW - M, lineY);
    font("bold", 9);
    ink();
    doc.text(clean(tpl.signatory || "Authorised Signatory"), sigX + sigW / 2, lineY + 13, { align: "center" });
    y = lineY + 28;
  }

  // ================= Footer on every page =================
  const pages = doc.getNumberOfPages();
  const footer = tpl.footerNote.trim() || firm?.footerNote || "";
  const watermark = onsite && tpl.showLogo ? firm?.logoDataUrl || (await getAppLogo()) : null;
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    if (watermark) {
      // The logo large and faint behind the page, as on Onsite's PO.
      const g = doc as unknown as { setGState: (s: unknown) => void; GState: new (o: { opacity: number }) => unknown };
      g.setGState(new g.GState({ opacity: 0.07 }));
      await drawImageFit(doc, watermark, (pageW - 340) / 2, (pageH - 340) / 2 - 20, 340, 340);
      g.setGState(new g.GState({ opacity: 1 }));
    }
    font("normal", 7.5);
    grey(140);
    if (footer) doc.text(doc.splitTextToSize(clean(footer), contentW - 70) as string[], M, pageH - 24);
    if (tpl.show.pageNumbers && pages > 1) doc.text(`Page ${p} of ${pages}`, pageW - M, pageH - 24, { align: "right" });
  }

  saveIfAsked();
  return doc;
}

/** "12-Oct-26", the date format on the client's Onsite documents. */
export function shortDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${m[3]}-${MON[Number(m[2]) - 1]}-${m[1].slice(2)}`;
}

/** Indian-grouped figure with fixed places, "1,600.000". */
export function fig(n: number | null | undefined, places = 2): string {
  return Number(n ?? 0).toLocaleString("en-IN", { minimumFractionDigits: places, maximumFractionDigits: places });
}

/**
 * An HR letter (Templates → Payroll): the shared letterhead with Ref / Date on the right, the
 * heading centred, the employee's "To" block, the subject, the wording, and the signature. Text
 * arrives already filled; `{{placeholders}}` are resolved by the caller (see lib/letters.ts).
 */
export async function renderLetterPdf(
  letter: {
    kind: DocKind;
    subject: string;
    body: string;
    date: string;
    refNo?: string | null;
    /** The "To" block — name, designation, address. Empty for to-whom-it-may-concern letters. */
    to?: string[];
    /** Employee name for the acceptance line on offer / appointment letters. */
    acceptanceBy?: string | null;
    fileName?: string;
  },
  opts: { template?: DocTemplate; firm?: FirmProfile | null; save?: boolean } = {},
): Promise<JsPdf> {
  const [{ jsPDF }, tpl, firm] = await Promise.all([
    import("jspdf"),
    opts.template ? Promise.resolve(opts.template) : getTemplate(letter.kind),
    opts.firm !== undefined ? Promise.resolve(opts.firm) : getCachedFirmProfile(),
  ]);
  const fs = FONT[tpl.fontScale] ?? 1;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const M = 56;
  const contentW = pageW - M * 2;
  const bottomLimit = pageH - 60;
  const firmName = tpl.companyName.trim() || firm?.businessName || "";
  const font = (style: "normal" | "bold", size: number) => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size * fs);
  };
  const ink = () => doc.setTextColor(33, 37, 41);
  const ensure = (y: number, need: number) => {
    if (y + need <= bottomLimit) return y;
    doc.addPage();
    return 56;
  };

  const meta: [string, string][] = [];
  if (letter.refNo?.trim()) meta.push(["Ref No:", letter.refNo.trim()]);
  meta.push(["Date:", letter.date]);
  let y = await drawLetterhead(doc, tpl, firm, meta, "");

  // Heading, centred and underlined.
  const heading = clean(tpl.title || "");
  if (heading) {
    font("bold", 14);
    ink();
    doc.text(heading, pageW / 2, y + 6, { align: "center" });
    const w = doc.getTextWidth(heading);
    doc.setDrawColor(33, 37, 41);
    doc.setLineWidth(0.8);
    doc.line(pageW / 2 - w / 2, y + 9, pageW / 2 + w / 2, y + 9);
    y += 34;
  }

  // To block
  if (tpl.show.partyPanel && letter.to?.length) {
    font("normal", 10.5);
    ink();
    doc.text("To,", M, y);
    y += 15;
    letter.to.forEach((line, i) => {
      font(i === 0 ? "bold" : "normal", 10.5);
      for (const l of doc.splitTextToSize(clean(line), contentW / 1.6) as string[]) {
        doc.text(l, M, y);
        y += 14;
      }
    });
    y += 10;
  }

  // Subject
  if (letter.subject.trim()) {
    y = ensure(y, 20);
    font("bold", 10.5);
    ink();
    const subj = doc.splitTextToSize(`Subject: ${clean(letter.subject)}`, contentW) as string[];
    doc.text(subj, M, y);
    y += 15 * subj.length + 10;
  }

  // Body — paragraphs keep their blank lines; long lines wrap.
  font("normal", 10.5);
  ink();
  const lineH = 15 * fs;
  for (const para of clean(letter.body).split("\n")) {
    if (!para.trim()) {
      y += lineH * 0.6;
      continue;
    }
    for (const l of doc.splitTextToSize(para, contentW) as string[]) {
      y = ensure(y, lineH);
      doc.text(l, M, y);
      y += lineH;
    }
  }

  // Signature, on the left as letters are signed; acceptance on the right where asked for.
  y = ensure(y + 24, 130);
  if (tpl.show.signature) {
    font("normal", 10.5);
    ink();
    doc.text("Yours sincerely,", M, y);
    y += 16;
    if (tpl.forFirmLine && firmName) {
      font("bold", 10.5);
      doc.text(`For ${clean(firmName)}`, M, y);
      y += 6;
    }
    const top = y;
    const signed = tpl.signatureImage ? await drawImageFit(doc, tpl.signatureImage, M, top, 150, 56) : { w: 0, h: 0 };
    // KAN-212: the stamp sits half over the end of the signature, as one is stamped by hand.
    if (tpl.stampImage) await drawStamp(doc, tpl.stampImage, signed.w ? M + signed.w - 35 : M + 100, top - 4);
    const lineY = top + 62;
    doc.setDrawColor(200, 204, 208);
    doc.setLineWidth(0.8);
    doc.line(M, lineY, M + 170, lineY);
    font("bold", 10);
    ink();
    doc.text(clean(tpl.signatory || "Authorised Signatory"), M, lineY + 14);

    if (letter.acceptanceBy) {
      const x = pageW - M - 190;
      doc.line(x, lineY, pageW - M, lineY);
      font("normal", 9.5);
      doc.text("Accepted by", x, lineY + 14);
      font("bold", 10);
      doc.text(clean(letter.acceptanceBy), x, lineY + 28);
      font("normal", 9);
      doc.setTextColor(120, 120, 120);
      doc.text("Signature & date", x, lineY + 41);
    }
    y = lineY + 50;
  }

  const pages = doc.getNumberOfPages();
  const footer = tpl.footerNote.trim() || firm?.footerNote || "";
  for (let pg = 1; pg <= pages; pg++) {
    doc.setPage(pg);
    font("normal", 7.5);
    doc.setTextColor(140, 140, 140);
    if (footer) doc.text(doc.splitTextToSize(clean(footer), contentW - 70) as string[], M, pageH - 26);
    if (tpl.show.pageNumbers && pages > 1) doc.text(`Page ${pg} of ${pages}`, pageW - M, pageH - 26, { align: "right" });
  }

  if (opts.save) {
    const safe = (letter.fileName || tpl.title || "letter").replace(/[\/:*?"<>|\s]+/g, "-");
    doc.save(`${safe}.pdf`);
  }
  return doc;
}

// ============================================================================================
// The "vyapar" style — documents drawn in the look of Vyapar's own print-outs.
// ============================================================================================

/** Vyapar's headings over the party block and the details block, per document. */
const VYAPAR_BLOCK_HEADINGS: Partial<Record<DocKind, [string, string]>> = {
  SALE: ["Bill To", "Invoice Details"],
  PROFORMA: ["Bill To", "Invoice Details"],
  SALE_RETURN: ["Return From", "Credit Note Details"],
  ESTIMATE: ["Estimate For", "Estimate Details"],
  SALE_ORDER: ["Order From", "Order Details"],
  DELIVERY_CHALLAN: ["Delivery Challan For", "Challan Details"],
  PURCHASE: ["Bill From", "Bill Details"],
  PURCHASE_RETURN: ["Return To", "Debit Note Details"],
  PURCHASE_ORDER: ["Order To", "Order Details"],
  EXPENSE: ["Expense For", "Expense Details"],
  WORK_ORDER: ["Order To", "Work Order Details"],
  RFQ: ["Enquiry Details", "RFQ Details"],
};

/** Column headings the way Vyapar words them. Anything else prints as the document names it. */
const VYAPAR_COLUMN_LABEL: Record<string, string> = {
  "s.no.": "#",
  "sr. no.": "#",
  "item name": "Item name",
  "hsn/sac": "HSN/ SAC",
  "hsn code": "HSN/ SAC",
  qty: "Quantity",
  rate: "Price/ Unit",
  tax: "GST",
};

const VYAPAR_GREY: [number, number, number] = [211, 211, 211];

/**
 * A document in Vyapar's look, matched to its report print-outs: the logo on the left with the firm
 * right-aligned beside it over a rule, the title centred and underlined, the party and the
 * document's details side by side under a grey strip, a grey-headed ruled item table, the amounts
 * ruled down the right with the words, bank and tax summary on the left, then terms and
 * "For: <firm>" over the signature. What prints is still the template's call.
 */
async function drawVyaparDocument(
  doc: JsPdf,
  model: PrintModel,
  tpl: DocTemplate,
  firm: FirmProfile | null,
  autoTable: (doc: unknown, o: unknown) => void,
) {
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const fs = FONT[tpl.fontScale] ?? 1;
  const face = await registerReportFont(doc);
  const txt = (s: string | null | undefined) => (face === "Roboto" ? String(s ?? "") : clean(s));
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const M = 40;
  const contentW = pageW - M * 2;
  const bottomLimit = pageH - 52;
  const font = (style: "normal" | "bold", size: number) => {
    doc.setFont(face, style);
    doc.setFontSize(size * fs);
    doc.setTextColor(0);
  };
  const rule = (x1: number, y: number, x2: number, tone = 105, w = 0.7) => {
    doc.setDrawColor(tone);
    doc.setLineWidth(w);
    doc.line(x1, y, x2, y);
  };
  const ensure = (y: number, need: number) => {
    if (y + need <= bottomLimit) return y;
    doc.addPage();
    return 44;
  };
  // Vyapar's grey unless the company picked its own colour in Templates.
  const customAccent = tpl.accent.trim().toLowerCase() !== "#212529";
  const headFill = customAccent ? hexToRgb(tpl.accent) : VYAPAR_GREY;
  const headText: [number, number, number] = customAccent ? [255, 255, 255] : [0, 0, 0];
  const strip = (y: number, h = 17) => {
    doc.setFillColor(headFill[0], headFill[1], headFill[2]);
    doc.rect(M, y, contentW, h, "F");
    doc.setTextColor(headText[0], headText[1], headText[2]);
  };
  const firmName = tpl.companyName.trim() || firm?.businessName || "";

  // ================= Letterhead =================
  const logo = tpl.showLogo ? firm?.logoDataUrl || (await getAppLogo()) : null;
  let y =
    (await drawVyaparLetterhead(
      doc,
      face,
      {
        businessName: firmName,
        address: tpl.companyAddress.trim() || firm?.address,
        phone: tpl.showContact ? firm?.phone : null,
        email: tpl.showContact ? firm?.email : null,
        gstin: tpl.showGstin ? firm?.gstin : null,
        state: tpl.showGstin ? firm?.state : null,
        logoDataUrl: logo,
      },
      { margin: M, top: 34, clean: (c) => txt(c == null ? "" : String(c)) },
    )) + 8;
  if (tpl.headerNote.trim()) {
    font("normal", 8.5);
    doc.setTextColor(90);
    const note = doc.splitTextToSize(txt(tpl.headerNote), contentW) as string[];
    doc.text(note, M, y + 4);
    y += note.length * 11 + 2;
  }

  // ================= Title, centred and underlined =================
  const title = txt(tpl.title || "");
  if (title) {
    font("bold", 17);
    y += 20;
    doc.text(title, pageW / 2, y, { align: "center" });
    const tw = doc.getTextWidth(title);
    rule(pageW / 2 - tw / 2, y + 3.5, pageW / 2 + tw / 2, 0, 1.1);
    y += 18;
  } else {
    y += 10;
  }

  // ================= Party (left) and details (right) under a grey strip =================
  const panels = tpl.show.partyPanel ? model.panels.filter((p) => p.rows.length) : [];
  const [leftHead, rightHead] = VYAPAR_BLOCK_HEADINGS[model.kind] ?? ["Details", "Details"];
  const leftW = contentW * 0.54;
  const rightW = contentW * 0.4;
  const blank = (v: string) => !v.trim() || /^(n\/a|—|-)$/i.test(v.trim());
  type Line = { text: string; bold?: boolean };
  const left: Line[] = [];
  const right: Line[] = [];
  const first = panels[0];
  const isParty = !!first && /party|vendor|customer|supplier/i.test(first.rows[0]?.[0] ?? "");
  font("normal", 9);
  if (first) {
    first.rows.forEach(([label, value], i) => {
      if (blank(value)) return;
      if (isParty && i === 0) {
        (doc.splitTextToSize(txt(value), leftW) as string[]).forEach((t) => left.push({ text: t, bold: true }));
        return;
      }
      // Vyapar's own wording for the party lines; the address prints bare under the name.
      const l = /^address/i.test(label) && isParty ? "" : /^mobile/i.test(label) ? "Contact No.:" : /^gst/i.test(label) ? "GSTIN:" : label;
      (doc.splitTextToSize(txt(`${l} ${value}`.trim()), leftW) as string[]).forEach((t) => left.push({ text: t }));
    });
  }
  for (const [label, value] of [...model.meta, ...(panels[1]?.rows ?? [])]) {
    if (blank(value)) continue;
    (doc.splitTextToSize(txt(`${label} ${value}`), rightW) as string[]).forEach((t) => right.push({ text: t }));
  }
  if (left.length || right.length) {
    y = ensure(y, 30 + Math.max(left.length, right.length) * 12.5);
    strip(y);
    doc.setFont(face, "bold");
    doc.setFontSize(9.5 * fs);
    if (left.length) doc.text(leftHead, M + 4, y + 12);
    if (right.length) doc.text(rightHead, pageW - M - 4, y + 12, { align: "right" });
    y += 17;
    rule(M, y, pageW - M, 85, 0.8);
    let ly = y + 14;
    for (const l of left) {
      font(l.bold ? "bold" : "normal", l.bold ? 10 : 9);
      doc.text(l.text, M + 4, ly);
      ly += 12.5;
    }
    let ry = y + 14;
    for (const r of right) {
      font("normal", 9);
      doc.text(r.text, pageW - M - 4, ry, { align: "right" });
      ry += 12.5;
    }
    y = Math.max(ly, ry) - 4;
    rule(M, y, pageW - M);
    y += 12;
  }

  // ================= Bill To / Ship To =================
  const addresses = tpl.show.addresses ? (model.addresses ?? []).filter((a) => a.lines.length) : [];
  if (addresses.length) {
    const gap = 16;
    const w = addresses.length === 1 ? contentW : (contentW - gap) / 2;
    font("normal", 9);
    const wrapped = addresses.map((a) => a.lines.flatMap((l) => doc.splitTextToSize(txt(l), w - 8) as string[]));
    const h = 16 + Math.max(...wrapped.map((l) => l.length)) * 12;
    y = ensure(y, h);
    addresses.forEach((a, i) => {
      const x = M + i * (w + gap);
      font("bold", 9.5);
      doc.text(txt(a.title), x + 4, y + 8);
      font("normal", 9);
      wrapped[i].forEach((l, j) => doc.text(l, x + 4, y + 21 + j * 12));
    });
    y += h + 4;
    rule(M, y, pageW - M);
    y += 12;
  }

  // ================= Item table: grey head, ruled rows =================
  const keep = model.columns.map((c) => (c.key === "hsn" ? tpl.show.hsn : c.key === "tax" ? tpl.show.tax : true));
  const cols = model.columns.filter((_, i) => keep[i]);
  const rows = model.rows.map((r) =>
    r.filter((_, i) => keep[i]).map((cell) => (tpl.show.itemDescription ? txt(cell) : txt(cell).split("\n")[0])),
  );
  const columnStyles: Record<number, { halign?: Align; cellWidth?: number }> = {};
  cols.forEach((c, i) => {
    columnStyles[i] = { halign: c.align ?? "left", ...(c.width ? { cellWidth: c.width } : {}) };
  });
  type Drawn = { section: string; column: { index: number }; cell: { x: number; y: number; width: number; height: number; styles: { halign: string } } };
  autoTable(doc, {
    head: [cols.map((c) => VYAPAR_COLUMN_LABEL[c.label.trim().toLowerCase()] ?? txt(c.label))],
    body: rows,
    startY: ensure(y, 60),
    theme: "plain",
    styles: { font: face, fontSize: 9 * fs, cellPadding: { top: 5, bottom: 5, left: 4, right: 4 }, textColor: [0, 0, 0], valign: "middle" },
    headStyles: { fillColor: headFill, textColor: headText, fontStyle: "bold" },
    didParseCell: (data: Drawn) => {
      if (data.section === "head") data.cell.styles.halign = cols[data.column.index]?.align ?? "left";
    },
    didDrawCell: (data: Drawn) => {
      const yy = data.cell.y + data.cell.height;
      if (data.section === "head") rule(data.cell.x, yy, data.cell.x + data.cell.width, 85, 0.8);
      else rule(data.cell.x, yy, data.cell.x + data.cell.width);
    },
    columnStyles,
    margin: { left: M, right: M, top: 44, bottom: 52 },
  });
  y = lastY() + 14;

  // ================= Amounts (right) · words, bank and tax summary (left) =================
  const totals = tpl.show.totals ? (model.totals ?? []) : [];
  const summary = tpl.show.taxSummary ? model.taxSummary : undefined;
  const amountsW = 215;
  const sideW = contentW - amountsW - 22;
  const words = tpl.show.amountInWords && model.amountForWords != null ? amountInWords(model.amountForWords) : "";
  const bank = tpl.show.bank ? (model.bank ?? []) : [];
  if (totals.length || summary || words || bank.length) {
    const top = ensure(y, Math.min(240, 24 + totals.length * 17));
    let ry = top;
    if (totals.length) {
      const x0 = pageW - M - amountsW;
      font("bold", 9.5);
      doc.text("Amounts", x0 + 4, ry + 9);
      ry += 14;
      rule(x0, ry, pageW - M, 85, 0.8);
      for (const t of totals) {
        if (t.strong) {
          doc.setFillColor(headFill[0], headFill[1], headFill[2]);
          doc.rect(x0, ry, amountsW, 17, "F");
        }
        font(t.strong ? "bold" : "normal", 9);
        if (t.strong) doc.setTextColor(headText[0], headText[1], headText[2]);
        doc.text(txt(t.label), x0 + 4, ry + 12);
        doc.text(txt(t.value), pageW - M - 4, ry + 12, { align: "right" });
        ry += 17;
        rule(x0, ry, pageW - M);
      }
    }
    let ly = top;
    if (words) {
      font("bold", 9.5);
      doc.text("Amount In Words", M + 4, ly + 9);
      font("normal", 9);
      const w = doc.splitTextToSize(words, sideW) as string[];
      doc.text(w, M + 4, ly + 23);
      ly += 23 + w.length * 12 + 4;
    }
    if (bank.length) {
      font("bold", 9.5);
      doc.text("Pay To", M + 4, ly + 9);
      ly += 23;
      for (const [label, value] of bank) {
        font("normal", 9);
        const v = doc.splitTextToSize(txt(`${label}: ${value}`), sideW) as string[];
        doc.text(v, M + 4, ly);
        ly += v.length * 12.5;
      }
      ly += 4;
    }
    if (summary) {
      autoTable(doc, {
        head: [summary.head.map(txt)],
        body: summary.body.map((r) => r.map(txt)),
        ...(summary.foot ? { foot: [summary.foot.map(txt)] } : {}),
        startY: ly + 4,
        tableWidth: sideW,
        theme: "plain",
        styles: { font: face, fontSize: 8 * fs, cellPadding: 3.5, halign: "right", textColor: [0, 0, 0] },
        headStyles: { fillColor: VYAPAR_GREY, textColor: [0, 0, 0], fontStyle: "bold", halign: "right" },
        footStyles: { fillColor: VYAPAR_GREY, textColor: [0, 0, 0], fontStyle: "bold", halign: "right" },
        columnStyles: { 0: { halign: "left" } },
        didDrawCell: (data: Drawn) => rule(data.cell.x, data.cell.y + data.cell.height, data.cell.x + data.cell.width),
        margin: { left: M, right: M },
      });
      ly = lastY() + 6;
    }
    y = Math.max(ly, ry) + 14;
  }

  // ================= Description + terms, full width =================
  const terms = (model.terms && model.terms.trim()) || tpl.defaultTerms.trim();
  const blocks: [string, string][] = [];
  if (model.notes?.trim()) blocks.push(["Description", model.notes.trim()]);
  if (tpl.show.terms && terms) blocks.push(["Terms And Conditions", terms]);
  for (const [heading, body] of blocks) {
    y = ensure(y, 40);
    font("bold", 9.5);
    doc.text(heading, M + 4, y);
    y += 14;
    font("normal", 9);
    if (NON_LATIN.test(body)) {
      // Hindi / Gujarati wording is shaped by the browser and placed line by line as images.
      for (const img of scriptLines(body, contentW - 8, 9 * fs, 13)) {
        y = ensure(y, 12);
        doc.addImage(img.data, "PNG", M + 4, y - 9 * fs * 0.95, img.w, img.h);
        y += 13;
      }
    } else {
      for (const line of doc.splitTextToSize(txt(body), contentW - 8) as string[]) {
        y = ensure(y, 12);
        doc.text(line, M + 4, y);
        y += 12;
      }
    }
    y += 10;
  }

  // ================= "For: <firm>" over the signature, bottom right =================
  if (tpl.show.signature) {
    const sigW = 190;
    const sigX = pageW - M - sigW;
    let sy = ensure(y + 6, 104);
    if (firmName) {
      font("normal", 9);
      doc.text(`For: ${txt(firmName)}`, pageW - M - 4, sy, { align: "right" });
      sy += 6;
    }
    const signed = tpl.signatureImage ? await drawImageFit(doc, tpl.signatureImage, sigX + 30, sy, sigW - 30, 64, true) : { w: 0, h: 0 };
    if (tpl.stampImage) await drawStamp(doc, tpl.stampImage, signed.w ? sigX + sigW - signed.w - 35 : sigX - 6, sy);
    const lineY = sy + 70;
    font("bold", 9);
    doc.text(txt(tpl.signatory || "Authorized Signatory"), pageW - M - 4, lineY + 2, { align: "right" });
  }

  // ================= Footer on every page =================
  const pages = doc.getNumberOfPages();
  const footer = tpl.footerNote.trim() || firm?.footerNote || "";
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont(face, "normal");
    doc.setFontSize(7.5 * fs);
    doc.setTextColor(120);
    if (footer) doc.text(doc.splitTextToSize(txt(footer), contentW - 70) as string[], M, pageH - 24);
    if (tpl.show.pageNumbers && pages > 1) doc.text(`Page ${p} of ${pages}`, pageW - M, pageH - 24, { align: "right" });
  }
}
