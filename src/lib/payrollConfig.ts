/**
 * The Payroll module's structure, transcribed from PagarBook (with UX cues from Keka and Zoho
 * Payroll) so our ERP is a like-for-like staff-management + payroll system: the sidebar tree,
 * the employee categories, attendance codes and the full report catalogue.
 */

export interface PayrollNavNode {
  label: string;
  href?: string;
  /** Roles & Access feature this screen needs ("TENDER_TRACKER"); hidden from roles without it. */
  feature?: string | string[];
  icon?: string;
  children?: PayrollNavNode[];
  badge?: string;
}

/** Left rail — flat, deduplicated. Attendance is one page with a Day/Month toggle; shift + weekly-off
 *  + grace + OT rules live on the Shift record in Setup (no separate "Attendance Settings" screen).
 *  Payroll Run's lock/unlock is inline on the runs page (no separate "Approvals" screen). */
export const PAYROLL_NAV: PayrollNavNode[] = [
  { label: "Dashboard", href: "/payroll", icon: "home" },
  // Pre-setup: reusable policies (shifts, holidays, leave) configured once and assigned to people.
  { label: "Setup", href: "/payroll/setup", feature: "PAYROLL_SETUP", icon: "sliders" },
  { label: "Staff", href: "/payroll/staff", feature: "PAYROLL_STAFF", icon: "users" },
  { label: "Locations", href: "/payroll/locations", feature: "PAYROLL_SETUP", icon: "pin" },
  // Combined Day + Month view (formerly two pages).
  { label: "Attendance", href: "/payroll/attendance", feature: "PAYROLL_ATTENDANCE", icon: "calendar" },
  // Where staff are now (from the mobile app's background tracker), and who is tracked.
  { label: "Live Map", href: "/payroll/live", feature: "PAYROLL_LIVE_LOCATION", icon: "live" },
  // All Requests + Approval Queue are now tabs on one page.
  // Leave requests and Sunday adjustment requests are decided here: either feature opens it.
  { label: "Leave", href: "/payroll/leave", feature: ["PAYROLL_LEAVE", "PAYROLL_ADJUSTMENTS"], icon: "calendar" },
  { label: "Payroll", href: "/payroll/run", feature: "PAYROLL_RUN", icon: "wallet" },
  // Payments ledger: salary, advances, bonuses, adjustments — records only, no money moves.
  { label: "Payments", href: "/payroll/payments", feature: "PAYROLL_RUN", icon: "receipt" },
  { label: "Loans", href: "/payroll/loans", feature: "PAYROLL_LOANS", icon: "landmark" },
  { label: "Reimbursements", href: "/payroll/reimbursements", feature: "PAYROLL_REIMBURSEMENTS", icon: "receipt" },
  // Piece-rate work: catalogue + daily work logs, paid through the run.
  { label: "Work Management", href: "/payroll/work", feature: "PAYROLL_ATTENDANCE", icon: "grid" },
  { label: "Reports", href: "/payroll/reports", feature: "PAYROLL_STAFF", icon: "chart" },
  // Messages to staff, delivered to their notification bell and Inbox.
  { label: "Broadcasts", href: "/payroll/broadcasts", feature: "PAYROLL_STAFF", icon: "megaphone" },
  // Staff questions and problems raised from Self Service → Query / Problem (KAN-57).
  { label: "Queries", href: "/payroll/queries", feature: "PAYROLL_QUERIES", icon: "message" },
  // Letters, cashbook and the attendance scorecard read every staff member's records.
  { label: "Others", href: "/payroll/others", feature: "PAYROLL_STAFF", icon: "grid" },
  // Admins are employees too — they need somewhere to apply for their own leave and read their own
  // payslip. Without this the only "Leave" in the rail was the approval queue, which anyone without
  // PAYROLL:APPROVE was refused from, leaving them no way to raise a request at all.
  {
    label: "Self Service",
    icon: "users",
    children: [
      { label: "My Attendance", href: "/payroll/me/attendance" },
      { label: "My Leave", href: "/payroll/me/leave" },
      { label: "My Payslips", href: "/payroll/me/payslips" },
      { label: "My Loans", href: "/payroll/me/loans" },
      { label: "My Reimbursements", href: "/payroll/me/reimbursements" },
      { label: "My Profile", href: "/payroll/me/profile" },
      { label: "Inbox & Documents", href: "/payroll/me/inbox" },
      { label: "Query / Problem", href: "/payroll/me/queries" },
    ],
  },
];

