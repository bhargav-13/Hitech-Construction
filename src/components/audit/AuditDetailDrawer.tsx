"use client";

import { Drawer } from "@/components/Drawer";
import { formatDateTime24IST } from "@/lib/datetime";
import type { AuditChange, AuditLog } from "@/lib/auditApi";
import { parseAuditDetails } from "@/lib/auditApi";

/**
 * Everything about one audit event, opened by clicking its row: a plain-language description of
 * what happened (including every field that changed, and why it failed when it did), then who,
 * when, where from, and the field-by-field before → after.
 */
export function AuditDetailDrawer({ log, projectName, onClose }: {
  log: AuditLog;
  /** The project's name when the event concerned one. */
  projectName?: string | null;
  onClose: () => void;
}) {
  const changes = parseAuditDetails(log.details);
  const failed = log.statusCode != null && log.statusCode >= 400;
  const lines = describeChanges(changes.slice(0, MAX_DESCRIBED), changes.length > 1);
  const notDescribed = changes.length - MAX_DESCRIBED;

  return (
    <Drawer title="Activity details" onClose={onClose} guardOnClose={false} width="max-w-2xl">
      <div className="space-y-5">
        <section className={`rounded-xl border p-4 ${failed ? "border-rose-200 bg-rose-50/60" : "border-cyan-100 bg-cyan-50/50"}`}>
          <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-gray-500 uppercase">Description</h3>
          <p className="text-sm leading-relaxed text-gray-800">{headline(log, projectName)}</p>
          {failed && (
            <p className="mt-2 text-sm text-rose-700">
              <span className="font-semibold">Why it failed: </span>
              {log.errorMessage || "The reason wasn't recorded for this older entry."}
            </p>
          )}
          {lines.length > 0 && (
            <ul className="mt-3 space-y-1.5 text-sm text-gray-700">
              {lines.map((l, i) => (
                <li key={i} className="flex gap-2">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-accent" />
                  <span>{l}</span>
                </li>
              ))}
              {notDescribed > 0 && (
                <li className="pl-3.5 text-xs text-gray-500">…and {notDescribed} more record{notDescribed === 1 ? "" : "s"} — every one is in Changes below.</li>
              )}
            </ul>
          )}
          {!failed && changes.length === 0 && log.entityType !== "AUTH" && (
            <p className="mt-2 text-xs text-gray-500">The individual field changes weren&apos;t recorded for this entry.</p>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-gray-500 uppercase">Details</h3>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 rounded-xl border border-gray-200 p-4 text-sm sm:grid-cols-2">
            <Item label="When" value={formatDateTime24IST(log.createdAt)} />
            <Item label="Who" value={log.actorName ?? log.actorEmail ?? "System"} />
            <Item label="Email" value={log.actorEmail} />
            <Item label="Role" value={log.actorRole} />
            <Item label="Action" value={ACTION_WORD[log.action] ?? log.action} />
            <Item label="Record" value={recordLabel(log)} />
            <Item label="Project" value={projectName ?? (log.projectId ? `#${log.projectId}` : null)} />
            <Item label="Result" value={log.statusCode == null ? null : `${failed ? "Failed" : "Success"} (${log.statusCode})`} tone={failed ? "bad" : "good"} />
            <Item label="IP address" value={formatIp(log.ipAddress)} />
            <Item label="Device" value={device(log.userAgent)} />
            <Item label="Request" value={log.httpMethod && log.path ? `${log.httpMethod} ${log.path}` : null} mono wide />
            <Item label="Entry no." value={`#${log.id}`} />
          </dl>
        </section>

        {changes.length > 0 && (
          <section>
            <h3 className="mb-2 text-xs font-semibold tracking-wide text-gray-500 uppercase">
              Changes · {changes.length} record{changes.length === 1 ? "" : "s"}
            </h3>
            <ChangeTables changes={changes} />
          </section>
        )}
      </div>
    </Drawer>
  );
}

/** Records written out in the description; the Changes tables below always list all of them. */
const MAX_DESCRIBED = 6;

const ACTION_WORD: Record<string, string> = {
  CREATE: "Create", UPDATE: "Update", DELETE: "Delete", LOGIN: "Sign in", LOGOUT: "Sign out",
};

function Item({ label, value, mono, wide, tone }: {
  label: string; value: string | null | undefined; mono?: boolean; wide?: boolean; tone?: "good" | "bad";
}) {
  const color = tone === "bad" ? "text-rose-700" : tone === "good" ? "text-emerald-700" : "text-gray-800";
  return (
    <div className={`min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
      <dt className="text-xs text-gray-400">{label}</dt>
      <dd className={`break-words ${mono ? "font-mono text-xs" : ""} ${value ? color : "text-gray-300"}`}>{value || "—"}</dd>
    </div>
  );
}

/** "Super Admin created Celebration #1 “Test Day” and 12 more records." */
export function headline(log: AuditLog, projectName?: string | null): string {
  const who = log.actorName ?? log.actorEmail ?? "The system";
  const failed = log.statusCode != null && log.statusCode >= 400;
  const where = projectName ? ` in project ${projectName}` : "";
  if (log.action === "LOGIN") {
    return failed
      ? `${log.actorEmail ?? "Someone"} tried to sign in, but it failed.`
      : `${who} signed in${log.ipAddress ? ` from ${formatIp(log.ipAddress)}` : ""}${device(log.userAgent) ? ` using ${device(log.userAgent)}` : ""}.`;
  }
  if (log.action === "LOGOUT") return `${who} signed out.`;

  const verb = { CREATE: "create", UPDATE: "update", DELETE: "delete" }[log.action] ?? "change";
  const changes = parseAuditDetails(log.details);
  if (failed || changes.length === 0) {
    // The server's own line already says it properly ("Applied for leave", "Approved purchase order #12").
    if (log.summary) {
      const what = log.summary.replace(/ \(failed\)$/, "");
      const line = what.charAt(0).toLowerCase() + what.slice(1);
      return failed ? `${who} tried this, but it failed: ${line}${where}.` : `${who} ${line}${where}.`;
    }
    const thing = recordLabel(log)?.toLowerCase() ?? "a record";
    return failed ? `${who} tried to ${verb} ${article(thing)}${where}, but it failed.` : `${who} ${past(verb)} ${article(thing)}${where}.`;
  }
  const first = changes[0];
  const firstText = `${first.entity}${first.id ? ` #${first.id}` : ""}${first.label ? ` “${first.label}”` : ""}`;
  const more = changes.length - 1;
  return `${who} ${past(OP_VERB[first.op] ?? verb)} ${firstText}${where}${more > 0 ? ` and ${more} more record${more === 1 ? "" : "s"} (listed below)` : ""}.`;
}

const OP_VERB: Record<string, string> = { CREATE: "create", UPDATE: "update", DELETE: "delete" };
const past = (v: string) => (v.endsWith("e") ? `${v}d` : `${v}ed`);
const article = (thing: string) => (/^[a-z]/.test(thing) && !thing.includes("#") ? `${/^[aeiou]/.test(thing) ? "an" : "a"} ${thing}` : thing);

/** Each change as a sentence: "Title set to “Test Day”", "Status changed from Pending to Approved". */
export function describeChanges(changes: AuditChange[], many = changes.length > 1): string[] {
  const out: string[] = [];
  for (const c of changes) {
    const name = `${c.entity}${c.id ? ` #${c.id}` : ""}${c.label ? ` “${c.label}”` : ""}`;
    const prefix = many ? `${name}: ` : "";
    if (c.op === "DELETE") { out.push(`${name} was deleted.`); continue; }
    if (c.op === "CREATE" && many) { out.push(`${name} was created${c.fields.length ? ` with ${fieldList(c)}` : ""}.`); continue; }
    if (c.fields.length === 0) { out.push(`${name} was ${c.op === "CREATE" ? "created" : "updated"}.`); continue; }
    for (const f of c.fields) {
      const field = cap(f.field);
      if (c.op === "CREATE" || f.from == null) out.push(`${prefix}${field} set to ${q(f.to)}.`);
      else if (f.to == null) out.push(`${prefix}${field} cleared (was ${q(f.from)}).`);
      else out.push(`${prefix}${field} changed from ${q(f.from)} to ${q(f.to)}.`);
    }
  }
  return out;
}

function fieldList(c: AuditChange): string {
  return c.fields.map((f) => `${f.field} ${q(f.to)}`).join(", ");
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const q = (raw: string | null) => {
  const v = pretty(raw);
  return v == null || v === "" ? "empty" : `“${v.length > 120 ? `${v.slice(0, 120)}…` : v}”`;
};

/** "2026-12-15 16:41:07.966653600" → "2026-12-15 16:41:07": the database's fractions of a second are noise. */
function pretty(v: string | null): string | null {
  return v == null ? v : v.replace(/^(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2})\.\d+$/, "$1");
}

function recordLabel(log: AuditLog): string | null {
  if (!log.entityType) return null;
  const name = log.entityType.charAt(0) + log.entityType.slice(1).toLowerCase().replace(/_/g, " ");
  return log.entityId ? `${name} #${log.entityId}` : name;
}

function formatIp(ip: string | null): string | null {
  if (!ip) return null;
  return ip === "0:0:0:0:0:0:0:1" || ip === "::1" ? "127.0.0.1" : ip;
}

/** "Chrome on Windows", "Hitech app on Android", from the browser's user-agent. */
export function device(ua: string | null): string | null {
  if (!ua) return null;
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iOS/i.test(ua) ? "iPhone / iPad" : /Windows/i.test(ua) ? "Windows"
    : /Mac OS X|Macintosh/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : null;
  const app = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome"
    : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari"
    : /okhttp|Dart|Expo|ReactNative|CFNetwork/i.test(ua) ? "Hitech app" : /curl|PostmanRuntime|python/i.test(ua) ? "a script / API tool" : null;
  if (app && os) return `${app} on ${os}`;
  return app ?? os ?? ua.slice(0, 60);
}

/** The records one call changed, each with its fields before → after. */
export function ChangeTables({ changes }: { changes: AuditChange[] }) {
  return (
    <div className="space-y-2.5">
      {changes.map((c, i) => (
        <div key={i} className="rounded-lg border border-gray-200 bg-white">
          <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 px-3 py-2 text-xs">
            <span className={`rounded px-1.5 py-0.5 font-semibold ${
              c.op === "CREATE" ? "bg-emerald-50 text-emerald-700" : c.op === "DELETE" ? "bg-rose-50 text-rose-700" : "bg-blue-50 text-blue-700"}`}>
              {c.op === "CREATE" ? "Created" : c.op === "DELETE" ? "Deleted" : "Updated"}
            </span>
            <span className="font-semibold text-gray-800">{c.entity}{c.id && ` #${c.id}`}</span>
            {c.label && <span className="truncate text-gray-500">“{c.label}”</span>}
          </div>
          {c.fields.length > 0 ? (
            <table className="w-full text-xs">
              <thead className="text-left text-[10px] tracking-wide text-gray-400 uppercase">
                <tr>
                  <th className="w-1/4 px-3 py-1.5 font-medium">Field</th>
                  {c.op === "UPDATE" && <th className="px-3 py-1.5 font-medium">Before</th>}
                  <th className="px-3 py-1.5 font-medium">{c.op === "UPDATE" ? "After" : "Value"}</th>
                </tr>
              </thead>
              <tbody>
                {c.fields.map((f, j) => (
                  <tr key={j} className="border-t border-gray-50 align-top">
                    <td className="px-3 py-1.5 font-medium text-gray-600 capitalize">{f.field}</td>
                    {c.op === "UPDATE" && <td className="px-3 py-1.5 break-all text-rose-700/90 line-through decoration-rose-300">{pretty(f.from) ?? "—"}</td>}
                    <td className="px-3 py-1.5 break-all text-emerald-800">{pretty(f.to) ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="px-3 py-2 text-xs text-gray-400">{c.op === "DELETE" ? "The record was removed." : "No field details."}</p>
          )}
        </div>
      ))}
    </div>
  );
}
