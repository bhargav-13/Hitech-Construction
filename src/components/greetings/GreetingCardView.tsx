"use client";

import { Download } from "lucide-react";

/** The ready-made backgrounds a greeting card can use (PLAN-celebrations-and-greetings.md). */
export const DESIGNS: Record<string, { label: string; bg: string; ink: string; accent: string; deco: string[] }> = {
  CONFETTI: { label: "Confetti", bg: "linear-gradient(135deg,#fdf2f8 0%,#e0f2fe 100%)", ink: "#1f2937", accent: "#db2777", deco: ["🎉", "🎊", "✨"] },
  BALLOONS: { label: "Balloons", bg: "linear-gradient(160deg,#fff7ed 0%,#fce7f3 60%,#ede9fe 100%)", ink: "#1f2937", accent: "#7c3aed", deco: ["🎈", "🎂", "🎈"] },
  DIYA: { label: "Diya", bg: "linear-gradient(160deg,#431407 0%,#9a3412 55%,#f59e0b 100%)", ink: "#fff7ed", accent: "#fde68a", deco: ["🪔", "✨", "🪔"] },
  FLORAL: { label: "Floral", bg: "linear-gradient(135deg,#f0fdf4 0%,#fdf2f8 100%)", ink: "#14532d", accent: "#be185d", deco: ["🌸", "🌼", "🌺"] },
  GOLD: { label: "Gold", bg: "linear-gradient(135deg,#1c1917 0%,#44403c 100%)", ink: "#fefce8", accent: "#facc15", deco: ["🏆", "⭐", "✨"] },
  PLAIN: { label: "Plain", bg: "#ffffff", ink: "#111827", accent: "#0891b2", deco: [] },
};

export interface CardContent {
  title: string;
  message: string;
  signedBy?: string | null;
  design: string;
  image?: string | null;
}

/** A greeting card as people see it — in the editor's preview, the pop-up and My Greetings. */
/** `compact` for small thumbnails: smaller type, a clipped message, no bottom decoration. */
export function GreetingCardView({ card, className = "", compact = false }: { card: CardContent; className?: string; compact?: boolean }) {
  const d = DESIGNS[card.design] ?? DESIGNS.CONFETTI;
  const withImage = !!card.image;
  return (
    <div
      className={`relative flex aspect-[4/3] w-full flex-col items-center justify-center overflow-hidden rounded-2xl ${compact ? "p-4" : "p-6"} text-center shadow-md ${className}`}
      style={{
        background: withImage ? `center / cover no-repeat url(${card.image})` : d.bg,
        color: withImage ? "#ffffff" : d.ink,
      }}
    >
      {withImage && <div className="absolute inset-0 bg-black/40" />}
      {!withImage && d.deco.length > 0 && (
        <>
          <span className={`pointer-events-none absolute left-3 top-2 opacity-80 ${compact ? "text-lg" : "text-3xl"}`}>{d.deco[0]}</span>
          <span className={`pointer-events-none absolute right-3 top-2 opacity-80 ${compact ? "text-lg" : "text-3xl"}`}>{d.deco[2]}</span>
          {!compact && <span className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 text-2xl opacity-70">{d.deco[1]}</span>}
        </>
      )}
      <div className="relative z-10 max-w-[90%]">
        <h3 className={compact ? "line-clamp-2 text-sm font-bold leading-snug" : "text-xl font-bold leading-snug sm:text-2xl"} style={{ color: withImage ? "#ffffff" : d.accent }}>{card.title || "Title"}</h3>
        <p className={compact ? "mt-1.5 line-clamp-3 text-xs leading-snug" : "mt-3 whitespace-pre-line text-sm leading-relaxed sm:text-base"}>{card.message || "Your message"}</p>
        {card.signedBy && <p className={compact ? "mt-1.5 truncate text-[11px] italic opacity-90" : "mt-4 text-sm font-medium italic opacity-90"}>— {card.signedBy}</p>}
      </div>
    </div>
  );
}

/** Draws the card onto a canvas and downloads it as a PNG — no extra library needed. */
export async function downloadCard(card: CardContent, fileName = "greeting.png") {
  const W = 1200, H = 900;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const d = DESIGNS[card.design] ?? DESIGNS.CONFETTI;
  let ink = d.ink, accent = d.accent;
  if (card.image) {
    const img = await loadImage(card.image).catch(() => null);
    if (img) {
      const s = Math.max(W / img.width, H / img.height);
      ctx.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
      ctx.fillStyle = "rgba(0,0,0,0.4)";
      ctx.fillRect(0, 0, W, H);
      ink = accent = "#ffffff";
    }
  } else {
    const colors = [...d.bg.matchAll(/#[0-9a-f]{6}/gi)].map((m) => m[0]);
    if (colors.length > 1) {
      const g = ctx.createLinearGradient(0, 0, W, H);
      colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
      ctx.fillStyle = g;
    } else ctx.fillStyle = colors[0] ?? "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.font = "84px serif";
    ctx.textAlign = "center";
    if (d.deco[0]) ctx.fillText(d.deco[0], 90, 120);
    if (d.deco[2]) ctx.fillText(d.deco[2], W - 90, 120);
    if (d.deco[1]) ctx.fillText(d.deco[1], W / 2, H - 50);
  }
  ctx.textAlign = "center";
  ctx.fillStyle = accent;
  ctx.font = "bold 60px system-ui, sans-serif";
  const titleLines = wrap(ctx, card.title, W - 200);
  ctx.fillStyle = ink;
  ctx.font = "38px system-ui, sans-serif";
  const msgLines = card.message.split("\n").flatMap((l) => wrap(ctx, l, W - 220));
  const total = titleLines.length * 72 + 40 + msgLines.length * 52 + (card.signedBy ? 90 : 0);
  let y = (H - total) / 2 + 50;
  ctx.fillStyle = accent;
  ctx.font = "bold 60px system-ui, sans-serif";
  for (const l of titleLines) { ctx.fillText(l, W / 2, y); y += 72; }
  y += 40;
  ctx.fillStyle = ink;
  ctx.font = "38px system-ui, sans-serif";
  for (const l of msgLines) { ctx.fillText(l, W / 2, y); y += 52; }
  if (card.signedBy) {
    ctx.font = "italic 36px system-ui, sans-serif";
    ctx.fillText(`— ${card.signedBy}`, W / 2, y + 50);
  }
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = fileName;
  a.click();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > max && line) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export function DownloadCardButton({ card, fileName }: { card: CardContent; fileName?: string }) {
  return (
    <button
      type="button"
      onClick={() => void downloadCard(card, fileName)}
      className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
    >
      <Download size={14} /> Download as image
    </button>
  );
}
