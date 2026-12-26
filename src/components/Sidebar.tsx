"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutGrid,
  FileText,
  Gavel,
  Building2,
  CalendarCheck,
  Wallet,
  CreditCard,
  Contact,
  ClipboardList,
  Warehouse,
  Wrench,
  Tag,
  BookOpen,
  Settings,
  Layers,
  ListChecks,
  ScrollText,
  Receipt,
  MapPin,
  ListTodo,
  LocateFixed,
  LogOut,
  BadgeCheck,
  LifeBuoy,
  LayoutTemplate,
  Sparkles,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Rocket,
} from "lucide-react";
import { NAV_BREAK_AFTER, NAV_MODULE, NAV_ANY_MODULE } from "@/lib/nav";
import { NAV_GROUPS } from "@/lib/naming";
import { activeChild, childrenFor, type NavChild } from "@/lib/navChildren";
import type { NavItem } from "@/lib/types";
import { useAppStore } from "@/lib/store";
import { useAuthStore } from "@/lib/authStore";
import { useNotifications } from "@/lib/notifications";
import { useCan } from "@/lib/permissions";
import { useApprovalInboxCount } from "@/lib/approvals";
import { projectAvatarColor, projectInitials } from "@/lib/projectHelpers";
import { CompanySwitcher } from "@/components/CompanySwitcher";
import { useCompanies, companyAccent } from "@/lib/companyScope";
import { POWERED_BY, WHITE_LABEL } from "@/lib/brand";
import { openFeatureShowcase } from "@/components/FeatureShowcase";

/** By route, so a menu item keeps its icon whatever it is called on this build. */
const ICONS: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  "/": LayoutGrid,
  "/tender": Gavel,
  "/report": FileText,
  "/project": Building2,
  "/team-schedule": CalendarCheck,
  "/finance": Wallet,
  "/payroll": CreditCard,
  "/payroll/live": LocateFixed,
  "/crm": Contact,
  "/procurement": ClipboardList,
  "/warehouse": Warehouse,
  "/equipment": Wrench,
  "/asset": Tag,
  "/library": BookOpen,
  "/settings": Settings,
  "/services": Layers,
  "/taskopad": ListChecks,
  "/audit": ScrollText,
  "/vyapar": Receipt,
  "/approvals": BadgeCheck,
  "/help": LifeBuoy,
  "/templates": LayoutTemplate,
  "/guide": CircleHelp,
  "/coming-soon": Rocket,
};

/**
 * Whether the menu was open a moment ago. Every page draws its own sidebar, so without this the menu
 * would snap shut under the pointer on each click and slide open again.
 */
let wasOpen = false;

