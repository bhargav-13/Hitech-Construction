"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowRight, ChevronLeft, ChevronRight, CirclePlay, Lightbulb, ListChecks, ListVideo, Pencil, Plus } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { formatDuration, HelpVideo, LanguageSwitch, TOPIC_ICONS, TutorialCard } from "@/components/help/HelpParts";
import { TutorialDrawer } from "@/components/help/HelpAdmin";
import { HELP_TOPICS } from "@/lib/helpContent";
import { pickLanguage, tutorialHref, useCanEditHelp, useHelpLanguage, useHelpTutorials, type ApiTutorial } from "@/lib/helpApi";

/**
 * One Help Center tutorial: the video, with the module's concept beside it (summary, key ideas,
 * Open module), its step-by-step how-tos below, then the other tutorials. /help/overview is the
 * full ERP walkthrough, whose side panel lists every module instead. A module with several videos
 * lists them under the player; ?v=<id> picks one.
 */
export default function HelpTopicPage() {
  // useSearchParams needs a Suspense boundary above it.
  return (
    <Suspense fallback={null}>
      <HelpTopic />
    </Suspense>
  );
}

function HelpTopic() {
  const { topic: key } = useParams<{ topic: string }>();
  const v = useSearchParams().get("v");
  const { tutorials, loading, fallback, reload } = useHelpTutorials();
  const canEdit = useCanEditHelp() && !fallback;
  const [editing, setEditing] = useState<ApiTutorial | "new" | null>(null);

  const [lang, setLang] = useHelpLanguage();
  const full = tutorials ?? [];
  const all = pickLanguage(full, lang);
  const videos = all.filter((t) => t.topicKey === key);
  // ?v= may name another language's version of a lesson: show that lesson in the chosen language.
  const asked = v != null ? full.find((t) => String(t.id) === v) : undefined;
  const tutorial = (asked && videos.find((t) => t.title === asked.title)) ?? videos[0];
  const topic = HELP_TOPICS.find((t) => t.key === key);
  const Icon = TOPIC_ICONS[key] ?? CirclePlay;

  if (!topic && key !== "overview") {
    return (
      <AppShell title="Help">
        <BackToHelp />
        <div className="mt-6 rounded-xl border border-dashed border-gray-300 bg-white px-4 py-12 text-center">
          <div className="text-base font-semibold text-gray-700">This help topic doesn’t exist</div>
          <p className="mt-1 text-sm text-gray-400">It may have been renamed. Pick one from the Help Center.</p>
        </div>
      </AppShell>
    );
  }

  const title = topic?.module ?? "Complete ERP overview";
  const more = all.filter((t) => t.topicKey !== key);
  const idx = tutorial ? all.findIndex((t) => t.key === tutorial.key) : -1;
  const prev = idx > 0 ? all[idx - 1] : null;
  const next = idx >= 0 && idx < all.length - 1 ? all[idx + 1] : null;

  return (
    <AppShell title="Help">
      <div className="animate-fade-in space-y-6 pb-8">
        <nav className="flex items-center gap-1.5 text-xs text-gray-500">
          <Link href="/help" className="hover:text-brand-accent">
            Help Center
          </Link>
          <ChevronRight size={12} className="text-gray-300" />
          <span className="text-gray-700">{title}</span>
        </nav>

        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-50 text-brand-accent">
              <Icon size={22} />
            </span>
            <div>
              <h1 className="text-xl font-semibold text-gray-800">{title}</h1>
              <p className="text-sm text-gray-500">{topic?.tagline ?? "Every module in one walkthrough"}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
          <LanguageSwitch value={lang} onChange={setLang} />
          {canEdit && (
            <>
              {tutorial?.api && (
                <button
                  onClick={() => setEditing(tutorial.api!)}
                  className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:border-brand-accent hover:text-brand-accent"
                >
                  <Pencil size={14} /> Edit video
                </button>
              )}
              <button
                onClick={() => setEditing("new")}
                className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:border-brand-accent hover:text-brand-accent"
              >
                <Plus size={14} /> Add video
              </button>
            </>
          )}
          {topic && (
            <Link
              href={topic.href}
              className="flex items-center gap-1.5 rounded-lg bg-brand-accent px-3.5 py-2 text-sm font-semibold text-white hover:opacity-90"
            >
              Open {topic.module.replace(/ \(.*\)$/, "")} <ArrowRight size={14} />
            </Link>
          )}
          </div>
        </header>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-3">
            {loading ? (
              <div className="aspect-video w-full animate-pulse rounded-xl bg-gray-100" />
            ) : (
              <HelpVideo key={tutorial?.key} url={tutorial?.video} title={tutorial?.title ?? title} poster={tutorial?.thumb || undefined} />
            )}
            <div className="flex items-center justify-between gap-2 text-sm">
              {prev ? (
                <Link href={tutorialHref(prev)} className="flex items-center gap-1 text-gray-500 hover:text-brand-accent">
                  <ChevronLeft size={15} /> {prev.title}
                </Link>
              ) : (
                <span />
              )}
              {next && (
                <Link href={tutorialHref(next)} className="flex items-center gap-1 text-gray-500 hover:text-brand-accent">
                  {next.title} <ChevronRight size={15} />
                </Link>
              )}
            </div>
            {videos.length > 1 && (
              <div className="rounded-xl border border-gray-200 bg-white p-3">
                <h2 className="mb-2 flex items-center gap-2 px-1 text-[11px] font-semibold tracking-wide text-gray-400 uppercase">
                  <ListVideo size={13} /> Videos in this module · {videos.length}
                </h2>
                <ul className="space-y-0.5">
                  {videos.map((t, n) => {
                    const on = t.key === tutorial?.key;
                    return (
                      <li key={t.key}>
                        <Link
                          href={tutorialHref(t)}
                          aria-current={on ? "true" : undefined}
                          className={`flex items-center gap-3 rounded-lg px-2 py-2 text-sm ${on ? "bg-cyan-50 text-brand-accent" : "text-gray-700 hover:bg-gray-50"}`}
                        >
                          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${on ? "bg-brand-accent text-white" : "bg-gray-100 text-gray-500"}`}>
                            {n + 1}
                          </span>
                          <span className="min-w-0 flex-1 truncate font-medium">{t.title}</span>
                          {t.kind === "TESTING" && <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">Testing</span>}
                          {t.hidden && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-500">Hidden</span>}
                          {t.durationSec ? <span className="text-xs text-gray-400 tabular-nums">{formatDuration(t.durationSec)}</span> : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>

          {/* Concept panel */}
          <aside className="h-fit rounded-xl border border-gray-200 bg-white p-5">
            {topic ? (
              <>
                <h2 className="flex items-center gap-2 text-[11px] font-semibold tracking-wide text-gray-400 uppercase">
                  <Lightbulb size={13} /> The concept
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-gray-700">{topic.summary}</p>
                <ul className="mt-4 space-y-2.5">
                  {topic.concepts.map((c) => (
                    <li key={c} className="flex gap-2.5 text-sm leading-relaxed text-gray-600">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-accent" />
                      {c}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                <h2 className="text-[11px] font-semibold tracking-wide text-gray-400 uppercase">In this walkthrough</h2>
                <p className="mt-2 text-sm text-gray-600">
                  Every module in about seven minutes. Open a module to see its own clip, key ideas and how-tos.
                </p>
                <ul className="mt-3 space-y-1">
                  {HELP_TOPICS.map((t) => {
                    const TIcon = TOPIC_ICONS[t.key];
                    return (
                      <li key={t.key}>
                        <Link href={`/help/${t.key}`} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm text-gray-700 hover:bg-cyan-50 hover:text-brand-accent">
                          {TIcon && <TIcon size={15} className="text-gray-400" />}
                          {t.module}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </aside>
        </div>

        {/* How-tos */}
        {topic && topic.howTo.length > 0 && (
          <section className="rounded-xl border border-gray-200 bg-white p-5">
            <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-gray-800">
              <ListChecks size={17} className="text-brand-accent" /> How to
            </h2>
            <div className="divide-y divide-gray-100">
              {topic.howTo.map((h, i) => (
                <details key={h.q} open={i === 0} className="group py-2">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-1.5 text-sm font-medium text-gray-800 hover:text-brand-accent">
                    {h.q}
                    <ChevronRight size={15} className="text-gray-400 transition-transform group-open:rotate-90" />
                  </summary>
                  <ol className="mt-1 mb-1 space-y-1.5 pl-1">
                    {h.steps.map((s, n) => (
                      <li key={s} className="flex gap-2.5 text-sm text-gray-600">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-50 text-[11px] font-semibold text-brand-accent">
                          {n + 1}
                        </span>
                        <span className="pt-px">{s}</span>
                      </li>
                    ))}
                  </ol>
                </details>
              ))}
            </div>
          </section>
        )}

        {/* More tutorials */}
        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-800">More video tutorials</h2>
            <Link href="/help" className="text-sm text-brand-accent hover:underline">
              All tutorials
            </Link>
          </div>
          <div className="grid gap-x-6 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {more.slice(0, 3).map((t) => (
              <TutorialCard key={t.key} t={t} />
            ))}
          </div>
        </section>
      </div>
      {editing && (
        <TutorialDrawer
          existing={editing === "new" ? null : editing}
          defaultTopic={key}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void reload();
          }}
        />
      )}
    </AppShell>
  );
}

function BackToHelp() {
  return (
    <Link href="/help" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-brand-accent">
      <ChevronLeft size={15} /> Help Center
    </Link>
  );
}
