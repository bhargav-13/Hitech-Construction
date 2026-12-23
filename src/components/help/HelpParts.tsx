"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Boxes,
  Building2,
  CheckSquare,
  CirclePlay,
  ClipboardCheck,
  Clapperboard,
  FileText,
  Library,
  Package,
  ScrollText,
  Truck,
  Gavel,
  Settings,
  ShoppingCart,
  Users,
  Wallet,
} from "lucide-react";
import type { HelpTutorial } from "@/lib/helpContent";
import { HELP_LANGUAGES, tutorialHref, type HelpLanguage } from "@/lib/helpApi";

/** One icon per Help topic, for the module tiles and the tutorial page heading. */
export const TOPIC_ICONS: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  overview: Clapperboard,
  tender: Gavel,
  project: Building2,
  taskopad: CheckSquare,
  vyapar: Wallet,
  procurement: ShoppingCart,
  payroll: Users,
  warehouse: Boxes,
  approvals: ClipboardCheck,
  settings: Settings,
  asset: Package,
  equipment: Truck,
  audit: ScrollText,
  library: Library,
  templates: FileText,
};

/** "3:20" from seconds. */
export function formatDuration(sec: number): string {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * The clip's length, read from the file's own header (a few KB, not the video). Null until known,
 * and for links that aren't a plain video file.
 */
export function useVideoDuration(url: string): number | null {
  const [sec, setSec] = useState<number | null>(null);
  useEffect(() => {
    if (!url || !/\.(mp4|webm|mov)(\?|$)/i.test(url)) return;
    const v = document.createElement("video");
    v.preload = "metadata";
    const done = () => Number.isFinite(v.duration) && setSec(v.duration);
    v.addEventListener("loadedmetadata", done);
    v.src = url;
    return () => {
      v.removeEventListener("loadedmetadata", done);
      v.removeAttribute("src");
      v.load();
    };
  }, [url]);
  return sec;
}

const RESULT_STYLE: Record<string, string> = {
  PASSED: "bg-emerald-500 text-white",
  FAILED: "bg-rose-500 text-white",
  NEEDS_FIX: "bg-amber-400 text-slate-900",
};
const RESULT_LABEL: Record<string, string> = { PASSED: "Passed", FAILED: "Failed", NEEDS_FIX: "Needs fix" };
const LANG_LABEL: Record<string, string> = { gu: "ગુજરાતી", hi: "हिन्दी" };

/**
 * A Video Tutorials card: the clip's still under a branded title panel, a play button, and the
 * title below — the shape of a help-centre grid, in our own colours. `actions` is the editor's ⋯
 * menu, drawn over the top-right corner.
 */
export function TutorialCard({ t, actions }: { t: HelpTutorial; actions?: React.ReactNode }) {
  const measured = useVideoDuration(t.durationSec ? "" : t.video);
  const sec = t.durationSec ?? measured;
  const Icon = TOPIC_ICONS[t.topicKey] ?? CirclePlay;
  const testing = t.kind === "TESTING";
  return (
    <div className={`group relative ${t.hidden ? "opacity-60" : ""}`}>
      <Link
        href={tutorialHref(t)}
        className="block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-accent"
      >
        <div className="relative aspect-video overflow-hidden rounded-xl border border-gray-200 bg-gradient-to-br from-slate-900 via-[#0b2a4a] to-cyan-800 shadow-sm transition-all duration-200 group-hover:-translate-y-0.5 group-hover:shadow-lg">
          {t.thumb && (
            // eslint-disable-next-line @next/next/no-img-element -- a plain still, sized by its box
            <img
              src={t.thumb}
              alt=""
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover object-right-top opacity-90 transition-transform duration-300 group-hover:scale-[1.03]"
            />
          )}
          {/* The stills carry the clip's own subtitles along the bottom: shade them out. */}
          <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-slate-900/90 to-transparent" />
          {/* Left panel carries the title, so the still's own captions never compete with it. */}
          <div className="absolute inset-y-0 left-0 flex w-[62%] flex-col justify-between bg-[linear-gradient(90deg,#0f172a_0%,#0f172a_72%,transparent_100%)] p-3 pr-8">
            <span className="flex flex-wrap gap-1">
              <span
                className={`w-fit rounded-full px-2 py-0.5 text-[9px] font-semibold tracking-wider uppercase ${
                  testing ? "bg-violet-500/25 text-violet-200" : "bg-cyan-500/20 text-cyan-200"
                }`}
              >
                {testing ? "Testing video" : "Tutorial video"}
              </span>
              {t.hidden && <span className="w-fit rounded-full bg-white/15 px-2 py-0.5 text-[9px] font-semibold tracking-wider text-white uppercase">Hidden</span>}
            </span>
            <div>
              <Icon size={18} className="mb-1 text-cyan-300" />
              <div className="line-clamp-2 text-sm leading-tight font-bold text-white">{t.title}</div>
              <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-slate-300">{t.subtitle}</div>
            </div>
          </div>
          <span className="absolute top-1/2 left-[78%] flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-slate-900 shadow-md transition-transform duration-200 group-hover:scale-110">
            <CirclePlay size={22} />
          </span>
          <span className="absolute right-2 bottom-2 flex gap-1">
            {t.language && LANG_LABEL[t.language] && (
              <span className="rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-white" title="English subtitles">{LANG_LABEL[t.language]} · EN subs</span>
            )}
            {testing && t.testResult && (
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${RESULT_STYLE[t.testResult]}`}>{RESULT_LABEL[t.testResult]}</span>
            )}
            {sec != null && (
              <span className="rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-white tabular-nums">{formatDuration(sec)}</span>
            )}
          </span>
        </div>
        <div className="mt-2 px-0.5 text-center text-sm font-medium text-gray-700 group-hover:text-brand-accent">{t.title}</div>
      </Link>
      {actions && <div className="absolute top-2 right-2">{actions}</div>}
    </div>
  );
}

/** YouTube / Vimeo links embed; any other link plays as a video file. */
export function HelpVideo({ url, title, poster, autoPlay = false }: { url?: string | null; title: string; poster?: string; autoPlay?: boolean }) {
  if (!url) {
    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center rounded-xl border border-dashed border-gray-300 bg-gray-50 text-gray-400">
        <CirclePlay size={28} />
        <span className="mt-2 text-sm">Video coming soon</span>
      </div>
    );
  }
  const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{6,})/);
  const vimeo = url.match(/vimeo\.com\/(\d+)/);
  const embed = yt ? `https://www.youtube.com/embed/${yt[1]}` : vimeo ? `https://player.vimeo.com/video/${vimeo[1]}` : null;
  return embed ? (
    <iframe src={embed} title={title} className="aspect-video w-full rounded-xl" allowFullScreen />
  ) : (
    <video key={url} src={url} poster={poster} controls autoPlay={autoPlay} preload="metadata" className="aspect-video w-full rounded-xl bg-black" />
  );
}

/** English / ગુજરાતી / हिन्दी. Gujarati and Hindi videos keep English subtitles on screen. */
export function LanguageSwitch({ value, onChange, dark = false }: { value: HelpLanguage; onChange: (l: HelpLanguage) => void; dark?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Video language" className={`inline-flex rounded-lg p-0.5 text-sm ${dark ? "bg-white/10" : "bg-gray-100"}`}>
      {HELP_LANGUAGES.map((l) => {
        const on = l.key === value;
        return (
          <button
            key={l.key}
            type="button"
            role="radio"
            aria-checked={on}
            title={l.note}
            onClick={() => onChange(l.key)}
            className={`rounded-md px-3 py-1 font-medium transition ${
              on ? (dark ? "bg-white text-slate-900" : "bg-white text-gray-900 shadow-sm") : dark ? "text-white/80 hover:text-white" : "text-gray-500 hover:text-gray-800"
            }`}
          >
            {l.label}
          </button>
        );
      })}
    </div>
  );
}
