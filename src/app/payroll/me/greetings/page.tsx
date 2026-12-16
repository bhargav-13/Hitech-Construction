"use client";

import { useEffect, useState } from "react";
import { PayrollShell } from "@/components/payroll/PayrollShell";
import { Spinner } from "@/components/Spinner";
import { getMyGreetings, type Greeting } from "@/lib/greetingsApi";
import { DownloadCardButton, GreetingCardView } from "@/components/greetings/GreetingCardView";

const OCCASION: Record<string, string> = { BIRTHDAY: "Birthday", ANNIVERSARY: "Work anniversary", CELEBRATION: "Celebration" };

/** My Profile → My Greetings: every greeting card the person has been sent. */
export default function MyGreetingsPage() {
  const [items, setItems] = useState<Greeting[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const t = setTimeout(() => {
      getMyGreetings().then(setItems).catch((e) => { setError((e as Error).message); setItems([]); });
    }, 0);
    return () => clearTimeout(t);
  }, []);

  return (
    <PayrollShell>
      <div className="mx-auto max-w-3xl space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-gray-800">My Greetings</h2>
          <p className="mt-0.5 text-sm text-gray-500">Cards sent to you on your birthday, work anniversary and celebrations.</p>
        </div>
        {error && <div className="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-600">{error}</div>}
        {!items ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-400"><Spinner size={16} className="text-brand-accent" /> Loading…</div>
        ) : items.length === 0 ? (
          <p className="py-10 text-center text-sm text-gray-400">No greetings yet.</p>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2">
            {items.map((g) => (
              <div key={g.id} className="space-y-2">
                <GreetingCardView card={g} />
                <div className="flex items-center justify-between">
                  <span className="text-xs text-gray-500">{OCCASION[g.occasion] ?? g.occasion} · {new Date(`${g.date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>
                  <DownloadCardButton card={g} fileName={`greeting-${g.date}.png`} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </PayrollShell>
  );
}
