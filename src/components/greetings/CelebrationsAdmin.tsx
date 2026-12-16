"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Pencil, Plus, Trash2, Users, X } from "lucide-react";
import { Drawer } from "@/components/Drawer";
import { Spinner } from "@/components/Spinner";
import { useCan } from "@/lib/permissions";
import { todayIST } from "@/lib/datetime";
import { getPayrollPeople, type UserResponse } from "@/lib/api";
import {
  CELEBRATION_EMOJIS, createCelebration, deleteCelebration, getCelebrations, getSentGreetings, listGreetingCards,
  saveCelebrationSettings, updateCelebration,
  type Celebration, type CelebrationInput, type CelebrationsOverview, type GreetingCard, type SentGreeting,
} from "@/lib/greetingsApi";
import { Field, INPUT } from "./GreetingCardsAdmin";

/** "Everyone", or the chosen people by name ("5 people" past three). */
export function sentToText(people: { name: string }[]) {
  if (!people || people.length === 0) return "Everyone";
  if (people.length <= 3) return people.map((p) => p.name).join(", ");
  return `${people.length} people`;
}

const OCCASION: Record<string, string> = { BIRTHDAY: "Birthday", ANNIVERSARY: "Work anniversary", CELEBRATION: "Celebration" };

/** Others → Celebrations: upcoming days (added celebrations, birthdays, anniversaries) and greetings sent. */
export function CelebrationsAdmin() {
  const can = useCan();
  const canEdit = can("PAYROLL_STAFF:EDIT");
  const canDelete = can("PAYROLL_STAFF:DELETE");
  const [tab, setTab] = useState<"upcoming" | "added" | "sent">("upcoming");
  const [data, setData] = useState<CelebrationsOverview | null>(null);
  const [sent, setSent] = useState<SentGreeting[] | null>(null);
  const [cards, setCards] = useState<GreetingCard[]>([]);
  const [editing, setEditing] = useState<Celebration | "new" | null>(null);
  const [sentToFilter, setSentToFilter] = useState<"all" | "everyone" | "selected">("all");
  const [error, setError] = useState("");

  const load = useCallback(() => {
    getCelebrations().then(setData).catch((e) => setError((e as Error).message));
    getSentGreetings().then(setSent).catch(() => setSent([]));
    listGreetingCards().then(setCards).catch(() => {});
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  if (!data) {
    return error
      ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
      : <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-400"><Spinner size={16} className="text-brand-accent" /> Loading…</div>;
  }

  const toggle = async (k: "birthdays" | "anniversaries", v: boolean) => {
    try { await saveCelebrationSettings({ ...data.settings, [k]: v }); load(); } catch (e) { setError((e as Error).message); }
  };
  const today = todayIST();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          {([["upcoming", "Upcoming"], ["added", "Added celebrations"], ["sent", "Greetings sent"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`rounded-full px-3 py-1 text-xs font-medium ${tab === k ? "bg-brand-accent text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}>{l}</button>
          ))}
        </div>
        {canEdit && (
          <button onClick={() => setEditing("new")} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-accent px-3 py-1.5 text-sm font-medium text-white hover:opacity-90">
            <Plus size={15} /> Add celebration
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-5 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={data.settings.birthdays} disabled={!canEdit} onChange={(e) => void toggle("birthdays", e.target.checked)} />
          Birthdays — show in everyone&apos;s banner and send the birthday card
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={data.settings.anniversaries} disabled={!canEdit} onChange={(e) => void toggle("anniversaries", e.target.checked)} />
          Work anniversaries — send the anniversary card
        </label>
      </div>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}

      {tab === "upcoming" && (
        <div className="space-y-2">
          {data.upcoming.length === 0 && <p className="py-8 text-center text-sm text-gray-400">Nothing in the next 60 days.</p>}
          {data.upcoming.map((x, i) => {
            const inDays = Math.round((Date.parse(x.date) - Date.parse(today)) / 86400000);
            const c = x.celebrationId ? data.added.find((a) => a.id === x.celebrationId) : null;
            return (
              <div key={i} className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 px-4 py-2.5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="text-xl">{x.emoji}</span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-gray-800">{x.title}</div>
                    <div className="truncate text-xs text-gray-400">
                      {fmt(x.date)}
                      {x.message && ` · ${x.message}`}
                      {x.cardName ? ` · sends “${x.cardName}”` : x.kind === "CELEBRATION" ? " · banner only" : " · no default card"}
                    </div>
                    {x.kind === "CELEBRATION" && <SentTo people={x.recipients ?? []} />}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="mr-1 text-xs font-medium text-brand-accent">{inDays <= 0 ? "Today" : `in ${inDays} day${inDays === 1 ? "" : "s"}`}</span>
                  {c && canEdit && <IconBtn title="Edit" onClick={() => setEditing(c)}><Pencil size={14} /></IconBtn>}
                </div>
              </div>
            );
          })}
          {data.settings.birthdays && data.missingBirthDates.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <span className="font-medium">No date of birth for {data.missingBirthDates.length} {data.missingBirthDates.length === 1 ? "person" : "people"}</span> — their birthday can&apos;t be celebrated:{" "}
              {data.missingBirthDates.map((p, i) => (
                <span key={p.id}>{i > 0 && ", "}<Link href={`/payroll/staff/${p.id}`} className="underline">{p.name}</Link></span>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "added" && (
        <div className="space-y-2">
          {data.added.length === 0 && <p className="py-8 text-center text-sm text-gray-400">No celebrations added yet. Use “Add celebration” for a festival, company day or event.</p>}
          {data.added.length > 0 && (
            <div className="flex items-center gap-2 text-xs text-gray-500">
              Sent to:
              <select value={sentToFilter} onChange={(e) => setSentToFilter(e.target.value as typeof sentToFilter)} className="rounded-md border border-gray-200 px-2 py-1 text-xs">
                <option value="all">All</option>
                <option value="everyone">Everyone</option>
                <option value="selected">Selected people</option>
              </select>
            </div>
          )}
          {data.added.filter((c) => sentToFilter === "all" || (sentToFilter === "everyone") === (c.recipients.length === 0)).map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="text-xl">{c.emoji}</span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-gray-800">{c.title}</div>
                  <div className="truncate text-xs text-gray-400">
                    {fmt(c.date)}{c.repeatsYearly ? " · every year" : ""}{c.greetingCardName ? ` · sends “${c.greetingCardName}”` : " · banner only"}
                  </div>
                  <SentTo people={c.recipients} />
                </div>
              </div>
              <div className="flex shrink-0 gap-0.5">
                {canEdit && <IconBtn title="Edit" onClick={() => setEditing(c)}><Pencil size={14} /></IconBtn>}
                {canDelete && <IconBtn title="Delete" onClick={() => {
                  if (confirm(`Delete “${c.title}”? Greetings already sent are kept.`)) {
                    void deleteCelebration(c.id).then(load).catch((e) => setError((e as Error).message));
                  }
                }}><Trash2 size={14} /></IconBtn>}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "sent" && (
        <div className="space-y-2">
          {!sent || sent.length === 0
            ? <p className="py-8 text-center text-sm text-gray-400">No greetings sent in the last 30 days.</p>
            : sent.map((g) => (
              <div key={g.id} className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 px-4 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-gray-800">{g.name} · {g.title}</div>
                  <div className="text-xs text-gray-400">{OCCASION[g.occasion] ?? g.occasion} · {fmt(g.date)}</div>
                </div>
                <span className={`shrink-0 text-xs font-medium ${g.seen ? "text-green-600" : "text-gray-400"}`}>{g.seen ? "Seen" : "Not opened yet"}</span>
              </div>
            ))}
        </div>
      )}

      {editing && (
        <CelebrationDrawer celebration={editing === "new" ? null : editing} cards={cards}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      )}
    </div>
  );
}

function fmt(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

function SentTo({ people }: { people: { name: string }[] }) {
  const everyone = people.length === 0;
  return (
    <div className={`mt-0.5 inline-flex items-center gap-1 text-xs ${everyone ? "text-gray-400" : "text-brand-accent"}`}
      title={everyone ? "Everyone in the company" : people.map((p) => p.name).join(", ")}>
      <Users size={11} /> Sent to: {sentToText(people)}
    </div>
  );
}

function IconBtn({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" title={title} aria-label={title} onClick={onClick} className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700">{children}</button>;
}

function CelebrationDrawer({ celebration, cards, onClose, onSaved }: {
  celebration: Celebration | null; cards: GreetingCard[]; onClose: () => void; onSaved: () => void;
}) {
  const [f, setF] = useState<CelebrationInput>(() => celebration
    ? { title: celebration.title, message: celebration.message ?? "", emoji: celebration.emoji, date: celebration.date, repeatsYearly: celebration.repeatsYearly, greetingCardId: celebration.greetingCardId, recipientIds: celebration.recipients.map((p) => p.id) }
    : { title: "", message: "", emoji: "🎉", date: todayIST(), repeatsYearly: false, greetingCardId: null, recipientIds: [] });
  const chosen = f.recipientIds ?? [];
  const who = chosen.length === 0 ? "everyone" : `the ${chosen.length === 1 ? "person" : `${chosen.length} people`} chosen`;
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof CelebrationInput>(k: K, v: CelebrationInput[K]) => setF((x) => ({ ...x, [k]: v }));
  const usable = cards.filter((c) => c.active);
  const isToday = f.date === todayIST();

  const save = async () => {
    setError("");
    if (!f.title.trim() || !f.date) { setError("Title and date are required."); return; }
    setSaving(true);
    try {
      const body = { ...f, message: f.message?.trim() || null };
      if (celebration) await updateCelebration(celebration.id, body); else await createCelebration(body);
      onSaved();
    } catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  };

  return (
    <Drawer title={celebration ? "Edit celebration" : "Add celebration"} onClose={onClose} onSave={saving ? undefined : save}>
      <div className="space-y-4">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <Field label={`Title (${f.title.length}/80) — shown to ${who} on the day`}>
          <input value={f.title} maxLength={80} onChange={(e) => set("title", e.target.value)} className={INPUT} placeholder="e.g. Diwali Celebration" />
        </Field>
        <Field label={`Short message (optional, ${(f.message ?? "").length}/200)`}>
          <input value={f.message ?? ""} maxLength={200} onChange={(e) => set("message", e.target.value)} className={INPUT} placeholder="e.g. Sweets in the office at 4 pm" />
        </Field>
        <Field label="Icon" group>
          <div className="flex gap-1.5">
            {CELEBRATION_EMOJIS.map((e) => (
              <button key={e} type="button" onClick={() => set("emoji", e)}
                className={`h-10 w-10 rounded-lg border-2 text-xl ${f.emoji === e ? "border-brand-accent bg-cyan-50" : "border-gray-200"}`}>{e}</button>
            ))}
          </div>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Date">
            <input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} className={INPUT} />
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm text-gray-700">
            <input type="checkbox" checked={f.repeatsYearly} onChange={(e) => set("repeatsYearly", e.target.checked)} />
            Repeats every year
          </label>
        </div>
        <RecipientPicker value={chosen} onChange={(ids) => set("recipientIds", ids)} />
        <Field label={`Greeting card (optional) — sent to ${who} on the day`}>
          <select value={f.greetingCardId ?? ""} onChange={(e) => set("greetingCardId", e.target.value ? Number(e.target.value) : null)} className={INPUT}>
            <option value="">No card — banner only</option>
            {usable.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        {isToday && f.greetingCardId && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">This is today — the card goes to {who} as soon as you save.</p>
        )}
      </div>
    </Drawer>
  );
}

/**
 * Send to: nobody ticked means everyone in the company. Lists active staff only, with quick
 * buttons that tick a whole department or all Site / Office staff.
 */
function RecipientPicker({ value, onChange }: { value: number[]; onChange: (ids: number[]) => void }) {
  const [people, setPeople] = useState<UserResponse[] | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    getPayrollPeople().then((r) => setPeople(r.content.filter((u) => u.isActive && !u.isInactive))).catch(() => setPeople([]));
  }, []);
  const chosen = useMemo(() => new Set(value), [value]);
  const byId = useMemo(() => new Map((people ?? []).map((p) => [p.id, p])), [people]);
  const depts = useMemo(() => [...new Set((people ?? []).map((p) => p.departmentName).filter((d): d is string => !!d))].sort(), [people]);
  const shown = (people ?? []).filter((p) => {
    const s = q.trim().toLowerCase();
    return !s || [p.fullName, p.departmentName ?? "", p.email ?? ""].some((x) => x.toLowerCase().includes(s));
  });
  const toggle = (id: number) => onChange(chosen.has(id) ? value.filter((x) => x !== id) : [...value, id]);
  const addAll = (ids: number[]) => onChange([...value, ...ids.filter((id) => !chosen.has(id))]);
  const chip = "rounded-full bg-gray-100 px-2.5 py-0.5 text-xs text-gray-600 hover:bg-gray-200";

  return (
    <Field label="Send to" group>
      <div className="space-y-2">
        <div className="flex gap-4 text-sm text-gray-700">
          <label className="flex items-center gap-2">
            <input type="radio" checked={value.length === 0} onChange={() => onChange([])} /> Everyone in the company
          </label>
          <span className="flex items-center gap-2">
            <input type="radio" readOnly checked={value.length > 0} /> Selected people
          </span>
        </div>
        <p className="text-xs text-gray-400">Tick people below to send only to them. Leave everyone unticked to send to the whole company.</p>
        {value.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {value.map((id) => (
              <span key={id} className="inline-flex items-center gap-1 rounded-full bg-cyan-50 px-2 py-0.5 text-xs text-brand-accent ring-1 ring-cyan-200">
                {byId.get(id)?.fullName ?? `#${id}`}
                <button type="button" aria-label="Remove" onClick={() => toggle(id)}><X size={11} /></button>
              </span>
            ))}
            <span className="text-xs text-gray-500">{value.length} {value.length === 1 ? "person" : "people"} selected</span>
            <button type="button" onClick={() => onChange([])} className="text-xs text-gray-500 underline">Clear</button>
          </div>
        )}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search staff…" className={INPUT} />
        {(depts.length > 0 || people?.some((p) => p.staffType)) && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-400">
            Quick add:
            {depts.map((d) => (
              <button key={d} type="button" className={chip}
                onClick={() => addAll((people ?? []).filter((p) => p.departmentName === d).map((p) => p.id))}>{d}</button>
            ))}
            {(["SITE", "OFFICE"] as const).filter((t) => people?.some((p) => p.staffType === t)).map((t) => (
              <button key={t} type="button" className={chip}
                onClick={() => addAll((people ?? []).filter((p) => p.staffType === t).map((p) => p.id))}>{t === "SITE" ? "Site staff" : "Office staff"}</button>
            ))}
          </div>
        )}
        <div className="max-h-56 overflow-y-auto rounded-lg border border-gray-200">
          {people === null && <div className="px-3 py-2 text-xs text-gray-400">Loading staff…</div>}
          {people !== null && shown.length === 0 && <div className="px-3 py-2 text-xs text-gray-400">No one matches.</div>}
          {shown.map((p) => (
            <label key={p.id} className="flex cursor-pointer items-center gap-2 border-b border-gray-100 px-3 py-1.5 text-sm last:border-0 hover:bg-gray-50">
              <input type="checkbox" checked={chosen.has(p.id)} onChange={() => toggle(p.id)} />
              <span className="text-gray-800">{p.fullName}</span>
              <span className="truncate text-xs text-gray-400">
                {[p.departmentName, p.staffType === "SITE" ? "Site" : p.staffType === "OFFICE" ? "Office" : null].filter(Boolean).join(" · ")}
              </span>
            </label>
          ))}
        </div>
      </div>
    </Field>
  );
}
