"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { Spinner } from "@/components/Spinner";
import { useUiStore } from "@/lib/uiStore";
import { useAuthStore } from "@/lib/authStore";
import { usePayrollAccess } from "@/lib/payrollApi";
import { PAYROLL_NAV, PAYROLL_SELF_NAV } from "@/lib/payrollConfig";
import { filterNav, useCan } from "@/lib/permissions";
import type { PayrollNavNode } from "@/lib/payrollConfig";
import {
  Megaphone,
  MessagesSquare,
  Banknote,
  BarChart3,
  CalendarDays,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FileText,
  Gift,
  Grid3x3,
  Home,
  Landmark,
  LayoutGrid,
  MapPin,
  LocateFixed,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Shield,
  SlidersHorizontal,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";
import { AutoRefreshBadge } from "@/components/AutoRefreshBadge";
import { useAutoRefreshClock } from "@/lib/autoRefresh";
import { getAllQueries, getMyQueries, openQueryCount, QUERIES_CHANGED, type QueriesChangedDetail } from "@/lib/hrDeskApi";

const HR_QUERIES = "/payroll/queries";
const MY_QUERIES = "/payroll/me/queries";
/** How often the query counts are re-read while the page is in view. */
const QUERY_POLL_MS = 15_000;

/**
 * Menu counts for the two query screens: every open (not closed) query for HR, and the signed-in
 * employee's own open ones. Kept live by re-reading every {@link QUERY_POLL_MS} while the tab is
 * visible and at once when it comes back into view, on each page change, and straight from the
 * query desk when its list reloads after a reply, close or delete.
 */
function useQueryCounts(hrSide: boolean): Record<string, number> {
  const pathname = usePathname();
  const hydrated = useAuthStore((s) => s.hydrated);
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!hydrated) return;
    let live = true;
    const put = (href: string, n: number) => live && setCounts((c) => (c[href] === n ? c : { ...c, [href]: n }));
    const load = () => {
      if (document.hidden) return;
      getMyQueries().then((l) => put(MY_QUERIES, openQueryCount(l))).catch(() => {});
      if (hrSide) getAllQueries().then((l) => put(HR_QUERIES, openQueryCount(l))).catch(() => {});
    };
    load();
    const t = window.setInterval(load, QUERY_POLL_MS);
    document.addEventListener("visibilitychange", load);
    window.addEventListener("focus", load);
    return () => {
      live = false;
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", load);
      window.removeEventListener("focus", load);
    };
  }, [hydrated, hrSide, pathname]);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<QueriesChangedDetail>).detail;
      if (!d) return;
      const href = d.side === "hr" ? HR_QUERIES : MY_QUERIES;
      setCounts((c) => (c[href] === d.open ? c : { ...c, [href]: d.open }));
    };
    window.addEventListener(QUERIES_CHANGED, on);
    return () => window.removeEventListener(QUERIES_CHANGED, on);
  }, []);
  return counts;
}

/** Red count pill for a menu entry; nothing when zero. */
function CountPill({ n, className = "" }: { n?: number; className?: string }) {
  if (!n) return null;
  return (
    <span
      title={`${n} open`}
      className={`min-w-[18px] rounded-full bg-rose-500 px-1.5 text-center text-[10px] font-semibold leading-[18px] text-white tabular-nums ${className}`}
    >
      {n > 99 ? "99+" : n}
    </span>
  );
}

const ICONS: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  home: Home,
  users: Users,
  calendar: CalendarDays,
  check: CheckSquare,
  wallet: Wallet,
  banknote: Banknote,
  receipt: Receipt,
  landmark: Landmark,
  pin: MapPin,
  live: LocateFixed,
  chart: BarChart3,
  grid: LayoutGrid,
  file: FileText,
  shield: Shield,
  trophy: Trophy,
  gift: Gift,
  tiles: Grid3x3,
  sliders: SlidersHorizontal,
  megaphone: Megaphone,
  message: MessagesSquare,
};