/** The self-service rail — what a regular employee (VIEW-only) sees: just their own records. */
export const PAYROLL_SELF_NAV: PayrollNavNode[] = [
  { label: "My Dashboard", href: "/payroll", icon: "home" },
  { label: "My Attendance", href: "/payroll/me/attendance", icon: "calendar" },
  { label: "My Leave", href: "/payroll/me/leave", icon: "calendar" },
  { label: "My Payslips", href: "/payroll/me/payslips", icon: "wallet" },
  { label: "My Loans", href: "/payroll/me/loans", icon: "landmark" },
  { label: "My Reimbursements", href: "/payroll/me/reimbursements", icon: "receipt" },
  { label: "My Profile", href: "/payroll/me/profile", icon: "users" },
  { label: "Inbox & Documents", href: "/payroll/me/inbox", icon: "megaphone" },
  { label: "Query / Problem", href: "/payroll/me/queries", icon: "message" },
];

/** The three employment categories PagarBook offers when adding staff. */
export type StaffCategory = "REGULAR" | "CONTRACTOR" | "WORK_BASIS";

export interface CategoryConfig {
  key: StaffCategory;
  title: string;
  blurb: string;
  suitableFor: string[];
  features: string[];
  /** How this category is paid — drives which salary fields the Add-Staff form shows. */
  payBasis: "MONTHLY" | "CONTRACT" | "WORK";
}

export const STAFF_CATEGORIES: CategoryConfig[] = [
  {
    key: "REGULAR",
    title: "Regular Employee",
    blurb: "Permanent or regular employees with a complete salary structure and full HR features.",
    suitableFor: ["Full-time employees", "Permanent staff", "Office employees"],
    features: [
      "Attendance & Leave Management",
      "Full Salary Structure",
      "Statutory Components (PF / ESIC / PT)",
      "Tax Declarations & FBP Support",
    ],
    payBasis: "MONTHLY",
  },
  {
    key: "CONTRACTOR",
    title: "Contractor",
    blurb: "Contract-based employees with attendance tracking and a simplified salary structure.",
    suitableFor: ["Contract employees", "Temporary workers", "Project-based staff"],
    features: ["Attendance Tracking", "Simplified Salary Structure", "Statutory Compliance"],
    payBasis: "CONTRACT",
  },
  {
    key: "WORK_BASIS",
    title: "Work Basis",
    blurb: "Paid by daily work, hours worked, or completed tasks — no fixed salary structure.",
    suitableFor: ["Daily wage workers", "Hourly employees", "Piece-rate workers", "Casual labour"],
    features: ["Daily / Hourly / Piece-rate pay", "Simplified payroll", "Bulk work entry"],
    payBasis: "WORK",
  },
];

export const categoryConfig = (key: StaffCategory) => STAFF_CATEGORIES.find((c) => c.key === key)!;

/** Attendance status codes used across the dashboard and muster roll. */
export type AttendanceCode = "P" | "A" | "HD" | "PL" | "NM" | "WO" | "OD" | "H" | "OH" | "L" | "AD";

/** PagarBook's calendar legend — OD on duty, H holiday, OH optional holiday, L unpaid leave. */
export const ATTENDANCE_META: Record<AttendanceCode, { label: string; short: string; className: string }> = {
  P: { label: "Present", short: "P", className: "bg-emerald-100 text-emerald-700" },
  A: { label: "Absent", short: "A", className: "bg-rose-100 text-rose-700" },
  HD: { label: "Half Day", short: "HD", className: "bg-amber-100 text-amber-700" },
  PL: { label: "Paid Leave", short: "PL", className: "bg-blue-100 text-blue-700" },
  NM: { label: "Not Marked", short: "NM", className: "bg-gray-100 text-gray-500" },
  WO: { label: "Week Off", short: "WO", className: "bg-slate-100 text-slate-500" },
  OD: { label: "On Duty", short: "OD", className: "bg-teal-100 text-teal-700" },
  H: { label: "Holiday", short: "H", className: "bg-violet-100 text-violet-700" },
  OH: { label: "Optional Holiday", short: "OH", className: "bg-fuchsia-100 text-fuchsia-700" },
  L: { label: "Unpaid Leave", short: "L", className: "bg-orange-100 text-orange-700" },
  // A weekday leave covered by a worked weekly off (approved day adjustment): 0 payable, no LOP.
  AD: { label: "Adjusted Day", short: "AD", className: "bg-indigo-100 text-indigo-700" },
};

/** Report catalogue — the five groups from the PagarBook Reports page. */
export interface ReportGroup {
  key: string;
  title: string;
  icon: string;
  reports: { name: string; desc: string }[];
}

