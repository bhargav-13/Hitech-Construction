"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, HardHat, LifeBuoy, ListChecks, MessageCircleQuestion, Plus, Search, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { LanguageSwitch, TOPIC_ICONS, TutorialCard } from "@/components/help/HelpParts";
import { TutorialDrawer, TutorialMenu } from "@/components/help/HelpAdmin";
import { HELP_TOPICS, topicText, type HelpTutorial } from "@/lib/helpContent";
import { fromApi, pickLanguage, reorderTutorials, useCanEditHelp, useHelpLanguage, useHelpTutorials, type ApiTutorial } from "@/lib/helpApi";

const ALL = "__all";

/**
 * KAN-98: the Help Center — a "How can we help?" banner with search, a Video Tutorials grid (the
 * full overview and one clip per module), and a tile per module that opens its concepts and how-tos
 * beside its video (/help/[topic]). Videos come from the server (lib/helpApi.ts); module concepts
 * and how-tos live in lib/helpContent.ts. Help editors (Super Admin, or Help → Edit) get "Add video"
 * and a ⋯ menu on each card: edit / replace, move, hide, delete.
 */
export default function HelpPage() {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>(ALL);
  const { tutorials: all, loading, fallback, reload, setTutorials } = useHelpTutorials();
  const canEdit = useCanEditHelp() && !fallback;
  const [editing, setEditing] = useState<ApiTutorial | "new" | null>(null);

  const query = q.trim().toLowerCase();
  const textByTopic = useMemo(() => new Map(HELP_TOPICS.map((t) => [t.key, topicText(t)])), []);
  const matches = (topicKey: string, extra: string) =>
    !query || extra.toLowerCase().includes(query) || (textByTopic.get(topicKey) ?? "").includes(query);

  const [lang, setLang] = useHelpLanguage();
  const full = all ?? [];
  const list = pickLanguage(full, lang);
  const tutorials = list.filter((t) => (cat === ALL || t.topicKey === cat) && matches(t.topicKey, `${t.title} ${t.subtitle}`));

  /** Swap a card with its neighbour as shown, inside the full list (every language), and save the order. */
  async function move(t: HelpTutorial, dir: -1 | 1) {
    const shown = list.indexOf(t);
    const other = list[shown + dir];
    if (shown < 0 || !other) return;
    const ids = full.map((x) => x.id!).filter((x) => x != null);
    const i = ids.indexOf(t.id!);
    const j = ids.indexOf(other.id!);
    if (i < 0 || j < 0) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    try {
      setTutorials((await reorderTutorials(ids)).map(fromApi));
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Couldn't move it — try again.");
    }
  }

  const replaceOne = (saved: ApiTutorial) =>
    setTutorials((cur) => (cur ?? []).map((x) => (x.id === saved.id ? fromApi(saved) : x)));
  const topics = HELP_TOPICS.filter((t) => (cat === ALL || t.key === cat) && matches(t.key, ""));

  const chips = [{ key: ALL, label: "All" }, { key: "overview", label: "Getting started" }, ...HELP_TOPICS.map((t) => ({ key: t.key, label: t.module.replace(/ \(.*\)$/, "") }))];

  return (
    <AppShell title="Help">
      <div className="space-y-8 pb-8">
        {/* Banner */}
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-[#0b2a4a] to-cyan-800 px-6 py-12 text-center text-white shadow-sm sm:py-14">
          <div
            aria-hidden
            className="absolute inset-0 opacity-[0.12]"
            style={{
              backgroundImage:
                "linear-gradient(rgba(255,255,255,.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.6) 1px, transparent 1px)",
              backgroundSize: "36px 36px",
            }}
          />
          <HardHat aria-hidden size={180} strokeWidth={1} className="absolute -right-6 -bottom-10 text-white/10" />
          <LifeBuoy aria-hidden size={120} strokeWidth={1} className="absolute -top-8 -left-6 text-white/10" />
          <div className="relative mx-auto max-w-2xl">
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">How can we help?</h1>
            <p className="mt-3 text-sm text-slate-200 sm:text-base">
              Guides and video tutorials for every part of Hi-Tech ERP — from your first tender to the monthly salary run.
            </p>
            <div className="mx-auto mt-6 flex max-w-xl items-center gap-2 rounded-xl bg-white px-4 py-3 text-gray-800 shadow-lg focus-within:ring-2 focus-within:ring-cyan-300">
              <Search size={18} className="shrink-0 text-gray-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search help — e.g. leave, purchase order, BOQ"
                aria-label="Search help"
                className="w-full bg-transparent text-sm outline-none"
              />
              {q && (
                <button onClick={() => setQ("")} aria-label="Clear search" className="text-gray-400 hover:text-gray-600">
                  <X size={16} />
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Video tutorials */}
        <section>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-xl font-semibold text-gray-800">Video Tutorials</h2>
            <span className="flex flex-wrap items-center gap-3">
              <LanguageSwitch value={lang} onChange={setLang} />
              <span className="text-xs text-gray-400">
                {loading ? "Loading…" : `${tutorials.length} video${tutorials.length === 1 ? "" : "s"}`}
              </span>
              {canEdit && (
                <Link
                  href="/help/coverage"
                  className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:border-brand-accent hover:text-brand-accent"
                >
                  <ListChecks size={15} /> Coverage
                </Link>
              )}
              {canEdit && (
                <button
                  onClick={() => setEditing("new")}
                  className="flex items-center gap-1.5 rounded-lg bg-brand-accent px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90"
                >
                  <Plus size={15} /> Add video
                </button>
              )}
            </span>
          </div>
          <div className="-mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {chips.map((c) => (
              <button
                key={c.key}
                onClick={() => setCat(c.key)}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
                  cat === c.key
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-gray-200 bg-white text-gray-600 hover:border-brand-accent hover:text-brand-accent"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
          {loading ? (
            <div className="grid gap-x-6 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {[0, 1, 2].map((i) => (
                <div key={i} className="aspect-video animate-pulse rounded-xl bg-gray-100" />
              ))}
            </div>
          ) : tutorials.length ? (
            <div className="grid gap-x-6 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {tutorials.map((t) => (
                <TutorialCard
                  key={t.key}
                  t={t}
                  actions={
                    canEdit && t.api ? (
                      <TutorialMenu
                        t={t}
                        first={list[0]?.id === t.id}
                        last={list[list.length - 1]?.id === t.id}
                        onEdit={() => setEditing(t.api!)}
                        onMove={(d) => move(t, d)}
                        onChanged={replaceOne}
                        onDeleted={() => setTutorials((cur) => (cur ?? []).filter((x) => x.id !== t.id))}
                      />
                    ) : undefined
                  }
                />
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-gray-300 bg-white px-4 py-10 text-center text-sm text-gray-400">
              No videos match{query ? ` “${q.trim()}”` : ""}.
            </p>
          )}
        </section>

        {/* Module concepts */}
        {topics.length > 0 && (
          <section>
            <h2 className="mb-1 text-xl font-semibold text-gray-800">Learn each module</h2>
            <p className="mb-4 text-sm text-gray-500">What each part of the ERP is for, its key ideas, and step-by-step how-tos.</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {topics.map((t) => {
                const Icon = TOPIC_ICONS[t.key];
                return (
                  <Link
                    key={t.key}
                    href={`/help/${t.key}`}
                    className="group flex items-start gap-3 rounded-xl border border-gray-200 bg-white p-4 transition-all duration-150 hover:-translate-y-0.5 hover:border-brand-accent hover:shadow-md"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-cyan-50 text-brand-accent">
                      {Icon && <Icon size={19} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2 text-sm font-semibold text-gray-800">
                        {t.module}
                        <ArrowRight size={14} className="text-gray-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-accent" />
                      </span>
                      <span className="mt-0.5 block text-xs text-gray-500">{t.tagline}</span>
                      <span className="mt-1.5 block text-[11px] text-gray-400">
                        {t.concepts.length} key ideas · {t.howTo.length} how-to{t.howTo.length === 1 ? "" : "s"}
                      </span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Still stuck */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-cyan-100 bg-cyan-50/60 px-6 py-5">
          <div className="flex items-start gap-3">
            <MessageCircleQuestion size={22} className="mt-0.5 shrink-0 text-brand-accent" />
            <div>
              <div className="text-sm font-semibold text-gray-800">Still stuck?</div>
              <p className="text-sm text-gray-600">Ask HR or the admin team — in English, ગુજરાતી or हिन्दी, by text or voice note.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/help/overview" className="rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-sm font-medium text-gray-700 hover:border-brand-accent hover:text-brand-accent">
              Watch the full overview
            </Link>
            <Link href="/payroll/me/queries" className="rounded-lg bg-brand-accent px-3.5 py-2 text-sm font-semibold text-white hover:opacity-90">
              Raise a query
            </Link>
          </div>
        </section>
      </div>
      {editing && (
        <TutorialDrawer
          existing={editing === "new" ? null : editing}
          defaultTopic={cat === ALL ? "overview" : cat}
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