/**
 * Payroll's own chrome: a left rail with nested sections, matching PagarBook's layout. The rail
 * adapts to the signed-in user — HR admins get the full module, everyone else gets a self-service
 * rail scoped to their own records. Pass `requireAdmin` on admin-only pages so a self-service user
 * who lands on one (via a stale link) is bounced to their own dashboard.
 */
export function PayrollShell({
  children,
  requireAdmin = false,
  requireApprove = false,
}: {
  children: React.ReactNode;
  requireAdmin?: boolean;
  /**
   * Page needs PAYROLL:APPROVE (the leave queue). Someone without it is sent to their own leave
   * screen rather than shown an "Access is denied" they can do nothing about.
   */
  requireApprove?: boolean;
}) {
  // Every Payroll screen refreshes itself every 3 minutes — never while someone is editing.
  useAutoRefreshClock();
  const pathname = usePathname();
  const router = useRouter();
  const { isAdmin, canApprove } = usePayrollAccess();
  // Wait for the session to hydrate before deciding access — on a hard page load permissions
  // aren't present for a tick, and acting early would wrongly bounce an admin off their own pages.
  const hydrated = useAuthStore((s) => s.hydrated);
  const railCollapsed = useUiStore((s) => s.payrollRailCollapsed);
  const toggleRail = useUiStore((s) => s.togglePayrollRail);

  // The Leave queue only works for approvers, so it's hidden from admins who lack the right —
  // they reach their own requests through Self Service instead.
  // Each team screen shows only if the role holds its Roles & Access feature — Leave's queue
  // included, which needs the Team Leave feature.
  const can = useCan();
  const nav = isAdmin ? filterNav(PAYROLL_NAV, can) : PAYROLL_SELF_NAV;
  const counts = useQueryCounts(isAdmin && can("PAYROLL_QUERIES"));
  // The feature this route belongs to: the longest nav href that prefixes the path (Staff covers
  // /payroll/staff/12/edit, Setup covers /payroll/setup/leave …). Before, every team page only
  // asked "any Payroll feature?", so a leave approver could open Staff, Payroll or Payments and got
  // a screen of errors instead of a redirect.
  const routeFeature = useMemo(() => featureForPath(pathname), [pathname]);

  const [open, setOpen] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const n of nav) {
      if (n.children?.some((c) => c.href && pathname.startsWith(c.href))) init[n.label] = true;
    }
    return init;
  });
  // The first render can run before the session hydrates (self nav, no groups), so the group for
  // the current page — Self Service on /payroll/me/queries — never opened and its entries
  // (Query / Problem, Inbox) looked missing. Open it once the real nav is known.
  useEffect(() => {
    const g = nav.find((n) => n.children?.some((c) => c.href && pathname.startsWith(c.href)));
    if (g) setOpen((o) => (o[g.label] ? o : { ...o, [g.label]: true }));
  }, [nav, pathname]);

  // Self-service users must not reach admin pages — send them to their own dashboard. Only act
  // once the session has hydrated, so an admin isn't redirected during the pre-hydration tick.
  const featureDenied = hydrated && requireAdmin && !!routeFeature && !can(routeFeature);
  const denied = (hydrated && requireAdmin && !isAdmin) || featureDenied;
  const approvalDenied = hydrated && requireApprove && !canApprove;
  useEffect(() => {
    if (denied) router.replace("/payroll");
    else if (approvalDenied) router.replace("/payroll/me/leave");
  }, [denied, approvalDenied, router]);
  // Hold admin content until we know the user is allowed (avoids a flash + the redirect race).
  const showContent =
    (!requireAdmin || (hydrated && isAdmin && !featureDenied)) && (!requireApprove || (hydrated && canApprove));

  const isActive = (href?: string) =>
    !!href && (href === "/payroll" ? pathname === "/payroll" : pathname.startsWith(href));

  return (
    <AppShell title="Payroll">
      <div className="animate-fade-in flex min-h-[calc(100vh-140px)] gap-4">
        <aside
          className={`hidden shrink-0 rounded-xl border border-gray-200 bg-white p-2 transition-[width] duration-200 lg:block ${
            railCollapsed ? "w-14" : "w-56"
          }`}
        >
          <button
            type="button"
            onClick={toggleRail}
            aria-label={railCollapsed ? "Expand Payroll menu" : "Collapse Payroll menu"}
            title={railCollapsed ? "Expand menu" : "Collapse menu"}
            className={`mb-1 flex h-8 items-center rounded-lg text-gray-400 transition-colors duration-150 hover:bg-gray-50 hover:text-brand-accent ${
              railCollapsed ? "w-full justify-center" : "w-full justify-end px-2"
            }`}
          >
            {railCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>
          <nav className="space-y-0.5">
            {nav.map((node) => (
              <NavItem
                key={node.label}
                node={node}
                isActive={isActive}
                counts={counts}
                collapsed={railCollapsed}
                open={!!open[node.label]}
                onToggle={() => setOpen((o) => ({ ...o, [node.label]: !o[node.label] }))}
              />
            ))}
          </nav>
        </aside>

        <div className="min-w-0 flex-1">
          <div className="-mt-1 mb-1 flex justify-end">
            <AutoRefreshBadge />
          </div>
          {showContent ? (
            <Suspense fallback={null}>{children}</Suspense>
          ) : (
            <div className="flex min-h-[300px] items-center justify-center">
              <Spinner size={18} className="text-brand-accent" />
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

/** The Roles & Access feature that owns a payroll path, from the nav config; undefined = none. */
function featureForPath(pathname: string): string | string[] | undefined {
  let best: { len: number; feature?: string | string[] } = { len: 0 };
  const walk = (nodes: readonly PayrollNavNode[]) => {
    for (const n of nodes) {
      if (n.href && n.href !== "/payroll" && pathname.startsWith(n.href) && n.href.length > best.len) {
        best = { len: n.href.length, feature: n.feature };
      }
      if (n.children) walk(n.children);
    }
  };
  walk(PAYROLL_NAV);
  return best.feature;
}

function NavItem({
  node,
  isActive,
  open,
  onToggle,
  counts,
  collapsed = false,
}: {
  node: PayrollNavNode;
  isActive: (href?: string) => boolean;
  open: boolean;
  onToggle: () => void;
  counts: Record<string, number>;
  collapsed?: boolean;
}) {
  // A group shows the sum of its entries' counts, so a closed Self Service still flags a reply.
  const count = node.href ? counts[node.href] ?? 0 : (node.children ?? []).reduce((t, c) => t + (c.href ? counts[c.href] ?? 0 : 0), 0);
  const Icon = ICONS[node.icon ?? ""] ?? FileText;
  const active = isActive(node.href);
  const childActive = node.children?.some((c) => isActive(c.href));

  if (collapsed) {
    const href = node.href ?? node.children?.find((c) => c.href)?.href ?? "#";
    return (
      <Link
        href={href}
        title={node.label}
        aria-label={node.label}
        className={`relative flex h-9 items-center justify-center rounded-lg transition-colors duration-150 ${
          active || childActive ? "bg-cyan-50 text-brand-accent" : "text-gray-500 hover:bg-gray-50"
        }`}
      >
        <Icon size={17} />
        <CountPill n={count} className="absolute -top-0.5 -right-0.5 min-w-[16px] px-1 text-[9px] leading-4" />
      </Link>
    );
  }

  if (!node.children) {
    return (
      <Link
        href={node.href ?? "#"}
        className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors duration-150 ${
          active ? "bg-cyan-50 font-medium text-brand-accent" : "text-gray-600 hover:bg-gray-50"
        }`}
      >
        <Icon size={16} />
        {node.label}
        {node.badge && (
          <span className="ml-auto rounded-full bg-emerald-100 px-1.5 text-[9px] font-semibold text-emerald-700">{node.badge}</span>
        )}
        <CountPill n={count} className={node.badge ? "" : "ml-auto"} />
      </Link>
    );
  }

  return (
    <div>
      <button
        onClick={onToggle}
        className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors duration-150 ${
          childActive ? "font-medium text-brand-accent" : "text-gray-600 hover:bg-gray-50"
        }`}
      >
        <Icon size={16} />
        <span className="flex-1 text-left">{node.label}</span>
        {!open && <CountPill n={count} />}
        {open ? <ChevronDown size={14} className="text-gray-400" /> : <ChevronRight size={14} className="text-gray-400" />}
      </button>
      {open && (
        <div className="mt-0.5 space-y-0.5 pl-6">
          {node.children.map((c) => (
            <Link
              key={c.label}
              href={c.href ?? "#"}
              className={`flex items-center justify-between rounded-lg px-3 py-1.5 text-[13px] transition-colors duration-150 ${
                isActive(c.href) ? "bg-cyan-50 font-medium text-brand-accent" : "text-gray-500 hover:bg-gray-50 hover:text-gray-800"
              }`}
            >
              <span className="truncate">{c.label}</span>
              <CountPill n={c.href ? counts[c.href] : 0} className="shrink-0" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** Shared empty state so every Payroll list reads the same. */
export function PayrollEmpty({
  icon: Icon = FileText,
  title,
  hint,
  action,
}: {
  icon?: React.ComponentType<{ size?: number }>;
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="animate-fade-in flex min-h-[280px] flex-col items-center justify-center rounded-xl border border-dashed border-gray-300 bg-white text-center">
      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-cyan-50 text-brand-accent">
        <Icon size={24} />
      </div>
      <div className="text-base font-semibold text-gray-700">{title}</div>
      {hint && <p className="mt-1 max-w-xs text-sm text-gray-400">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** A compact stat card used across the Payroll dashboards. */
export function StatCard({
  label,
  value,
  accent = "gray",
  hint,
  icon: Icon,
  href,
}: {
  label: string;
  value: string | number;
  accent?: "gray" | "green" | "rose" | "amber" | "blue" | "cyan";
  hint?: string;
  icon?: React.ComponentType<{ size?: number; className?: string }>;
  /** Opens the screen behind the number. */
  href?: string;
}) {
  const tone: Record<string, string> = {
    gray: "text-gray-800",
    green: "text-emerald-600",
    rose: "text-rose-600",
    amber: "text-amber-600",
    blue: "text-blue-600",
    cyan: "text-brand-accent",
  };
  const bg: Record<string, string> = {
    gray: "bg-gray-100 text-gray-500",
    green: "bg-emerald-50 text-emerald-600",
    rose: "bg-rose-50 text-rose-600",
    amber: "bg-amber-50 text-amber-600",
    blue: "bg-blue-50 text-blue-600",
    cyan: "bg-cyan-50 text-brand-accent",
  };
  const body = (
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs text-gray-500">{label}</div>
          {/* Long amounts ("₹1,47,686.00", "₹0.00 / ₹0.00") step down a size instead of running out of the card. */}
          <div
            title={String(value)}
            className={`mt-1 font-semibold tabular-nums break-words ${tone[accent]} ${
              String(value).length > 16 ? "text-base" : String(value).length > 10 ? "text-lg" : String(value).length > 7 ? "text-xl" : "text-2xl"
            }`}
          >
            {value}
          </div>
          {hint && <div className="mt-0.5 text-[11px] text-gray-400">{hint}</div>}
        </div>
        {Icon && (
          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${bg[accent]}`}>
            <Icon size={17} />
          </div>
        )}
      </div>
  );
  if (href) {
    return (
      <Link
        href={href}
        className="block rounded-xl border border-gray-200 bg-white p-4 transition-all duration-150 hover:-translate-y-0.5 hover:border-brand-accent hover:shadow-md"
      >
        {body}
      </Link>
    );
  }
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 transition-shadow duration-150 hover:shadow-sm">{body}</div>
  );
}
