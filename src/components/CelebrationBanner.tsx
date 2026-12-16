"use client";

import { useEffect, useRef, useState } from "react";
import { Gift, X } from "lucide-react";
import { useAuthStore } from "@/lib/authStore";
import { getTodayCelebrations, type TodayCard, type TodayCelebrations } from "@/lib/greetingsApi";
import { DownloadCardButton, GreetingCardView } from "./greetings/GreetingCardView";

const HIDE_KEY = "hitech.celebrationBanner.hidden";

/**
 * Today's celebrations and birthdays, at the top of every page for everyone signed in. The birthday
 * person sees a personal line instead of their own name in the list. ✕ hides it for the rest of
 * the day (on this browser). A line with a card has "View card", which opens it for anyone — the
 * admin too, who is sent no cards of their own.
 */
export function CelebrationBanner() {
  const signedIn = useAuthStore((s) => !!s.user);
  const [today, setToday] = useState<TodayCelebrations | null>(null);
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState<{ card: TodayCard; heading: string } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  // The app fills the screen (100dvh); it shrinks by the banner's height so nothing is pushed off.
  useEffect(() => {
    const el = ref.current;
    const root = document.documentElement;
    if (!el) { root.style.removeProperty("--celebration-banner-h"); return; }
    const ro = new ResizeObserver(() => root.style.setProperty("--celebration-banner-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => { ro.disconnect(); root.style.removeProperty("--celebration-banner-h"); };
  });

  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    const t = setTimeout(() => {
      getTodayCelebrations()
        .then((d) => {
          if (!alive) return;
          setHidden(localStorage.getItem(HIDE_KEY) === d.date);
          setToday(d);
        })
        .catch(() => {});
    }, 0);
    return () => { alive = false; clearTimeout(t); };
  }, [signedIn]);

  if (!signedIn || !today || hidden) return null;
  const mine = today.birthdays.find((b) => b.mine);
  const others = today.birthdays.filter((b) => !b.mine);
  if (!mine && others.length === 0 && today.celebrations.length === 0) return null;

  const lines: { text: string; cards: { card: TodayCard; heading: string }[] }[] = [];
  const cardOf = (c: TodayCard | null, heading: string) => (c ? [{ card: c, heading }] : []);
  if (mine) lines.push({ text: `🎂 Happy Birthday, ${mine.name.split(/\s+/)[0]}! Wishing you a wonderful year from all of us.`, cards: cardOf(mine.card, "Your birthday card") });
  for (const c of today.celebrations) {
    // Made for chosen people: they see it as theirs; an admin also sees whom it is for.
    const forWhom = c.recipientCount > 0 && !c.mine ? ` (for ${c.recipientCount} ${c.recipientCount === 1 ? "person" : "people"})` : "";
    lines.push({ text: `${c.emoji} ${c.title}${c.message ? ` — ${c.message}` : ""}${forWhom}`, cards: cardOf(c.card, `${c.emoji} ${c.title}`) });
  }
  if (others.length) {
    lines.push({
      text: `🎂 Today is ${joinNames(others.map((b) => b.name))}'s birthday — wish them!`,
      cards: others.flatMap((b) => cardOf(b.card, `${b.name}'s birthday card`)),
    });
  }

  /** Open a card; an uploaded picture is fetched only now, as it can be large. */
  const view = async (c: { card: TodayCard; heading: string }) => {
    setOpen(c);
    if (c.card.design !== "IMAGE" || c.card.image) return;
    try {
      const full = await getTodayCelebrations(true);
      const all = [...full.celebrations.map((x) => x.card), ...full.birthdays.map((x) => x.card)];
      const match = all.find((x) => x && x.cardId === c.card.cardId && x.title === c.card.title);
      if (match?.image) setOpen({ ...c, card: match });
    } catch { /* the card shows its ready-made design instead */ }
  };

  return (
    <div ref={ref} className="relative z-40 flex items-start gap-3 bg-gradient-to-r from-pink-50 via-amber-50 to-cyan-50 px-4 py-2 text-sm text-gray-800 shadow-sm">
      <div className="flex-1 space-y-0.5">
        {lines.map((l, i) => (
          <div key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium">{l.text}</span>
            {l.cards.map((c, j) => (
              <button
                key={j}
                type="button"
                onClick={() => void view(c)}
                className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-semibold text-brand-accent ring-1 ring-cyan-200 hover:bg-white"
              >
                <Gift size={12} /> {l.cards.length > 1 ? c.heading.replace(/'s birthday card$/, "") : "View card"}
              </button>
            ))}
          </div>
        ))}
      </div>
      <button
        onClick={() => { localStorage.setItem(HIDE_KEY, today.date); setHidden(true); }}
        aria-label="Hide for today"
        title="Hide for today"
        className="rounded-md p-1 text-gray-500 hover:bg-white/60"
      ><X size={16} /></button>

      {open && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4" onClick={() => setOpen(null)}>
          <div className="w-full max-w-lg rounded-2xl bg-white p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-gray-700">{open.heading}</span>
              <button onClick={() => setOpen(null)} aria-label="Close" className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100"><X size={18} /></button>
            </div>
            <GreetingCardView card={open.card} />
            <div className="mt-3 flex items-center justify-between">
              <DownloadCardButton card={open.card} fileName={`greeting-${open.card.date}.png`} />
              <button onClick={() => setOpen(null)} className="rounded-lg bg-brand-accent px-4 py-1.5 text-sm font-medium text-white hover:opacity-90">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
