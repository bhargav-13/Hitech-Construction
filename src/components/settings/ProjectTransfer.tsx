"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, ArrowRightLeft, Check, History, TriangleAlert } from "lucide-react";
import { Select } from "@/components/Select";
import { Spinner } from "@/components/Spinner";
import { apiRequest } from "@/lib/api";
import { useCompanies, useCompanyScope } from "@/lib/companyScope";
import { useProjects } from "@/lib/useProjects";

/**
 * Settings ▸ Companies ▸ Move a project to another company (Super Admin).
 *
 * Two steps, on purpose: "Check what will move" runs the real move on the server and rolls it
 * back, so the list shown is exactly what the second button will do. Nothing changes until
 * "Move project" is pressed after typing the project's name.
 */

interface Line {
  module: string;
  label: string;
  count: number;
}

interface TransferResult {
  projectId: number;
  projectName: string;
  fromCompany: string | null;
  toCompanyId: number;
  toCompany: string;
  applied: boolean;
  moved: Line[];
  masters: Line[];
  staying: Line[];
  warnings: string[];
}

interface HistoryRow {
  id: number;
  projectId: number;
  projectName: string | null;
  fromCompany: string | null;
  toCompany: string | null;
  byName: string | null;
  at: string | null;
  rows: number;
}

const num = (n: number) => n.toLocaleString("en-IN");

/** Lines grouped under their module, in the order the server sent them. */
function byModule(lines: Line[]): [string, Line[]][] {
  const groups = new Map<string, Line[]>();
  for (const l of lines) groups.set(l.module, [...(groups.get(l.module) ?? []), l]);
  return [...groups.entries()];
}