export function Sidebar() {
  const pathname = usePathname();
  // The sidebar is a slim strip of icons. Resting the pointer on it slides the whole menu open over
  // the page (names, sub-menus and all) and moving away folds it back, so the page never jumps.
  const [open, setOpenState] = useState(wasOpen);
  const boxRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);
  const setOpen = useCallback((next: boolean) => {
    wasOpen = next;
    setOpenState(next);
  }, []);
  // A short wait both ways: brushing past does not open it, slipping off for a moment does not close it.
  const setOpenSoon = useCallback(
    (next: boolean) => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setOpen(next), next ? 120 : 260);
    },
    [setOpen],
  );
  useEffect(() => {
    // Arrived open from the last page, but the pointer has since moved away.
    const t = window.setTimeout(() => {
      if (wasOpen && !boxRef.current?.matches(":hover")) setOpen(false);
    }, 500);
    return () => {
      window.clearTimeout(t);
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [setOpen]);

  const currentUserId = useAppStore((s) => s.currentUserId);
  const users = useAppStore((s) => s.users);
  const logout = useAppStore((s) => s.logout);
  const authUser = useAuthStore((s) => s.user);
  const authLogout = useAuthStore((s) => s.logout);
  // Prefer the real session; the mock user backs the screens that have not been migrated.
  const currentUser = users.find((u) => u.id === currentUserId);
  const displayName = authUser?.fullName ?? currentUser?.name ?? "";
  const displayRole = authUser?.role.name ?? currentUser?.role ?? "";
  const can = useCan();
  const perms = authUser?.permissions ?? [];
  // Only what the role can open: no permission, no menu item.
  const allowed = (item: NavItem) => {
    if (!authUser) return true;
    const any = NAV_ANY_MODULE[item.href];
    if (any) return authUser.role.name === "Super Admin" || any.some((m) => perms.includes(`${m}:VIEW`));
    const mod = NAV_MODULE[item.href];
    return !mod || perms.includes(`${mod}:VIEW`);
  };
  const groups = NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter(allowed) })).filter((g) => g.items.length > 0);
  const flat = groups.flatMap((g) => g.items);
  // The longest route the path starts with, so /payroll/live lights the map and not Payroll as well.
  const activeHref = flat
    .filter((i) => (i.href === "/" ? pathname === "/" : pathname === i.href || pathname.startsWith(`${i.href}/`)))
    .reduce<string | null>((best, i) => (!best || i.href.length > best.length ? i.href : best), null);

  const { unread: taskUnread } = useNotifications();
  const approvalCount = useApprovalInboxCount((s) => s.count);
  const refreshApprovals = useApprovalInboxCount((s) => s.refresh);
  useEffect(() => {
    if (!authUser) return;
    void refreshApprovals();
    const t = window.setInterval(() => void refreshApprovals(), 60_000);
    return () => window.clearInterval(t);
  }, [authUser, refreshApprovals]);
  // The firm being worked in paints the strip down the outer edge.
  const { active: activeCompany } = useCompanies();
  const accentBar = companyAccent(activeCompany).bar;

  // The menu scrolls without a scrollbar, so a fade and a small arrow say there is more.
  const navRef = useRef<HTMLElement>(null);
  const [more, setMore] = useState({ up: false, down: false });
  const measureMore = useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    const up = el.scrollTop > 4;
    const down = el.scrollTop + el.clientHeight < el.scrollHeight - 4;
    setMore((m) => (m.up === up && m.down === down ? m : { up, down }));
  }, []);
  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const watch = new ResizeObserver(measureMore);
    watch.observe(el);
    if (el.firstElementChild) watch.observe(el.firstElementChild);
    // A tab opened in the background draws no frames, so measure once without waiting for one.
    const first = window.setTimeout(measureMore, 0);
    return () => {
      watch.disconnect();
      window.clearTimeout(first);
    };
  }, [measureMore, flat.length]);
  const scrollNav = (by: number) => navRef.current?.scrollBy({ top: by, behavior: "smooth" });

  // A module with screens of its own opens in place. The one being worked in starts open.
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const isExpanded = (href: string) => openGroups[href] ?? href === activeHref;

  async function handleLogout() {
    await authLogout();
    logout();
    // A full page load, not a route change: every in-memory store goes with it, so the next person
    // to sign in on this browser never sees what the last one had loaded.
    window.location.replace("/login");
  }

  /** Words slide in beside icons that stay exactly where they are. */
  const word = `whitespace-nowrap transition-[opacity,transform] duration-200 ease-out ${
    open ? "translate-x-0 opacity-100 delay-75" : "pointer-events-none -translate-x-2 opacity-0"
  }`;
  const signedIn = !!(authUser || currentUser);

  return (
    // The page is laid out against this box, which never changes width; the menu floats inside it.
    <div
      ref={boxRef}
      className="relative z-40 h-full w-[76px] flex-shrink-0"
      onMouseEnter={() => setOpenSoon(true)}
      onMouseLeave={() => setOpenSoon(false)}
      // Keyboard: tabbing in opens it, tabbing out closes it.
      onFocus={() => setOpenSoon(true)}
      onBlur={() => setOpenSoon(false)}
    >
      <aside
        data-app-sidebar
        className={`absolute inset-y-0 left-0 flex flex-col overflow-hidden border-r border-sidebar-border bg-sidebar-bg text-sidebar-text transition-[width,box-shadow] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${
          open ? "w-[272px] shadow-[12px_0_40px_rgba(2,12,27,0.35)]" : "w-[76px]"
        }`}
      >
        <span aria-hidden className={`absolute inset-y-0 left-0 w-[3px] ${accentBar}`} />
        <div className="px-3 py-4">
          <CompanySwitcher collapsed={!open} />
        </div>

        <div className="relative flex min-h-0 flex-1 flex-col">
          <nav ref={navRef} onScroll={measureMore} className="no-scrollbar flex-1 overflow-x-hidden overflow-y-auto px-3 pb-3">
            <ul className="space-y-0.5">
              {groups.map((group, g) => (
                <li key={group.title ?? g}>
                  {/* The heading and the rule it folds into share one height, so nothing moves. */}
                  {g > 0 && group.title && (
                    <div className="relative flex h-8 items-center">
                      <span
                        aria-hidden
                        className={`absolute inset-x-2 top-1/2 h-px bg-sidebar-border transition-opacity duration-200 ${open ? "opacity-0" : "opacity-100"}`}
                      />
                      <span className={`pl-3 text-[10px] font-semibold tracking-[0.12em] text-white/35 uppercase ${word}`}>{group.title}</span>
                    </div>
                  )}
                  <ul className="space-y-0.5">
                    {group.items.map((item, i) => {
                      const Icon = ICONS[item.href] ?? LayoutGrid;
                      const active = item.href === activeHref;
                      const count = item.href === "/taskopad" ? taskUnread : item.href === "/approvals" ? approvalCount : 0;
                      const target = item.landing && can(item.landingFeature) ? item.landing : item.href;
                      const kids = childrenFor(item.href, can);
                      const expanded = open && kids.length > 0 && isExpanded(item.href);
                      const next = group.items[i + 1];
                      const breakAfter =
                        !group.title && NAV_BREAK_AFTER.has(item.label) && !!next && !next.href.startsWith(`${item.href}/`);
                      return (
                        <li key={item.href}>
                          <div
                            className={`group relative flex h-11 items-center rounded-xl transition-colors duration-150 ${
                              active ? "bg-sidebar-active/[0.13] text-white" : "hover:bg-white/[0.06] hover:text-white"
                            }`}
                          >
                            {active && <span aria-hidden className="animate-nav-mark absolute top-2.5 bottom-2.5 left-0 w-[3px] rounded-full bg-sidebar-active" />}
                            <Link
                              href={target}
                              aria-label={item.label}
                              className="flex h-full min-w-0 flex-1 items-center transition-transform duration-150 active:scale-[0.98]"
                            >
                              <span className="relative flex h-full w-[52px] flex-shrink-0 items-center justify-center">
                                <Icon
                                  size={19}
                                  className={`transition-transform duration-200 ease-out group-hover:scale-110 ${active ? "text-sidebar-active" : ""}`}
                                />
                                {count > 0 && (
                                  <span
                                    className={`absolute top-1.5 right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-semibold text-white transition-[opacity,transform] duration-200 ${
                                      open ? "scale-50 opacity-0" : ""
                                    }`}
                                  >
                                    {count > 9 ? "9+" : count}
                                  </span>
                                )}
                              </span>
                              <span className={`truncate text-sm ${active ? "font-medium" : ""} ${word}`}>{item.label}</span>
                              {count > 0 && (
                                <span className={`mr-2 ml-auto flex h-5 min-w-5 items-center justify-center rounded-md bg-rose-500 px-1.5 text-[10px] font-semibold text-white ${word}`}>
                                  {count > 99 ? "99+" : count}
                                </span>
                              )}
                              {!count && item.badge && (
                                <span className={`mr-2 ml-auto rounded-full bg-amber-400/20 px-2 py-0.5 text-[9px] font-semibold tracking-wide text-amber-300 uppercase ${word}`}>
                                  {item.badge}
                                </span>
                              )}
                            </Link>
                            {kids.length > 0 && open && (
                              <button
                                type="button"
                                onClick={() => setOpenGroups((o) => ({ ...o, [item.href]: !isExpanded(item.href) }))}
                                aria-expanded={expanded}
                                aria-label={`${expanded ? "Hide" : "Show"} ${item.label} screens`}
                                className="animate-fade-in mr-1.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg transition-colors duration-150 hover:bg-white/10 hover:text-white"
                              >
                                <ChevronDown size={15} className={`transition-transform duration-300 ${expanded ? "rotate-180" : ""}`} />
                              </button>
                            )}
                          </div>
                          {kids.length > 0 && (
                            <div
                              className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${
                                expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                              }`}
                            >
                              <div className="overflow-hidden">
                                <SubMenu items={kids} current={activeChild(kids, pathname, item.href)} hidden={!expanded} />
                              </div>
                            </div>
                          )}
                          {breakAfter && <div aria-hidden className="mx-2 my-2 h-px bg-sidebar-border" />}
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ul>
          </nav>
          <EdgeHint side="up" show={more.up} onClick={() => scrollNav(-240)} />
          <EdgeHint side="down" show={more.down} onClick={() => scrollNav(240)} />
        </div>

        {signedIn && (
          <div className="space-y-0.5 border-t border-sidebar-border px-3 py-2">
            <FootLink icon={MapPin} label="Punch" href="/punch" active={pathname.startsWith("/punch")} word={word} />
            <FootLink icon={ListTodo} label="To-Do" href="/todo" active={pathname.startsWith("/todo")} word={word} />
            {WHITE_LABEL && <FootLink icon={Sparkles} label="Features" onClick={openFeatureShowcase} word={word} />}
          </div>
        )}

        {signedIn && (
          <div className="border-t border-sidebar-border px-3 py-3">
            <div className="flex h-10 items-center">
              <span className="flex w-[52px] flex-shrink-0 justify-center">
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-semibold text-white ${projectAvatarColor(String(authUser?.id ?? currentUser?.id ?? ""))}`}
                >
                  {projectInitials(displayName)}
                </span>
              </span>
              <span className={`min-w-0 flex-1 ${word}`} data-no-i18n>
                <span className="block truncate text-sm font-medium text-white">{displayName}</span>
                <span className="block truncate text-[11px]">{displayRole}</span>
              </span>
              <button
                onClick={handleLogout}
                title="Log out"
                tabIndex={open ? 0 : -1}
                className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg hover:bg-rose-500/15 hover:text-rose-300 active:scale-90 ${word}`}
              >
                <LogOut size={16} />
              </button>
            </div>
            {POWERED_BY && <div className={`mt-1 text-center text-[10px] text-sidebar-text/70 ${word}`}>Powered by {POWERED_BY}</div>}
          </div>
        )}
      </aside>
    </div>
  );
}

/** A module's screens on a tree line, the current one on a lit pill. */
function SubMenu({ items, current, hidden }: { items: NavChild[]; current: string | null; hidden: boolean }) {
  return (
    <ul className="my-1 ml-[25px] space-y-0.5 border-l border-white/10">
      {items.map((c, i) =>
        c.heading || !c.href ? (
          <li key={`h-${i}-${c.label}`} className="px-4 pt-2 pb-0.5 text-[10px] font-semibold tracking-wider whitespace-nowrap text-white/35 uppercase">
            {c.label}
          </li>
        ) : (
          <li key={c.href} className="relative pl-3">
            <span aria-hidden className="absolute top-1/2 left-0 h-px w-2.5 bg-white/10" />
            <Link
              href={c.href}
              // Closed and out of sight: keep it out of the tab order.
              tabIndex={hidden ? -1 : undefined}
              className={`block truncate rounded-lg px-3 py-2 text-[13px] transition-[background-color,color,padding] duration-150 hover:pl-4 ${
                current === c.href ? "bg-sidebar-active/15 font-medium text-white" : "hover:bg-white/5 hover:text-white"
              }`}
            >
              {c.label}
            </Link>
          </li>
        ),
      )}
    </ul>
  );
}

/** The fade and arrow over an edge the menu continues past. */
function EdgeHint({ side, show, onClick }: { side: "up" | "down"; show: boolean; onClick: () => void }) {
  const Arrow = side === "up" ? ChevronUp : ChevronDown;
  return (
    <div
      aria-hidden={!show}
      className={`pointer-events-none absolute inset-x-0 flex h-11 justify-center from-sidebar-bg via-sidebar-bg/85 to-transparent transition-opacity duration-200 ${
        side === "up" ? "top-0 items-start bg-gradient-to-b" : "bottom-0 items-end bg-gradient-to-t"
      } ${show ? "opacity-100" : "opacity-0"}`}
    >
      <button
        type="button"
        tabIndex={show ? 0 : -1}
        onClick={onClick}
        title={side === "up" ? "More above" : "More below"}
        className={`my-1 flex h-5 w-9 items-center justify-center rounded-full bg-white/10 text-white/80 transition-colors hover:bg-white/20 hover:text-white ${show ? "pointer-events-auto" : ""}`}
      >
        <Arrow size={14} className={side === "down" ? "animate-nudge" : ""} />
      </button>
    </div>
  );
}

function FootLink({
  icon: Icon,
  label,
  href,
  onClick,
  active = false,
  word,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  href?: string;
  onClick?: () => void;
  active?: boolean;
  word: string;
}) {
  const cls = `group flex h-9 w-full items-center rounded-xl text-left transition-colors duration-150 ${
    active ? "bg-sidebar-active/[0.13] text-sidebar-active" : "hover:bg-white/[0.06] hover:text-white"
  }`;
  const inside = (
    <>
      <span className="flex w-[52px] flex-shrink-0 justify-center">
        <Icon size={17} className="transition-transform duration-200 ease-out group-hover:scale-110" />
      </span>
      <span className={`text-[13px] ${word}`}>{label}</span>
    </>
  );
  return href ? (
    <Link href={href} className={cls} aria-label={label}>
      {inside}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls} aria-label={label}>
      {inside}
    </button>
  );
}
