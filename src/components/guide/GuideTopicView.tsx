"use client";

import Link from "next/link";
import { ArrowRight, Lightbulb, UserRound } from "lucide-react";
import { useLanguage } from "@/lib/i18n/language";
import type { GuideTopic } from "@/lib/guide/topics";
import shots from "@/lib/guide/shots.json";

type Shot = { width: number; height: number; en: [number, number][]; hi: [number, number][] };
const SHOTS = shots as unknown as Record<string, Shot | undefined>;

const WORDS = {
  who: { en: "Who does this", hi: "यह कौन करता है" },
  steps: { en: "Step by step", hi: "एक-एक करके" },
  flow: { en: "Who does what, in order", hi: "कौन क्या करता है, क्रम से" },
  tip: { en: "Good to know", hi: "काम की बात" },
  open: { en: "Open this screen", hi: "यह स्क्रीन खोलें" },
};

/** One guide topic: what it is, who does it, the flow, the marked-up screen and the steps. */
export function GuideTopicView({ topic, compact = false, onNavigate }: { topic: GuideTopic; compact?: boolean; onNavigate?: () => void }) {
  const lang = useLanguage((s) => s.lang);
  return (
    <article data-no-i18n key={topic.key} className="animate-fade-in space-y-6">
      <header>
        <h2 className={`font-semibold text-gray-900 ${compact ? "text-lg" : "text-2xl tracking-tight"}`}>{topic.title[lang]}</h2>
        <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-gray-600">{topic.summary[lang]}</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Link
            href={topic.href}
            onClick={onNavigate}
            className="group inline-flex items-center gap-1.5 rounded-lg bg-brand-accent px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-accent-strong"
          >
            {WORDS.open[lang]} <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
          </Link>
          <span className="inline-flex items-center gap-1.5 text-xs text-gray-500">
            <UserRound size={14} className="text-gray-400" /> {WORDS.who[lang]}: <span className="font-medium text-gray-700">{topic.who[lang]}</span>
          </span>
        </div>
      </header>

      {topic.flow && <Flow topic={topic} compact={compact} />}
      <Screenshot topic={topic} compact={compact} />

      <section>
        <h3 className="text-sm font-semibold text-gray-900">{WORDS.steps[lang]}</h3>
        <ol className="mt-3">
          {topic.steps.map((step, i) => (
            <li key={i} className="relative flex gap-3 pb-4 last:pb-0">
              {i < topic.steps.length - 1 && <span aria-hidden className="absolute top-7 bottom-0 left-[13px] w-px bg-cyan-100" />}
              <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-cyan-50 text-xs font-semibold text-brand-accent">{i + 1}</span>
              <span className="max-w-3xl pt-1 text-sm leading-relaxed text-gray-700">{step[lang]}</span>
            </li>
          ))}
        </ol>
      </section>

      {topic.tips && (
        <section className="rounded-lg bg-amber-50 px-4 py-3">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-amber-900">
            <Lightbulb size={15} /> {WORDS.tip[lang]}
          </h3>
          <ul className="mt-1 space-y-1">
            {topic.tips.map((tip, i) => (
              <li key={i} className="max-w-3xl text-sm leading-relaxed text-amber-900/85">
                {tip[lang]}
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

/** Work handed from one person to the next. A dot travels the line to show which way it goes. */
function Flow({ topic, compact }: { topic: GuideTopic; compact: boolean }) {
  const lang = useLanguage((s) => s.lang);
  const flow = topic.flow ?? [];
  return (
    <section>
      <h3 className="text-sm font-semibold text-gray-900">{WORDS.flow[lang]}</h3>
      <ol className={`mt-3 grid gap-x-3 gap-y-0 ${compact ? "" : "lg:auto-cols-fr lg:grid-flow-col"}`}>
        {flow.map((f, i) => (
          <li
            key={i}
            className={`relative flex gap-3 pb-4 last:pb-0 ${compact ? "" : "lg:block lg:pb-0"}`}
          >
            {i < flow.length - 1 && (
              <>
                {/* Down the side when stacked, across the top when there is room for a row. */}
                <span aria-hidden className={`absolute top-8 bottom-0 left-[15px] w-0.5 bg-slate-200 ${compact ? "" : "lg:hidden"}`} />
                {!compact && (
                  <span aria-hidden className="absolute top-[15px] right-0 left-10 hidden h-0.5 bg-slate-200 lg:block">
                    <span className="guide-dot absolute -top-[3px] h-2 w-2 rounded-full bg-amber-500" style={{ animationDelay: `${i * 0.7}s` }} />
                  </span>
                )}
              </>
            )}
            <span className="relative flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-navy text-xs font-semibold text-white">{i + 1}</span>
            <div className={compact ? "pt-1" : "pt-1 lg:pt-2 lg:pr-3"}>
              <div className="text-sm font-semibold text-gray-900">{f.who[lang]}</div>
              <div className="mt-0.5 text-xs leading-relaxed text-gray-500">{f.does[lang]}</div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The real screen, with numbered marks on the buttons that matter and a key below. */
function Screenshot({ topic, compact }: { topic: GuideTopic; compact: boolean }) {
  const lang = useLanguage((s) => s.lang);
  const shot = SHOTS[topic.key];
  if (!shot) return null;
  return (
    <figure>
      <div className="relative overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/guide/${topic.key}-${lang}.webp`}
          alt={topic.title[lang]}
          width={shot.width}
          height={shot.height}
          loading="lazy"
          className="block h-auto w-full"
        />
        {shot[lang].map(([x, y], i) => (
          <span
            key={i}
            aria-hidden
            style={{ left: `${x}%`, top: `${y}%` }}
            className={`absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-amber-500 font-bold text-white shadow-md ring-2 ring-white ${
              compact ? "h-5 w-5 text-[10px]" : "h-6 w-6 text-xs"
            }`}
          >
            {i + 1}
          </span>
        ))}
      </div>
      <figcaption className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1.5">
        {topic.marks.slice(0, shot[lang].length).map((m, i) => (
          <span key={i} className="inline-flex items-center gap-1.5 text-xs text-gray-600">
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-[9px] font-bold text-white">{i + 1}</span>
            {m[lang]}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