export const PAYROLL_REPORT_GROUPS: ReportGroup[] = [
  {
    key: "attendance",
    title: "Attendance & Leave",
    icon: "calendar",
    reports: [
      { name: "Muster Roll & Daily Logs", desc: "Monthly & daily attendance, punch in/out, selfie/location logs, shift details." },
      { name: "Leave Management", desc: "Applied leaves, balances, summaries and sandwich-leave deductions." },
      { name: "Attendance Audit", desc: "Shift performance, worked hours, overtime, early-outs and late-fine logs." },
    ],
  },
  {
    key: "payroll",
    title: "Payroll & Finance",
    icon: "wallet",
    reports: [
      { name: "Payroll Logs", desc: "Monthly staff payroll statements and component-wise breakdowns." },
      { name: "Salary Slips & Transfers", desc: "Bulk salary slips, reimbursement slips, RTGS bank-transfer export." },
      { name: "Deductions & Advances", desc: "Advance payouts, staff fines, overtime earnings and loan summaries." },
    ],
  },
  {
    key: "statutory",
    title: "Statutory & Compliance",
    icon: "shield",
    reports: [
      { name: "PF & ESIC", desc: "Monthly PF txt for the EPFO portal and ESIC contributions." },
      { name: "PT & LWF", desc: "State-wise Professional Tax and Labour Welfare Fund liability summaries." },
      { name: "Compliance Overtime", desc: "Government-standard overtime records for regulatory compliance." },
    ],
  },
  {
    key: "performance",
    title: "Performance, Goals & Assets",
    icon: "trophy",
    reports: [
      { name: "Scorecards & Leaderboards", desc: "Rank staff on attendance, punctuality and discipline." },
      { name: "Goals & OKRs", desc: "Track KRA progress and measurable KPIs across cycles." },
      { name: "Asset Tracking", desc: "Assets assigned to employees, inventory status and warranty." },
    ],
  },
  {
    key: "hr",
    title: "HR & Miscellaneous",
    icon: "users",
    reports: [
      { name: "Staff Lifecycle", desc: "Joining, probation, designation-change and exit reports." },
      { name: "HR MIS & Details", desc: "Employee profiles, salary structure, bank accounts, birthdays." },
      { name: "Field Work & Tasks", desc: "Field-work entries, location routes and task proof reports." },
    ],
  },
];

/** The "Others" hub tiles. */
export const OTHERS_TILES: { name: string; desc: string; icon: string }[] = [
  { name: "Employment Letters", desc: "Offer, appointment, relieving and experience letters from templates.", icon: "file" },
  { name: "Active Sessions", desc: "Monitor staff web/mobile logins and revoke sessions remotely.", icon: "shield" },
  { name: "Asset Management", desc: "Assign laptops, phones, ID cards; track inventory and recovery.", icon: "grid" },
  { name: "Cashbook", desc: "Log daily cash paid out and received with a running balance.", icon: "wallet" },
  { name: "Goals", desc: "Set and monitor measurable Goals, KPIs and KRAs per staff.", icon: "trophy" },
  { name: "Performance Templates", desc: "Build evaluation templates and run structured review cycles.", icon: "check" },
  { name: "Scorecard", desc: "Live leaderboard ranking staff on punctuality and discipline.", icon: "trophy" },
  { name: "Job Posts", desc: "Publish job openings, share links and track applications.", icon: "users" },
  { name: "Celebrations", desc: "Add festivals and company days; see upcoming birthdays and work anniversaries.", icon: "gift" },
  { name: "Greeting Cards", desc: "Design birthday, anniversary and festival greetings sent on the day.", icon: "mail" },
];

/** Departments used to seed and group a construction company's workforce. */
export const DEPARTMENTS = [
  "Site Execution",
  "Civil",
  "Electrical",
  "Plumbing",
  "Safety",
  "Store & Logistics",
  "Accounts",
  "Administration",
];

/**
 * Designations offered on a payroll profile.
 *
 * The shipped list only — the picker is a {@link CreatableSelect} over the "payroll.designation"
 * master, so a firm with a "Billing Engineer" or a "Quantity Surveyor" adds one where they are
 * filling the profile in, rather than waiting on a release.
 */
export const DESIGNATIONS = [
  "Site Engineer",
  "Project Manager",
  "Supervisor",
  "Foreman",
  "Mason",
  "Electrician",
  "Plumber",
  "Safety Officer",
  "Store Keeper",
  "Accountant",
  "Helper",
  "Labour",
];