function LineList({ lines }: { lines: Line[] }) {
  return (
    <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {byModule(lines).map(([module, list]) => (
        <div key={module}>
          <div className="mb-1 text-[11px] font-semibold tracking-wide text-gray-400 uppercase">{module}</div>
          <ul className="space-y-0.5 text-sm">
            {list.map((l) => (
              <li key={l.label} className="flex items-baseline justify-between gap-3">
                <span className="text-gray-600">{l.label}</span>
                <span className="font-medium text-gray-900 tabular-nums">{num(l.count)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function ProjectTransfer() {
  const { companies } = useCompanies();
  const companyId = useCompanyScope((s) => s.companyId);
  const { projects, loading } = useProjects();
  const [projectId, setProjectId] = useState("");
  const [toId, setToId] = useState("");
  const [preview, setPreview] = useState<TransferResult | null>(null);
  const [done, setDone] = useState<TransferResult | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState<"check" | "move" | null>(null);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<HistoryRow[]>([]);

  const here = companies.find((c) => c.id === companyId) ?? null;
  const targets = useMemo(() => companies.filter((c) => c.enabled && c.id !== companyId), [companies, companyId]);
  // With one other company there is nothing to choose.
  const target = toId || (targets.length === 1 ? String(targets[0].id) : "");
  const project = projects.find((p) => p.id === projectId) ?? null;

  useEffect(() => {
    let off = false;
    apiRequest<HistoryRow[]>("/api/v1/project-transfers")
      .then((rows) => !off && setHistory(rows))
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [done]);

  function reset() {
    setPreview(null);
    setTyped("");
    setError("");
  }

  async function check() {
    if (!projectId || !target) return;
    setBusy("check");
    reset();
    try {
      setPreview(await apiRequest<TransferResult>(`/api/v1/project-transfers/preview?projectId=${projectId}&toCompanyId=${target}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't check this project.");
    } finally {
      setBusy(null);
    }
  }

  async function move() {
    if (!preview) return;
    setBusy("move");
    setError("");
    try {
      const res = await apiRequest<TransferResult>("/api/v1/project-transfers", {
        method: "POST",
        body: { projectId: preview.projectId, toCompanyId: preview.toCompanyId },
      });
      setDone(res);
      setPreview(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The project could not be moved. Nothing was changed.");
    } finally {
      setBusy(null);
    }
  }

  const nameMatches = preview != null && typed.trim().toLowerCase() === preview.projectName.trim().toLowerCase();
  const movedTotal = (r: TransferResult) => r.moved.reduce((n, l) => n + l.count, 0);

  return (
    <div className="mt-6 rounded-xl border border-gray-200 bg-white p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cyan-50 text-brand-accent">
          <ArrowRightLeft size={17} />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-gray-900">Move a project to another company</h3>
          <p className="mt-0.5 text-sm text-gray-500">
            The project goes to the other company with everything booked on it — BOQ and targets, tasks, tender, bills and
            payments, RFQs and work orders, its site store, equipment, assets issued to it, staff attendance, files and
            approvals.
          </p>
        </div>
      </div>

      {done ? (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50/60 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
            <Check size={16} /> {done.projectName} is now in {done.toCompany}
          </div>
          <p className="mt-1 text-sm text-emerald-700/80">
            {num(movedTotal(done))} records moved. Switch to {done.toCompany} from the company picker to open it.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="mt-3 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50"
          >
            Refresh this page
          </button>
        </div>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <div className="min-w-[16rem] flex-1">
              <div className="mb-1 text-xs text-gray-500">Project in {here?.name ?? "this company"}</div>
              <Select
                value={projectId}
                onChange={(v) => {
                  setProjectId(v);
                  reset();
                }}
                options={projects.map((p) => ({ value: p.id, label: p.name }))}
                placeholder={loading ? "Loading projects…" : "Choose a project"}
                searchable
                disabled={busy != null}
              />
            </div>
            <ArrowRight size={16} className="mb-2.5 hidden shrink-0 text-gray-300 sm:block" />
            <div className="min-w-[12rem]">
              <div className="mb-1 text-xs text-gray-500">Move to</div>
              <Select
                value={target}
                onChange={(v) => {
                  setToId(v);
                  reset();
                }}
                options={targets.map((c) => ({ value: String(c.id), label: c.name }))}
                placeholder={targets.length ? "Choose a company" : "No other company"}
                disabled={busy != null || targets.length === 0}
              />
            </div>
            <button
              onClick={() => void check()}
              disabled={!projectId || !target || busy != null}
              className="flex h-9 items-center gap-2 rounded-lg border border-brand-accent px-3.5 text-sm font-medium text-brand-accent transition-colors hover:bg-cyan-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy === "check" && <Spinner size={14} />} Check what will move
            </button>
          </div>

          {error && <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}

          {preview && (
            <div className="mt-4 space-y-4 rounded-lg border border-gray-200 bg-gray-50/60 p-4">
              <div className="text-sm text-gray-700">
                <span className="font-semibold text-gray-900">{preview.projectName}</span> · {preview.fromCompany} →{" "}
                <span className="font-semibold text-gray-900">{preview.toCompany}</span> · {num(movedTotal(preview))} records
              </div>

              <div>
                <div className="mb-2 text-xs font-semibold text-gray-700">Moves with the project</div>
                <LineList lines={preview.moved} />
              </div>

              {preview.masters.length > 0 && (
                <div className="border-t border-gray-200 pt-3">
                  <div className="text-xs font-semibold text-gray-700">Parties, items and accounts the project uses</div>
                  <p className="mt-0.5 mb-2 text-xs text-gray-500">
                    Matched by name (parties also by GSTIN). A copy starts with no opening balance and no stock;{" "}
                    {preview.fromCompany} keeps its own.
                  </p>
                  <LineList lines={preview.masters} />
                </div>
              )}

              {preview.staying.length > 0 && (
                <div className="border-t border-gray-200 pt-3">
                  <div className="text-xs font-semibold text-gray-700">Stays with {preview.fromCompany}</div>
                  <p className="mt-0.5 mb-2 text-xs text-gray-500">
                    Attendance, site staff and assets move with the project. Only what can't be split stays: salary
                    already paid, a day the person already has in the other company, and another store's stock book.
                  </p>
                  <LineList lines={preview.staying} />
                </div>
              )}

              {preview.warnings.length > 0 && (
                <ul className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                  {preview.warnings.map((w) => (
                    <li key={w} className="flex gap-2">
                      <TriangleAlert size={15} className="mt-0.5 shrink-0" /> {w}
                    </li>
                  ))}
                </ul>
              )}

              <div className="border-t border-gray-200 pt-3">
                <label htmlFor="transfer-confirm" className="text-xs text-gray-600">
                  Type the project name to confirm: <span className="font-medium text-gray-900">{preview.projectName}</span>
                </label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  <input
                    id="transfer-confirm"
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    placeholder={project?.name ?? "Project name"}
                    autoComplete="off"
                    className="input h-9 min-w-[16rem] flex-1"
                  />
                  <button
                    onClick={() => void move()}
                    disabled={!nameMatches || busy != null}
                    className="flex h-9 items-center gap-2 rounded-lg bg-brand-accent px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {busy === "move" && <Spinner size={14} />} Move project to {preview.toCompany}
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-gray-400">It can be moved back later the same way.</p>
              </div>
            </div>
          )}
        </>
      )}

      {history.length > 0 && (
        <div className="mt-5 border-t border-gray-100 pt-3">
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-gray-400 uppercase">
            <History size={12} /> Past moves
          </div>
          <ul className="divide-y divide-gray-50 text-sm">
            {history.slice(0, 8).map((h) => (
              <li key={h.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-1.5">
                <span className="text-gray-700">
                  <span className="font-medium text-gray-900">{h.projectName ?? `Project ${h.projectId}`}</span> · {h.fromCompany ?? "—"} →{" "}
                  {h.toCompany ?? "—"}
                </span>
                <span className="text-xs text-gray-400">
                  {h.at?.slice(0, 10)} · {h.byName ?? "—"} · {num(h.rows)} records
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
