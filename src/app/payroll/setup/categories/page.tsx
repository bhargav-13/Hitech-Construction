"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PayrollShell } from "@/components/payroll/PayrollShell";
import { Spinner } from "@/components/Spinner";
import { Select } from "@/components/Select";
import { Modal } from "@/components/Modal";
import { ApiError, getPayrollPeople } from "@/lib/api";
import type { UserResponse } from "@/lib/api";
import { newId, usePayrollSetting } from "@/lib/payrollSettings";
import type { StaffCategory } from "@/lib/payrollSettings";
import { ArrowLeft, Check, Pencil, Plus, Search, Tags, Trash2, UserMinus, UserPlus, Users, X } from "lucide-react";

const POSTING_OPTIONS = [
  { value: "OFFICE", label: "Office posting only" },
  { value: "SITE", label: "Site posting only" },
  { value: "ANY", label: "Any posting" },
];

type Posting = StaffCategory["posting"];

const postingLabel = (p: UserResponse["staffType"]) => (p === "SITE" ? "Site" : p === "OFFICE" ? "Office" : "—");
/** Case-insensitive match on name, email, phone, department and posting — every part of the query must hit. */
function matchesQuery(p: UserResponse, q: string): boolean {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [p.fullName, p.email ?? "", p.phoneNumber ?? "", p.departmentName ?? "", postingLabel(p.staffType)].join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

const postingRule = (p: Posting) => (p === "OFFICE" ? "Office posting only" : p === "SITE" ? "Site posting only" : "Any posting");

/**
 * Staff categories — "Office Staff", "Site Staff" … — and who is in each. The Staff list, Attendance
 * and Payroll show one tab per category so HR can work each group on its own.
 *
 * Full add / view / edit / delete for both the categories and the staff in them. Every change is
 * saved as soon as it is made, so nothing waits on a separate Save.
 */
export default function StaffCategoriesPage() {
  const { value: cats, loading, save } = usePayrollSetting("STAFF_CATEGORIES");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [people, setPeople] = useState<UserResponse[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Open dialogs
  const [editing, setEditing] = useState<StaffCategory | "new" | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getPayrollPeople()
      .then((r) => !cancelled && setPeople(r.content.filter((u) => u.onPayroll && !u.isInactive)))
      .catch(() => {})
      .finally(() => !cancelled && setPeopleLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const active = cats.find((c) => c.id === activeId) ?? cats[0] ?? null;
  const personById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const nameOf = useMemo(() => new Map(cats.map((c) => [c.id, c.name])), [cats]);
  const owner = useMemo(() => {
    const m = new Map<number, string>();
    for (const c of cats) for (const id of c.memberIds) m.set(id, c.id);
    return m;
  }, [cats]);

  /** Save the whole list now and report how it went. */
  async function commit(next: StaffCategory[], okText: string): Promise<boolean> {
    setBusy(true);
    setMsg(null);
    try {
      await save(next);
      setMsg({ ok: true, text: okText });
      return true;
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : "Unable to save. Try again." });
      return false;
    } finally {
      setBusy(false);
    }
  }

  // ---- Category CRUD ----

  async function saveCategory(draft: { id: string | null; name: string; posting: Posting }): Promise<string | null> {
    const name = draft.name.trim();
    if (!name) return "Give the category a name.";
    if (cats.some((c) => c.id !== draft.id && c.name.trim().toLowerCase() === name.toLowerCase())) {
      return `There is already a category called "${name}".`;
    }
    if (draft.id == null) {
      const c: StaffCategory = { id: newId("cat"), name, posting: draft.posting, memberIds: [] };
      const ok = await commit([...cats, c], `Category "${name}" added. Now use Add staff to put people in it.`);
      if (ok) setActiveId(c.id);
      return ok ? null : "Unable to save.";
    }
    // Narrowing the posting drops members who no longer fit, so a category never holds a mismatch.
    const next = cats.map((c) => {
      if (c.id !== draft.id) return c;
      const memberIds = draft.posting
        ? c.memberIds.filter((id) => !personById.has(id) || personById.get(id)?.staffType === draft.posting)
        : c.memberIds;
      return { ...c, name, posting: draft.posting, memberIds };
    });
    const before = cats.find((c) => c.id === draft.id)!;
    const dropped = before.memberIds.length - next.find((c) => c.id === draft.id)!.memberIds.length;
    const ok = await commit(next, `Category "${name}" updated${dropped ? ` · ${dropped} staff with another posting taken out` : ""}.`);
    return ok ? null : "Unable to save.";
  }

  async function deleteCategory(c: StaffCategory) {
    const extra = c.memberIds.length ? ` Its ${c.memberIds.length} staff will be left without a category.` : "";
    if (!window.confirm(`Delete the category "${c.name}"?${extra}`)) return;
    const ok = await commit(cats.filter((x) => x.id !== c.id), `Category "${c.name}" deleted.`);
    if (ok && activeId === c.id) setActiveId(null);
  }

  // ---- Members ----

  /** Put people in `catId`, taking them out of any other category (one category per person). */
  async function addMembers(catId: string, ids: number[]): Promise<boolean> {
    const set = new Set(ids);
    const moved = ids.filter((id) => owner.has(id) && owner.get(id) !== catId).length;
    const next = cats.map((c) =>
      c.id === catId
        ? { ...c, memberIds: [...c.memberIds.filter((x) => !set.has(x)), ...ids] }
        : { ...c, memberIds: c.memberIds.filter((x) => !set.has(x)) },
    );
    return commit(
      next,
      `${ids.length} staff added to ${nameOf.get(catId)}${moved ? ` (${moved} moved from another category)` : ""}.`,
    );
  }

  async function removeMember(catId: string, id: number) {
    const who = personById.get(id)?.fullName ?? "This person";
    if (!window.confirm(`Remove ${who} from ${nameOf.get(catId)}?`)) return;
    await commit(
      cats.map((c) => (c.id === catId ? { ...c, memberIds: c.memberIds.filter((x) => x !== id) } : c)),
      `${who} removed from ${nameOf.get(catId)}.`,
    );
  }

  // The open category's members, searchable.
  const members = useMemo(() => {
    if (!active) return [];
    const q = search.trim().toLowerCase();
    return active.memberIds
      .map((id) => personById.get(id) ?? null)
      .filter((p): p is UserResponse => p != null)
      .filter((p) => matchesQuery(p, q))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [active, personById, search]);
  // Members whose staff record is gone or inactive — still listed so they can be removed.
  const missing = active ? active.memberIds.filter((id) => !personById.has(id)) : [];

  return (
    <PayrollShell requireAdmin>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href="/payroll/setup" className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-600 hover:bg-gray-50">
              <ArrowLeft size={14} /> Setup
            </Link>
            <div>
              <h2 className="text-lg font-semibold text-gray-800">Staff Categories</h2>
              <p className="mt-0.5 text-sm text-gray-500">Group staff (Office, Site …) so HR can work each group on its own tab. Changes save at once.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {busy && <Spinner size={14} className="text-brand-accent" />}
            <button
              onClick={() => setEditing("new")}
              className="flex items-center gap-1.5 rounded-lg bg-brand-accent px-3.5 py-2 text-sm font-semibold text-white hover:opacity-90"
            >
              <Plus size={14} /> Add category
            </button>
          </div>
        </div>
        {msg && (
          <div className={`flex items-center justify-between rounded-lg px-4 py-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-600"}`}>
            <span>{msg.text}</span>
            <button onClick={() => setMsg(null)} className="opacity-60 hover:opacity-100" aria-label="Dismiss">
              <X size={14} />
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-gray-400">
            <Spinner size={16} className="text-brand-accent" /> Loading…
          </div>
        ) : cats.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white py-14 text-center">
            <Tags size={28} className="text-gray-300" />
            <div className="text-sm font-medium text-gray-700">No staff categories</div>
            <p className="max-w-sm text-xs text-gray-500">Add one — e.g. Office Staff, Site Staff — then add staff to it.</p>
            <button onClick={() => setEditing("new")} className="mt-2 flex items-center gap-1.5 rounded-lg bg-brand-accent px-3.5 py-2 text-sm font-semibold text-white hover:opacity-90">
              <Plus size={14} /> Add category
            </button>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[300px_1fr] lg:items-start">
            {/* Categories */}
            <div className="space-y-2">
              {cats.map((c) => {
                const on = active?.id === c.id;
                return (
                  <div
                    key={c.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setActiveId(c.id)}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setActiveId(c.id)}
                    aria-current={on ? "true" : undefined}
                    className={`group cursor-pointer rounded-xl border p-3 transition-all duration-150 ${
                      on ? "border-brand-accent bg-cyan-50/50 ring-1 ring-inset ring-brand-accent/30" : "border-gray-200 bg-white hover:border-cyan-300"
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-gray-800">{c.name}</div>
                        <div className="mt-0.5 text-[11px] text-gray-500">{postingRule(c.posting)}</div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditing(c);
                        }}
                        title="Edit category"
                        aria-label={`Edit ${c.name}`}
                        className="rounded-lg p-1.5 text-gray-400 hover:bg-cyan-50 hover:text-brand-accent"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          void deleteCategory(c);
                        }}
                        title="Delete category"
                        aria-label={`Delete ${c.name}`}
                        className="rounded-lg p-1.5 text-gray-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div className="mt-2 flex items-center gap-1 text-[11px] text-gray-500">
                      <Users size={12} /> {c.memberIds.length} staff
                    </div>
                  </div>
                );
              })}
            </div>

            {/* The open category and its staff */}
            {active && (
              <div className="rounded-xl border border-gray-200 bg-white">
                <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 p-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-gray-800">
                      {active.name} <span className="font-normal text-gray-400">· {active.memberIds.length} staff</span>
                    </div>
                    <div className="text-[11px] text-gray-400">
                      {postingRule(active.posting)}. A person is in one category at a time.
                    </div>
                  </div>
                  <button
                    onClick={() => setEditing(active)}
                    className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
                  >
                    <Pencil size={13} /> Edit
                  </button>
                  <button
                    onClick={() => void deleteCategory(active)}
                    className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 size={13} /> Delete
                  </button>
                  <button
                    onClick={() => setAdding(true)}
                    className="flex items-center gap-1.5 rounded-lg bg-brand-accent px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                  >
                    <UserPlus size={13} /> Add staff
                  </button>
                </div>
                <div className="p-3">
                  <div className="mb-2 flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 focus-within:border-cyan-500">
                    <Search size={14} className="text-gray-400" />
                    <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`Search staff in ${active.name}…`} className="w-full bg-transparent text-sm outline-none" />
                    {search && (
                      <button onClick={() => setSearch("")} className="text-gray-400 hover:text-gray-600" aria-label="Clear search">
                        <X size={14} />
                      </button>
                    )}
                  </div>
                  {peopleLoading ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-400">
                      <Spinner size={14} className="text-brand-accent" /> Loading staff…
                    </div>
                  ) : members.length === 0 && missing.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 py-10 text-center">
                      <p className="text-sm text-gray-400">{search ? "No staff match." : `No staff in ${active.name} yet.`}</p>
                      {!search && (
                        <button onClick={() => setAdding(true)} className="flex items-center gap-1.5 text-sm font-medium text-brand-accent hover:underline">
                          <UserPlus size={14} /> Add staff
                        </button>
                      )}
                    </div>
                  ) : (
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-gray-100 text-left text-[11px] tracking-wide text-gray-400 uppercase">
                          <th className="px-2 py-2 font-medium">Name</th>
                          <th className="px-2 py-2 font-medium">Posting</th>
                          <th className="hidden px-2 py-2 font-medium sm:table-cell">Department</th>
                          <th className="hidden px-2 py-2 font-medium md:table-cell">Email</th>
                          <th className="px-2 py-2" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {members.map((p) => (
                          <tr key={p.id} className="hover:bg-gray-50">
                            <td className="px-2 py-2 text-gray-800">{p.fullName}</td>
                            <td className="px-2 py-2 text-gray-600">{postingLabel(p.staffType)}</td>
                            <td className="hidden px-2 py-2 text-gray-500 sm:table-cell">{p.departmentName ?? "—"}</td>
                            <td className="hidden px-2 py-2 text-gray-500 md:table-cell">{p.email ?? "—"}</td>
                            <td className="px-2 py-2 text-right">
                              <button
                                onClick={() => void removeMember(active.id, p.id)}
                                disabled={busy}
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                              >
                                <UserMinus size={13} /> Remove
                              </button>
                            </td>
                          </tr>
                        ))}
                        {!search &&
                          missing.map((id) => (
                            <tr key={id} className="text-gray-400">
                              <td className="px-2 py-2 italic" colSpan={4}>
                                Staff #{id} — no longer on payroll or inactive
                              </td>
                              <td className="px-2 py-2 text-right">
                                <button
                                  onClick={() => void removeMember(active.id, id)}
                                  disabled={busy}
                                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                                >
                                  <UserMinus size={13} /> Remove
                                </button>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {editing && (
        <CategoryDialog
          category={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSave={async (d) => {
            const err = await saveCategory(d);
            if (!err) setEditing(null);
            return err;
          }}
        />
      )}
      {adding && active && (
        <AddStaffDialog
          category={active}
          people={people}
          owner={owner}
          nameOf={nameOf}
          onClose={() => setAdding(false)}
          onAdd={async (ids) => {
            if (await addMembers(active.id, ids)) setAdding(false);
          }}
        />
      )}
    </PayrollShell>
  );
}

/** Add or edit a category: its name and which posting it takes. */
function CategoryDialog({
  category,
  onClose,
  onSave,
}: {
  category: StaffCategory | null;
  onClose: () => void;
  onSave: (d: { id: string | null; name: string; posting: Posting }) => Promise<string | null>;
}) {
  const [name, setName] = useState(category?.name ?? "");
  const [posting, setPosting] = useState<Posting>(category ? category.posting : null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const err = await onSave({ id: category?.id ?? null, name, posting });
    setSaving(false);
    if (err) setError(err);
  }

  return (
    <Modal onClose={onClose}>
      <form onSubmit={submit} className="space-y-4 p-6">
        <h3 className="text-base font-semibold text-gray-800">{category ? "Edit category" : "Add category"}</h3>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-600">Category name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Office Staff" className="input w-full" autoFocus maxLength={60} />
        </label>
        <div>
          <span className="mb-1 block text-xs font-medium text-gray-600">Who can be added</span>
          <Select value={posting ?? "ANY"} onChange={(v) => setPosting(v === "ANY" ? null : (v as "OFFICE" | "SITE"))} options={POSTING_OPTIONS} />
          {category && posting && posting !== category.posting && (
            <p className="mt-1 text-[11px] text-amber-700">Staff in this category with another posting will be taken out of it.</p>
          )}
        </div>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-lg border border-gray-200 px-3.5 py-2 text-sm text-gray-600 hover:bg-gray-50">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="rounded-lg bg-brand-accent px-3.5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {saving ? "Saving…" : category ? "Save changes" : "Add category"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Pick staff to add to a category. Only staff whose posting fits; someone in another category moves. */
function AddStaffDialog({
  category,
  people,
  owner,
  nameOf,
  onClose,
  onAdd,
}: {
  category: StaffCategory;
  people: UserResponse[];
  owner: Map<number, string>;
  nameOf: Map<string, string>;
  onClose: () => void;
  onAdd: (ids: number[]) => Promise<void>;
}) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);

  /** Why someone can't be added here, or null if they can. */
  const blockedReason = useCallback(
    (p: UserResponse): string | null => {
      if (owner.get(p.id) === category.id) return `Already in ${category.name}`;
      if (category.posting && p.staffType !== category.posting) {
        return `${postingLabel(p.staffType)} posting — this category takes ${category.posting === "OFFICE" ? "Office" : "Site"} only`;
      }
      return null;
    },
    [owner, category],
  );
  const searching = q.trim().length > 0;
  // Everyone who can be added. While searching, the search runs over all staff, so a name always
  // turns up — with the reason when that person can't be added here.
  const byName = (a: UserResponse, b: UserResponse) => a.fullName.localeCompare(b.fullName);
  const candidates = useMemo(
    () => people.filter((p) => blockedReason(p) == null && matchesQuery(p, q)).sort(byName),
    [people, blockedReason, q],
  );
  const blocked = useMemo(
    () => (searching ? people.filter((p) => blockedReason(p) != null && matchesQuery(p, q)).sort(byName) : []),
    [people, blockedReason, q, searching],
  );

  const allPicked = candidates.length > 0 && candidates.every((p) => picked.has(p.id));
  const toggle = (id: number) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Modal onClose={onClose} guardOnClose={false} wide>
      <div className="space-y-3 p-6">
        <div>
          <h3 className="text-base font-semibold text-gray-800">Add staff to {category.name}</h3>
          <p className="text-xs text-gray-500">
            {postingRule(category.posting)}. Someone already in another category is moved here.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 focus-within:border-cyan-500">
          <Search size={14} className="text-gray-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && q && (e.stopPropagation(), setQ(""))}
            placeholder="Search by name, email, phone, department…"
            className="w-full bg-transparent text-sm outline-none"
            autoFocus
          />
          {q && (
            <button onClick={() => setQ("")} className="text-gray-400 hover:text-gray-600" aria-label="Clear search">
              <X size={14} />
            </button>
          )}
        </div>
        {candidates.length === 0 && blocked.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-400">
            {searching ? `No staff called “${q.trim()}”.` : `Everyone who can join ${category.name} is already in it. Search to find anyone else.`}
          </p>
        ) : candidates.length === 0 ? null : (
          <div className="max-h-[50vh] overflow-y-auto rounded-lg border border-gray-100">
            <button
              onClick={() => setPicked(allPicked ? new Set() : new Set(candidates.map((p) => p.id)))}
              className="flex w-full items-center gap-3 border-b border-gray-100 bg-gray-50 px-3 py-2 text-left text-xs font-medium text-gray-600"
            >
              <Box on={allPicked} /> Select all {candidates.length} shown
            </button>
            {candidates.map((p) => {
              const elsewhere = owner.has(p.id) ? nameOf.get(owner.get(p.id)!) : null;
              return (
                <button
                  key={p.id}
                  onClick={() => toggle(p.id)}
                  aria-pressed={picked.has(p.id)}
                  className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-gray-50"
                >
                  <Box on={picked.has(p.id)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-gray-800">{p.fullName}</span>
                    <span className="block truncate text-[11px] text-gray-400">
                      {postingLabel(p.staffType)} · {p.departmentName ?? "No department"}
                      {p.email ? ` · ${p.email}` : ""}
                    </span>
                  </span>
                  {elsewhere && (
                    <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">Now in {elsewhere}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
        {blocked.length > 0 && (
          <div className="rounded-lg border border-gray-100">
            <div className="border-b border-gray-100 bg-gray-50 px-3 py-1.5 text-[11px] font-medium text-gray-500">
              Can&apos;t be added here ({blocked.length})
            </div>
            {blocked.map((p) => (
              <div key={p.id} className="flex items-center gap-3 px-3 py-2 opacity-70" aria-disabled="true">
                <span className="h-5 w-5 shrink-0 rounded border border-dashed border-gray-300" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-gray-700">{p.fullName}</span>
                  <span className="block truncate text-[11px] text-gray-400">
                    {postingLabel(p.staffType)} · {p.departmentName ?? "No department"}
                  </span>
                </span>
                <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-600">{blockedReason(p)}</span>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button onClick={onClose} className="rounded-lg border border-gray-200 px-3.5 py-2 text-sm text-gray-600 hover:bg-gray-50">
            Cancel
          </button>
          <button
            onClick={async () => {
              setSaving(true);
              await onAdd([...picked]);
              setSaving(false);
            }}
            disabled={picked.size === 0 || saving}
            className="flex items-center gap-1.5 rounded-lg bg-brand-accent px-3.5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            <UserPlus size={14} /> {saving ? "Adding…" : `Add ${picked.size || ""} staff`}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function Box({ on }: { on: boolean }) {
  return (
    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded transition-colors ${on ? "bg-emerald-500 text-white" : "border border-gray-300 text-transparent"}`}>
      <Check size={12} />
    </span>
  );
}
