"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronRight, CircleAlert, CirclePlay, ListChecks } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { LanguageSwitch, TOPIC_ICONS } from "@/components/help/HelpParts";
import { ALL_OPERATION_IDS, HELP_CATALOG } from "@/lib/helpCatalog";
import { HELP_LANGUAGES, tutorialHref, useCanEditHelp, useHelpLanguage, useHelpTutorials } from "@/lib/helpApi";
import type { HelpTutorial } from "@/lib/helpContent";

/**
 * Help → Coverage: does every module's every operation have a video that teaches it? The list of
 * operations is lib/helpCatalog.ts (read from the app's own menus); a video counts when it is shown
 * to everyone (not hidden) and lists the operation in its `covers`. For Help editors.
 */
export default function HelpCoveragePage() {
  const canEdit = useCanEditHelp();
  const { tutorials, loading, fallback } = useHelpTutorials();
  const [onlyGaps, setOnlyGaps] = useState(false);
  const [lang, setLang] = useHelpLanguage();

  const byOp = useMemo(() => {
    const m = new Map<string, HelpTutorial[]>();
    for (const t of tutorials ?? []) {
      if (t.hidden || (t.language ?? "en") !== lang) continue;
      for (const id of t.covers ?? []) m.set(id, [...(m.get(id) ?? []), t]);
    }
    return m;
  }, [tutorials, lang]);

  const rows = HELP_CATALOG.map((mod) => {
    const covered = mod.operations.filter((o) => byOp.has(o.id)).length;
    return { mod, covered, total: mod.operations.length };
  });
  const total = rows.reduce((a, r) => a + r.total, 0);
  const covered = rows.reduce((a, r) => a + r.covered, 0);
  const done = rows.filter((r) => r.covered === r.total).length;
  const pct = total ? Math.round((covered / total) * 100) : 0;
  const unknown = [...new Set((tutorials ?? []).flatMap((t) => t.covers ?? []))].filter((id) => !ALL_OPERATION_IDS.has(id));

  if (!canEdit) {
    return (
      <AppShell title="Help">
        <p className="rounded-xl border border-dashed border-gray-300 bg-white px-4 py-12 text-center text-sm text-gray-500">
          Coverage is for Help editors. <Link href="/help" className="text-brand-accent hover:underline">Back to the Help Center</Link>
        </p>
      </AppShell>
    );
  }

  return (
    <AppShell title="Help">
      <div className="space-y-6 pb-8">
        <nav className="flex items-center gap-1.5 text-xs text-gray-500">
          <Link href="/help" className="hover:text-brand-accent">
            Help Center
          </Link>
          <ChevronRight size={12} className="text-gray-300" />
          <span className="text-gray-700">Coverage</span>
        </nav>

        <header className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-gray-200 bg-white p-5">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-semibold text-gray-800">
              <ListChecks size={20} className="text-brand-accent" /> Video coverage
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-gray-500">
              Every screen and operation in the ERP, and the video that teaches it. When every row is green, someone new can learn the whole system from Help.
            </p>
            {fallback && <p className="mt-2 text-sm text-amber-700">The server can&apos;t be reached — showing the built-in videos only.</p>}
          </div>
          <div className="min-w-56 text-right">
            <div className="mb-3 flex justify-end">
              <LanguageSwitch value={lang} onChange={setLang} />
            </div>
            <div className="text-3xl font-bold text-gray-800 tabular-nums">{loading ? "…" : `${pct}%`}</div>
            <div className="text-xs text-gray-400">{HELP_LANGUAGES.find((l) => l.key === lang)?.note} videos</div>
            <div className="text-xs text-gray-500">
              {covered} of {total} operations · {done} of {rows.length} modules complete
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-100">
              <div className={`h-full rounded-full ${pct === 100 ? "bg-emerald-500" : "bg-brand-accent"}`} style={{ width: `${pct}%` }} />
            </div>
            <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-sm text-gray-600">
              <input type="checkbox" checked={onlyGaps} onChange={(e) => setOnlyGaps(e.target.checked)} /> Show only gaps
            </label>
          </div>
        </header>

        <div className="space-y-4">
          {rows.map(({ mod, covered: c, total: n }) => {
            const Icon = TOPIC_ICONS[mod.key] ?? CirclePlay;
            const ops = onlyGaps ? mod.operations.filter((o) => !byOp.has(o.id)) : mod.operations;
            if (onlyGaps && !ops.length) return null;
            const complete = c === n;
            return (
              <section key={mod.key} className="rounded-xl border border-gray-200 bg-white" aria-label={`${mod.label} coverage`}>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
                  <Link href={`/help/${mod.key}`} className="flex items-center gap-2.5 font-semibold text-gray-800 hover:text-brand-accent">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-50 text-brand-accent">
                      <Icon size={16} />
                    </span>
                    {mod.label}
                  </Link>
                  <span className="flex items-center gap-3">
                    <span className="h-1.5 w-28 overflow-hidden rounded-full bg-gray-100">
                      <span className={`block h-full ${complete ? "bg-emerald-500" : "bg-brand-accent"}`} style={{ width: `${n ? (c / n) * 100 : 0}%` }} />
                    </span>
                    <span className={`text-xs font-semibold tabular-nums ${complete ? "text-emerald-600" : "text-gray-500"}`}>
                      {c} / {n}
                    </span>
                    {complete && <CheckCircle2 size={16} className="text-emerald-500" />}
                  </span>
                </div>
                <ul className="divide-y divide-gray-50">
                  {ops.map((o) => {
                    const vids = byOp.get(o.id) ?? [];
                    return (
                      <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
                        <span className="flex items-center gap-2 text-gray-700">
                          {vids.length ? <CheckCircle2 size={15} className="text-emerald-500" /> : <CircleAlert size={15} className="text-amber-500" />}
                          {o.label}
                          <code className="text-[10px] text-gray-400">{o.id}</code>
                        </span>
                        {vids.length ? (
                          <span className="flex flex-wrap gap-1.5">
                            {vids.map((v) => (
                              <Link key={v.key} href={tutorialHref(v)} className="rounded-full bg-cyan-50 px-2 py-0.5 text-xs text-brand-accent hover:underline">
                                {v.title}
                              </Link>
                            ))}
                          </span>
                        ) : (
                          <span className="text-xs text-amber-600">No video yet</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>

        {unknown.length > 0 && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Videos point at screens that no longer exist: {unknown.join(", ")}. Edit those videos to fix their coverage.
          </p>
        )}
      </div>
    </AppShell>
  );
}
