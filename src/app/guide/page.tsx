"use client";

import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GuideTopicView } from "@/components/guide/GuideTopicView";
import { useLanguage } from "@/lib/i18n/language";
import { GUIDE_GROUPS, GUIDE_TOPICS, type GuideTopic } from "@/lib/guide/topics";

export default function GuidePage() {
  return (
    <AppShell title="Guide">
      <Suspense>
        <Guide />
      </Suspense>
    </AppShell>
  );
}

function Guide() {
  const lang = useLanguage((s) => s.lang);
  const router = useRouter();
  const params = useSearchParams();
  const [query, setQuery] = useState("");

  // Searched in both languages at once, so "PO" and "परचेज" both find it.
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return GUIDE_TOPICS;
    return GUIDE_TOPICS.filter((t) =>
      [t.title, t.summary, t.who, ...t.steps, ...(t.tips ?? [])].some((x) => `${x.en} ${x.hi}`.toLowerCase().includes(q)),
    );
  }, [query]);
  const topic = shown.find((t) => t.key === params.get("topic")) ?? shown[0];
  const groups = (Object.keys(GUIDE_GROUPS) as GuideTopic["group"][])
    .map((g) => ({ group: g, topics: shown.filter((t) => t.group === g) }))
    .filter((g) => g.topics.length > 0);

  return (
    <div data-no-i18n className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="lg:sticky lg:top-0 lg:max-h-[calc(100dvh-7rem)] lg:self-start">
        <label className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2.5 focus-within:border-cyan-500">
          <Search size={15} className="text-gray-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={lang === "hi" ? "गाइड में खोजें: PO, सैलरी…" : "Search the guide: PO, salary…"}
            className="w-full bg-transparent text-sm outline-none"
          />
        </label>
        <nav className="no-scrollbar mt-3 max-h-64 overflow-y-auto lg:max-h-[calc(100dvh-11rem)]">
          {groups.map(({ group, topics }) => (
            <div key={group} className="mb-3">
              <div className="px-3 pb-1 text-xs font-medium text-gray-400">{GUIDE_GROUPS[group][lang]}</div>
              {topics.map((t) => (
                <button
                  key={t.key}
                  onClick={() => router.replace(`/guide?topic=${t.key}`, { scroll: false })}
                  aria-current={t.key === topic?.key ? "page" : undefined}
                  className={`block w-full rounded-lg px-3 py-2 text-left text-sm transition-colors duration-150 ${
                    t.key === topic?.key ? "bg-white font-medium text-brand-accent shadow-sm" : "text-gray-600 hover:bg-white/70 hover:text-gray-900"
                  }`}
                >
                  {t.title[lang]}
                </button>
              ))}
            </div>
          ))}
          {shown.length === 0 && (
            <p className="px-3 py-4 text-sm text-gray-500">{lang === "hi" ? "कुछ नहीं मिला। दूसरा शब्द लिखें।" : "Nothing found. Try another word."}</p>
          )}
        </nav>
      </aside>
      <div className="rounded-xl border border-gray-200 bg-white p-5 sm:p-8">{topic && <GuideTopicView topic={topic} />}</div>
    </div>
  );
}
