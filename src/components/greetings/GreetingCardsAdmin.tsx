"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { Drawer } from "@/components/Drawer";
import { Spinner } from "@/components/Spinner";
import { useCan } from "@/lib/permissions";
import {
  CARD_TYPES, PLACEHOLDERS, cardTypeLabel, createGreetingCard, deleteGreetingCard, duplicateGreetingCard,
  fillPreview, listGreetingCards, setDefaultGreetingCard, updateGreetingCard,
  type CardDesign, type CardType, type GreetingCard, type GreetingCardInput,
} from "@/lib/greetingsApi";
import { DESIGNS, DownloadCardButton, GreetingCardView } from "./GreetingCardView";

const MAX_IMAGE_BYTES = 1024 * 1024;

/** Others → Greeting Cards: the cards sent on birthdays, work anniversaries and celebrations. */
export function GreetingCardsAdmin() {
  const can = useCan();
  const canEdit = can("PAYROLL_STAFF:EDIT");
  const canDelete = can("PAYROLL_STAFF:DELETE");
  const [cards, setCards] = useState<GreetingCard[] | null>(null);
  const [filter, setFilter] = useState<CardType | "ALL">("ALL");
  const [editing, setEditing] = useState<GreetingCard | "new" | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    listGreetingCards().then(setCards).catch((e) => { setError((e as Error).message); setCards([]); });
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try { await fn(); load(); } catch (e) { setError((e as Error).message); }
  };

  if (!cards) return <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-400"><Spinner size={16} className="text-brand-accent" /> Loading…</div>;
  const shown = filter === "ALL" ? cards : cards.filter((c) => c.type === filter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[{ value: "ALL" as const, label: "All" }, ...CARD_TYPES].map((t) => (
            <button key={t.value} onClick={() => setFilter(t.value)}
              className={`rounded-full px-3 py-1 text-xs font-medium ${filter === t.value ? "bg-brand-accent text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}>
              {t.label}
            </button>
          ))}
        </div>
        {canEdit && (
          <button onClick={() => setEditing("new")} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-accent px-3 py-1.5 text-sm font-medium text-white hover:opacity-90">
            <Plus size={15} /> Add card
          </button>
        )}
      </div>
      <p className="text-xs text-gray-500">The card marked ★ Default is sent automatically on each person&apos;s birthday or work anniversary. Festival and general cards are sent from a celebration.</p>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
      {shown.length === 0 && <p className="py-8 text-center text-sm text-gray-400">No cards here yet.</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((c) => (
          <div key={c.id} className={`rounded-xl border p-3 ${c.active ? "border-gray-200" : "border-dashed border-gray-300 opacity-60"}`}>
            <GreetingCardView card={{ ...c, title: fillPreview(c.title), message: fillPreview(c.message), signedBy: c.signedBy && fillPreview(c.signedBy) }} compact />
            <div className="mt-2 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-gray-800">{c.name}</div>
                <div className="text-xs text-gray-400">
                  {cardTypeLabel(c.type)}
                  {c.defaultCard && <span className="ml-1.5 font-medium text-amber-600">★ Default</span>}
                  {!c.active && <span className="ml-1.5">· Off</span>}
                  {c.usedBy > 0 && <span className="ml-1.5">· used by {c.usedBy} celebration{c.usedBy === 1 ? "" : "s"}</span>}
                </div>
              </div>
              <div className="flex shrink-0 gap-0.5">
                {canEdit && (c.type === "BIRTHDAY" || c.type === "ANNIVERSARY") && !c.defaultCard && (
                  <IconBtn title="Make default" onClick={() => act(() => setDefaultGreetingCard(c.id))}><Star size={14} /></IconBtn>
                )}
                {canEdit && <IconBtn title="Edit" onClick={() => setEditing(c)}><Pencil size={14} /></IconBtn>}
                {canEdit && <IconBtn title="Duplicate" onClick={() => act(() => duplicateGreetingCard(c.id))}><Copy size={14} /></IconBtn>}
                {canDelete && (
                  <IconBtn title="Delete" onClick={() => {
                    const warn = c.usedBy > 0 ? `\n\n${c.usedBy} celebration(s) send this card — they will show the banner only.` : "";
                    if (confirm(`Delete the card "${c.name}"?${warn}\n\nGreetings already sent are kept.`)) void act(() => deleteGreetingCard(c.id));
                  }}><Trash2 size={14} /></IconBtn>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
      {editing && (
        <CardDrawer card={editing === "new" ? null : editing} defaultType={filter === "ALL" ? "FESTIVAL" : filter}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      )}
    </div>
  );
}

function IconBtn({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" title={title} aria-label={title} onClick={onClick} className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700">{children}</button>;
}

function CardDrawer({ card, defaultType, onClose, onSaved }: {
  card: GreetingCard | null; defaultType: CardType; onClose: () => void; onSaved: () => void;
}) {
  const [f, setF] = useState<GreetingCardInput>(() => card
    ? { name: card.name, type: card.type, title: card.title, message: card.message, signedBy: card.signedBy ?? "", design: card.design, defaultCard: card.defaultCard, active: card.active }
    : { name: "", type: defaultType, title: "", message: "", signedBy: "Team {company}", design: "CONFETTI", defaultCard: false, active: true });
  const [image, setImage] = useState<string | null>(card?.image ?? null);
  const [imageChanged, setImageChanged] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const focused = useRef<"title" | "message">("message");
  const titleRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const set = <K extends keyof GreetingCardInput>(k: K, v: GreetingCardInput[K]) => setF((x) => ({ ...x, [k]: v }));

  const insert = (ph: string) => {
    const el = focused.current === "title" ? titleRef.current : messageRef.current;
    const key = focused.current;
    const cur = f[key];
    const at = el?.selectionStart ?? cur.length;
    const end = el?.selectionEnd ?? at;
    set(key, cur.slice(0, at) + ph + cur.slice(end));
    setTimeout(() => { el?.focus(); el?.setSelectionRange(at + ph.length, at + ph.length); }, 0);
  };

  const pickImage = (file: File | undefined) => {
    if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type)) { setError("The card image must be a JPG or PNG."); return; }
    if (file.size > MAX_IMAGE_BYTES) { setError("The card image is too large — 1 MB at most."); return; }
    const r = new FileReader();
    r.onload = () => { setImage(String(r.result)); setImageChanged(true); setError(""); };
    r.readAsDataURL(file);
  };

  const save = async () => {
    setError("");
    if (!f.name.trim() || !f.title.trim() || !f.message.trim()) { setError("Name, title and message are required."); return; }
    setSaving(true);
    try {
      const body: GreetingCardInput = { ...f, signedBy: f.signedBy?.trim() || null, ...(imageChanged ? { image: image ?? "" } : {}) };
      if (card) await updateGreetingCard(card.id, body); else await createGreetingCard(body);
      onSaved();
    } catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  };

  const preview = { title: fillPreview(f.title), message: fillPreview(f.message), signedBy: f.signedBy ? fillPreview(f.signedBy) : null, design: f.design, image };
  const autoType = f.type === "BIRTHDAY" || f.type === "ANNIVERSARY";

  return (
    <Drawer title={card ? "Edit greeting card" : "Add greeting card"} onClose={onClose} onSave={saving ? undefined : save} width="max-w-2xl">
      <div className="space-y-4">
        <div>
          <div className="mb-1 text-xs font-medium text-gray-500">Preview (for Hetal Mehta, 3 years)</div>
          <GreetingCardView card={preview} />
          <div className="mt-2"><DownloadCardButton card={preview} fileName={`${f.name || "greeting"}.png`} /></div>
        </div>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Card name (only admins see it)">
            <input value={f.name} maxLength={80} onChange={(e) => set("name", e.target.value)} className={INPUT} placeholder="e.g. Diwali 2026" />
          </Field>
          <Field label="Type">
            <select value={f.type} onChange={(e) => set("type", e.target.value as CardType)} className={INPUT}>
              {CARD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </Field>
        </div>
        <Field label={`Title (${f.title.length}/80)`}>
          <input ref={titleRef} value={f.title} maxLength={80} onFocus={() => (focused.current = "title")} onChange={(e) => set("title", e.target.value)} className={INPUT} placeholder="Happy Birthday, {first name}! 🎂" />
        </Field>
        <Field label={`Message (${f.message.length}/500)`}>
          <textarea ref={messageRef} value={f.message} maxLength={500} rows={4} onFocus={() => (focused.current = "message")} onChange={(e) => set("message", e.target.value)} className={INPUT} />
        </Field>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-gray-500">Insert:</span>
          {PLACEHOLDERS.map((p) => (
            <button key={p} type="button" onClick={() => insert(p)} className="rounded-full border border-gray-200 px-2 py-0.5 text-xs text-gray-600 hover:border-brand-accent hover:text-brand-accent">{p}</button>
          ))}
        </div>
        <Field label="Signed by">
          <input value={f.signedBy ?? ""} maxLength={80} onChange={(e) => set("signedBy", e.target.value)} className={INPUT} placeholder="Team {company}" />
        </Field>
        <Field label="Design" group>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(DESIGNS) as CardDesign[]).map((k) => (
              <button key={k} type="button" onClick={() => set("design", k)} title={DESIGNS[k].label}
                className={`flex h-12 w-16 items-end justify-center rounded-lg border-2 pb-0.5 text-[10px] font-medium ${f.design === k && !image ? "border-brand-accent" : "border-gray-200"}`}
                style={{ background: DESIGNS[k].bg, color: DESIGNS[k].ink }}>
                {DESIGNS[k].label}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Or your own image (JPG or PNG, up to 1 MB)" group>
          <div className="flex items-center gap-2">
            <input type="file" accept="image/png,image/jpeg" onChange={(e) => pickImage(e.target.files?.[0])} className="text-xs" />
            {image && <button type="button" onClick={() => { setImage(null); setImageChanged(true); }} className="text-xs text-red-600 hover:underline">Remove image</button>}
          </div>
        </Field>
        <div className="flex flex-wrap gap-5">
          {autoType && (
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={!!f.defaultCard} onChange={(e) => set("defaultCard", e.target.checked)} />
              Default — send this on every {f.type === "BIRTHDAY" ? "birthday" : "work anniversary"}
            </label>
          )}
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={f.active !== false} onChange={(e) => set("active", e.target.checked)} />
            Active
          </label>
        </div>
      </div>
    </Drawer>
  );
}

export const INPUT = "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-brand-accent";

/** A labelled form row. `group` for a row of buttons, which a <label> would click on its own. */
export function Field({ label, group, children }: { label: string; group?: boolean; children: React.ReactNode }) {
  const Tag = group ? "div" : "label";
  return (
    <Tag className="block">
      <span className="mb-1 block text-xs font-medium text-gray-500">{label}</span>
      {children}
    </Tag>
  );
}
