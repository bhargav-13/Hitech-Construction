"use client";

import { FitText } from "@/components/FitText";
import { Spinner } from "@/components/Spinner";
import { bookDate } from "@/lib/format";
import { num2, unitShort } from "@/lib/equipmentApi";
import type { Equipment, PaperStatus, ServiceStatus } from "@/lib/equipmentApi";

/** Small pieces every Equipment screen shares. */

const AMBER = "bg-amber-50 text-amber-700";
const ROSE = "bg-rose-50 text-rose-700";
const GREEN = "bg-emerald-50 text-emerald-700";

export const Tag = ({ tone, title, children }: { tone: string; title?: string; children: React.ReactNode }) => (
  <span title={title} className={`inline-block rounded-md px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${tone}`}>{children}</span>
);

export const OwnerTag = ({ e }: { e: Equipment }) => <Tag tone={e.ownership === "RENTED" ? "bg-sky-50 text-sky-700" : GREEN}>{e.ownership === "RENTED" ? "Rented" : "Owned"}</Tag>;

const SERVICE: Record<ServiceStatus, [string, string]> = {
  UNDER_SERVICE: ["Under service", AMBER], OVERDUE: ["Service overdue", ROSE], DUE_SOON: ["Service due soon", AMBER], OK: ["Service OK", GREEN], NOT_SET: ["No service plan", "bg-gray-100 text-gray-500"],
};
export function ServiceTag({ e, always = false }: { e: Equipment; always?: boolean }) {
  const s = e.service;
  if (!always && (s.status === "OK" || s.status === "NOT_SET")) return null;
  const run = e.serviceEveryUsage && s.usedSince != null ? `${num2(s.usedSince)} of ${num2(e.serviceEveryUsage)} ${unitShort(e.unit)} since the last service` : "";
  return <Tag tone={SERVICE[s.status][1]} title={[run, s.dueOn ? `due ${bookDate(s.dueOn)}` : ""].filter(Boolean).join(", ") || undefined}>{SERVICE[s.status][0]}</Tag>;
}

export function PaperTag({ status, always = false }: { status: PaperStatus | null; always?: boolean }) {
  if (!status || (status === "OK" && !always)) return null;
  return <Tag tone={status === "EXPIRED" ? ROSE : status === "EXPIRING" ? AMBER : GREEN}>{status === "EXPIRED" ? "Paper expired" : status === "EXPIRING" ? "Paper expiring" : "Valid"}</Tag>;
}

export const IDLE_AFTER = 7;
/** Everything about a machine that needs somebody to act. */
export function Alerts({ e }: { e: Equipment }) {
  return (
    <span className="flex flex-wrap gap-1">
      <ServiceTag e={e} />
      <PaperTag status={e.paperStatus} />
      {e.overConsuming && <Tag tone={ROSE} title="Burning over 15% more than expected">High fuel use</Tag>}
      {e.active && e.idleDays != null && e.idleDays >= IDLE_AFTER && <Tag tone={AMBER} title="On site with no reading and no shift">Idle {e.idleDays} days</Tag>}
      {e.remainingFuel != null && Number(e.remainingFuel) < 0 && <Tag tone={ROSE} title="More was burnt than put in: a fill is missing, or the mileage is wrong">Fuel below zero</Tag>}
    </span>
  );
}

export function Remaining({ e }: { e: Equipment }) {
  if (e.remainingFuel == null) return <span className="text-gray-400" title="Set the expected mileage, or enter fuel burnt on the readings">Not known</span>;
  return <span className={Number(e.remainingFuel) < 0 ? "font-medium text-rose-600" : ""}>{num2(e.remainingFuel)} L</span>;
}

export function Stat({ label, value, hint, onClick }: { label: string; value: string; hint?: string; onClick?: () => void }) {
  const Box = onClick ? "button" : "div";
  return (
    <Box onClick={onClick} className={`rounded-xl border border-gray-200 bg-white p-3 text-left ${onClick ? "transition-colors hover:border-brand-accent" : ""}`}>
      <div className="text-xs text-gray-500">{label}</div>
      <FitText className="mt-1 text-lg font-semibold text-gray-900">{value}</FitText>
      {hint && <div className="text-[11px] text-gray-400">{hint}</div>}
    </Box>
  );
}

export const Loading = ({ what }: { what: string }) => (
  <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white py-16 text-sm text-gray-400">
    <Spinner size={16} className="text-brand-accent" /> Loading {what}…
  </div>
);
export const Problem = ({ text }: { text: string }) => <div className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-600">{text}</div>;
export const Empty = ({ title, children }: { title: string; children?: React.ReactNode }) => (
  <div className="rounded-xl border border-dashed border-gray-300 bg-white px-4 py-14 text-center">
    <p className="text-sm font-medium text-gray-700">{title}</p>
    {children && <div className="mt-1 text-xs text-gray-400">{children}</div>}
  </div>
);
export const Dash = () => <span className="text-gray-300">—</span>;

export function Tabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[] }) {
  return (
    <div className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg bg-gray-100 p-1">
      {options.map((o) => (
        <button key={o.value} onClick={() => onChange(o.value)} className={`rounded-md px-3 py-1.5 text-sm whitespace-nowrap transition-colors ${value === o.value ? "bg-white font-medium text-brand-accent shadow-sm" : "text-gray-500 hover:text-gray-800"}`}>
          {o.label}{o.count ? <span className="ml-1.5 rounded-full bg-gray-200 px-1.5 text-[11px] text-gray-600">{o.count}</span> : null}
        </button>
      ))}
    </div>
  );
}
