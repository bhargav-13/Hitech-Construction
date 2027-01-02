"use client";

import { useEffect, useState } from "react";
import { Drawer } from "@/components/Drawer";
import { Spinner } from "@/components/Spinner";
import { ApiError, getClaimLimitsApi, setClaimLimitApi } from "@/lib/api";
import type { ClaimLimitApi } from "@/lib/api";
import { useAuthStore } from "@/lib/authStore";

/**
 * Payroll > Payments > No-approval limits: how much each person may claim as an expense without
 * anyone approving it. Blank = every claim waits for approval. Applies to new claims only.
 */
export function ClaimLimitsDrawer({ onClose }: { onClose: () => void }) {
  const me = useAuthStore((s) => s.user);
  const isSuperAdmin = me?.role?.name?.trim().toLowerCase() === "super admin";
  const [rows, setRows] = useState<ClaimLimitApi[] | null>(null);
  const [draft, setDraft] = useState<Record<number, string>>({});
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getClaimLimitsApi()
      .then(setRows)
      .catch((err) => { setError(err instanceof ApiError ? err.message : "Unable to load the limits."); setRows([]); });
  }, []);

  const shownValue = (r: ClaimLimitApi) => draft[r.userId] ?? (r.limit == null ? "" : String(r.limit));
  const changed = (rows ?? []).filter((r) => r.userId in draft && (Number(draft[r.userId]) || 0) !== Number(r.limit ?? 0));

  async function save() {
    if (changed.length === 0) { onClose(); return; }
    if (changed.some((r) => Number(draft[r.userId]) < 0)) { setError("A limit can't be negative."); return; }
    setSaving(true);
    setError("");
    try {
      for (const r of changed) {
        const saved = await setClaimLimitApi(r.userId, Number(draft[r.userId]) || null);
        setRows((list) => (list ?? []).map((x) => (x.userId === saved.userId ? saved : x)));
      }
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to save the limits.");
      setSaving(false);
    }
  }

  const q = search.trim().toLowerCase();
  const visible = (rows ?? []).filter((r) => !q || r.memberName.toLowerCase().includes(q));

  return (
    <Drawer title="Expense claims without approval" onClose={onClose} onSave={save} saveLabel={saving ? "Saving…" : "Save"} width="max-w-md">
      <div className="space-y-4">
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}
        <p className="text-sm text-gray-500">
          A claim up to this amount is approved as soon as it is submitted. Leave it blank if every claim needs approval.
          The limit is for each claim, and applies to new claims only.
        </p>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search staff" className="input" />
        {rows === null ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-400"><Spinner size={16} className="text-brand-accent" /> Loading…</div>
        ) : (
          <div className="divide-y divide-gray-100 rounded-xl border border-gray-200">
            {visible.map((r) => {
              const own = r.userId === me?.id && !isSuperAdmin;
              return (
                <label key={r.userId} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0 truncate text-sm text-gray-800">
                    {r.memberName}
                    {own && <span className="ml-1.5 text-xs text-gray-400">set by someone else</span>}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-sm text-gray-500">
                    ₹
                    <input
                      type="number"
                      min={0}
                      value={shownValue(r)}
                      disabled={own}
                      placeholder="No limit set"
                      aria-label={`No-approval limit for ${r.memberName}`}
                      onChange={(e) => setDraft((d) => ({ ...d, [r.userId]: e.target.value }))}
                      className="input w-32 text-right disabled:bg-gray-50"
                    />
                  </span>
                </label>
              );
            })}
            {visible.length === 0 && <div className="px-3 py-8 text-center text-sm text-gray-400">No staff found.</div>}
          </div>
        )}
      </div>
    </Drawer>
  );
}
