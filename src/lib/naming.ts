import type { NavItem } from "./types";
import { NAV_ITEMS } from "./nav";
import { WHITE_LABEL } from "./brand";

/**
 * Plain construction names for white-label builds, grouped the way a contractor's day runs:
 * projects, purchases and approvals, stores, people, accounts. Hi-Tech's own build keeps its menu
 * (lib/nav.ts) exactly as it is. Only what is shown changes; routes and permissions do not.
 */
export interface NavGroup {
  /** Small heading above the group; none for the first one. */
  title?: string;
  items: NavItem[];
}

const byHref = new Map(NAV_ITEMS.map((i) => [i.href, i]));
const item = (href: string, label: string, extra: Partial<NavItem> = {}): NavItem => ({
  ...(byHref.get(href) ?? { href }),
  label,
  ...extra,
});

const WHITE_LABEL_GROUPS: NavGroup[] = [
  { items: [item("/", "Dashboard")] },
  {
    title: "Project Management",
    items: [item("/project", "Projects"), item("/tender", "Tenders"), item("/taskopad", "Tasks")],
  },
  {
    title: "Cash Management",
    items: [item("/procurement", "PO & Work Orders"), item("/approvals", "Approvals")],
  },
  {
    title: "Inventory & Equipment",
    items: [item("/warehouse", "Inventory"), item("/equipment", "Equipment & Diesel"), item("/asset", "Assets")],
  },
  {
    title: "Attendance & Payroll",
    items: [item("/payroll", "Attendance & Payroll"), item("/payroll/live", "Live Staff Map")],
  },
  {
    title: "Accounting & Finance",
    items: [item("/vyapar", "Accounts & Finance")],
  },
  {
    title: "Company",
    items: [
      item("/library", "Master Data"),
      item("/templates", "Print Formats"),
      item("/audit", "Activity Log"),
      item("/settings", "Settings"),
    ],
  },
  {
    title: "Help",
    items: [item("/guide", "Guide"), item("/coming-soon", "Coming Soon", { badge: "New" })],
  },
];

/** The sidebar, in groups. `NAV_BREAK_AFTER` draws Hi-Tech's own dividers, so it is one group here. */
export const NAV_GROUPS: NavGroup[] = WHITE_LABEL ? WHITE_LABEL_GROUPS : [{ items: NAV_ITEMS }];

/** A module's own screens, by route, where the plain name differs. */
const CHILD_LABELS: Record<string, string> = {
  "/procurement/rfq": "Vendor Quotations (RFQ)",
  "/procurement/purchase-order": "Purchase Orders (PO)",
  "/procurement/work-order": "Work Orders (WO)",
  "/procurement/purchase-bill": "Tax Invoices / Bills",
  "/warehouse/stock": "Stock in Hand",
  "/warehouse/movements": "Stock Movements",
  "/warehouse/requests": "Material Requests",
  "/warehouse/checkouts": "Issued & Returnable",
  "/warehouse/locations": "Stores",
  "/payroll/run": "Monthly Payroll",
  "/vyapar/parties": "Vendors & Customers",
  "/vyapar/purchase": "Tax Invoices / Bills",
  "/vyapar/payment-request": "Payment Requests",
  "/vyapar/expenses": "Daily Cash Expenses",
  "/vyapar/purchase-order": "Purchase Orders (PO)",
  "/vyapar/proforma": "Proforma Invoice (PI)",
};

export function childLabel(href: string | undefined, label: string): string {
  return WHITE_LABEL && href ? (CHILD_LABELS[href] ?? label) : label;
}

/** A module's own rail with the same plain names. */
export function renameNav<T extends { label: string; href?: string; children?: T[] }>(nodes: readonly T[]): T[] {
  return nodes.map((n) => ({
    ...n,
    label: childLabel(n.href, n.label),
    ...(n.children ? { children: renameNav(n.children) } : {}),
  }));
}

/** Tabs inside a project. */
const PROJECT_TABS: Record<string, string> = {
  BOQ: "BOQ / Scope",
  Transaction: "Cash & Bills",
  Party: "Vendors",
  Material: "Material & Stock",
  Target: "Progress (DPR)",
  Members: "Team",
  Files: "Contract & Drawings",
};

export function projectTabLabel(tab: string): string {
  return WHITE_LABEL ? (PROJECT_TABS[tab] ?? tab) : tab;
}

/** Page titles in the top bar. */
const TITLES: Record<string, string> = {
  Vyapar: "Accounts & Finance",
  Taskopad: "Tasks",
  Tender: "Tenders",
  Procurement: "PO & Work Orders",
  Payroll: "Attendance & Payroll",
  Warehouse: "Inventory",
  Equipment: "Equipment & Diesel",
  Asset: "Assets",
  Library: "Master Data",
  Templates: "Print Formats",
  Audit: "Activity Log",
  Setting: "Settings",
};

export function pageTitle(title: string): string {
  return WHITE_LABEL ? (TITLES[title] ?? title) : title;
}

/**
 * Product names and in-house nicknames that sit inside our own sentences ("Open in Vyapar"). Matched
 * by the words around them, so a customer whose firm is called "Vyapar Traders" keeps its name. The
 * language layer (lib/i18n/engine.ts) applies this wherever text is shown.
 */
export function plainWords(text: string): string {
  if (!WHITE_LABEL) return text;
  if (text === "Vyapar") return "Accounts";
  return text
    .replace(/\bTaskopad\b/g, "Tasks")
    .replace(/\b(in|to|into|from|the|no|every|same items) Vyapar\b/gi, "$1 Accounts")
    .replace(/\bVyapar(?= (ledger|party|parties|access|permission|module|dashboard|type|purchase|layout|user|menu|→|▸|\(Accounts\)))/gi, "Accounts")
    .replace(/\bthe Hitech( mobile)? app\b/g, "the$1 app")
    .replace(/\b(open|opens|for|with|and) Hitech\b/gi, "$1 the app")
    .replace(/\bHitech (?=was closed|closed)/g, "The app ")
    .replace(/\bHi-Tech (?=pays|settled|made)/g, "the company ");
}

/** Whole labels only — "Fuel" on its own, never the word inside a customer's note. */
export const EXACT_WORDS: Record<string, string> = WHITE_LABEL
  ? { Fuel: "Diesel / Fuel", "Party Library": "Vendor & Party Master", "Material Library": "Item Master", "Material Category Library": "Item Categories" }
  : {};
