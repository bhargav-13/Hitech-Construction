import { childrenFor } from "./navChildren";

/**
 * Everything the Help Center's videos must explain, module by module — the yardstick for Help →
 * Coverage. A video lists the operation ids it teaches (its `covers`); an operation no video lists
 * is a gap.
 *
 * The module menus are read from the same lists that draw the app's own sidebars (navChildren), so
 * a screen added to a module's menu turns up here as uncovered without anyone remembering to add it.
 * Screens that no menu links to — detail pages, builders, a project's tabs, setup pages — are listed
 * by hand below. Pages that only redirect elsewhere are left out.
 *
 * An id is the screen's path ("/vyapar/sale"), a path with a tab ("/project/[id]#BOQ"), or a
 * "#name" for something that isn't a screen of its own ("#search").
 */
export interface HelpOperation {
  id: string;
  label: string;
}

export interface HelpModule {
  /** The Help topic key: its page is /help/<key>. */
  key: string;
  label: string;
  operations: HelpOperation[];
}

const all = () => true;

/** A module's menu (every screen, regardless of the viewer's role), without headings. */
function menu(moduleHref: string): HelpOperation[] {
  return childrenFor(moduleHref, all)
    .filter((c) => !c.heading && c.href)
    .map((c) => ({ id: c.href!, label: c.label }));
}

const op = (id: string, label: string): HelpOperation => ({ id, label });

const PROJECT_TABS = ["Dashboard", "Site", "BOQ", "Target", "Transaction", "Party", "Material", "Staff", "Attendance", "Members", "Files", "Tender", "Activity"];
const SETTINGS_SECTIONS = ["Roles & Access", "Multi Level Approval", "Companies", "Recycle Bin"];

export const HELP_CATALOG: HelpModule[] = [
  {
    key: "overview",
    label: "Getting started",
    operations: [
      op("#login", "Sign in, sign out and switch company"),
      op("/", "Dashboard"),
      op("#navigation", "Sidebar, module menus and the project filter"),
      op("#search", "Search everything (⌘K) and voice search"),
      op("#notifications", "Notifications and your profile"),
      op("/punch", "Punch in / out"),
      op("/todo", "To-Do"),
    ],
  },
  {
    key: "tender",
    label: "Tender",
    operations: [
      ...menu("/tender"),
      op("#tender-add", "Add a tender and move it through the stages"),
      op("/tender/analysis/[id]", "Health analysis of one tender"),
      op("/tender/sorting", "Sorting list"),
      op("/tender/research", "Research list"),
      op("/tender/applied", "Applied list"),
    ],
  },
  {
    key: "project",
    label: "Project",
    operations: [op("/project", "Projects list and new project"), ...PROJECT_TABS.map((t) => op(`/project/[id]#${t}`, `Project → ${t}`))],
  },
  {
    key: "taskopad",
    label: "Taskopad",
    operations: [
      ...menu("/taskopad"),
      op("#task-add", "Create, assign and complete a task"),
      op("/taskopad/tasks/recurring", "Recurring tasks"),
      op("/taskopad/tasks/recycle-bin", "Deleted tasks"),
    ],
  },
  {
    key: "vyapar",
    label: "Vyapar (Accounts)",
    operations: [
      ...menu("/vyapar"),
      op("/vyapar/cash", "Cash in hand"),
      op("/vyapar/party-transfer", "Party to party transfer"),
      op("/vyapar/payments", "All payments"),
      op("/vyapar/items/bulk", "Bulk edit items"),
      op("/vyapar/settings/firm-profile", "Firm profile"),
      op("/vyapar/parties/settings", "Party settings"),
      op("/vyapar/items/settings", "Item settings"),
    ],
  },
  {
    key: "procurement",
    label: "Procurement",
    operations: [
      ...menu("/procurement"),
      op("/procurement/rfq/build", "Build and send an RFQ"),
      op("/procurement/compare", "Compare supplier quotes"),
      op("/procurement/work-order/build", "Build a work order"),
      op("/procurement/work-order/[id]", "One work order: bills and progress"),
    ],
  },
  {
    key: "payroll",
    label: "Payroll",
    operations: [
      ...menu("/payroll"),
      op("/payroll/staff/[id]", "One staff member's payroll profile"),
      op("/payroll/attendance/[id]", "One person's attendance month"),
      op("/payroll/run/tax-profiles", "Tax profiles"),
      op("/payroll/setup/shifts", "Setup → Shifts"),
      op("/payroll/setup/holidays", "Setup → Holidays"),
      op("/payroll/setup/leave", "Setup → Leave policies"),
      op("/payroll/setup/salary", "Setup → Salary structures"),
      op("/payroll/setup/payslip", "Setup → Payslip"),
      op("/payroll/setup/categories", "Setup → Staff categories"),
      op("/payroll/setup/custom-fields", "Setup → Custom fields"),
      op("/payroll/setup/documents", "Setup → Documents"),
      op("/payroll/me/greetings", "Greetings"),
    ],
  },
  { key: "warehouse", label: "Warehouse", operations: menu("/warehouse") },
  { key: "asset", label: "Asset", operations: [op("/asset", "Assets list, add and assign"), op("/asset/[id]", "One asset: history and assignments")] },
  { key: "equipment", label: "Equipment", operations: [op("/equipment", "Equipment list and add"), op("/equipment/[id]", "One machine: usage and costs")] },
  { key: "approvals", label: "Approvals", operations: [op("/approvals", "Approvals inbox: approve, reject, send back")] },
  { key: "audit", label: "Audit", operations: [op("/audit", "Audit log: who changed what")] },
  { key: "library", label: "Library", operations: [op("/library", "Library: shared documents")] },
  { key: "templates", label: "Templates", operations: [op("/templates", "Print templates for PDFs")] },
  {
    key: "settings",
    label: "Settings",
    operations: [
      op("/settings", "Settings overview"),
      op("#users", "Add members, roles and sign-in"),
      ...SETTINGS_SECTIONS.map((s) => op(`/settings#${s}`, `Settings → ${s}`)),
    ],
  },
];

/** Every operation id, for checking a video's `covers` list against. */
export const ALL_OPERATION_IDS = new Set(HELP_CATALOG.flatMap((m) => m.operations.map((o) => o.id)));
