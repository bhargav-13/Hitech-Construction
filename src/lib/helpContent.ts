/**
 * KAN-98: the Help module's content — one entry per ERP module, the concept in plain words, the
 * steps people actually ask about, and a video slot.
 *
 * `video` takes a YouTube / Vimeo / MP4 link (an empty slot reads "Video coming soon"). The clips in
 * public/help/videos are parts of the full ERP tour (ERP_TOUR_VIDEO), one per module.
 */
export interface HelpTopic {
  key: string;
  module: string;
  /** Sidebar route the topic is about — "Open module" links here. */
  href: string;
  summary: string;
  concepts: string[];
  howTo: { q: string; steps: string[] }[];
  video?: string | null;
  /** One line under the module's name on its tutorial card and tile. */
  tagline: string;
}

/** The full narrated walkthrough of every module, shown at the top of Help. */
export const ERP_TOUR_VIDEO = "/help/videos/erp-tour.mp4";

export const HELP_TOPICS: HelpTopic[] = [
  {
    key: "tender",
    tagline: "Pipeline, health analysis, EMD and documents",
    video: "/help/videos/tender.mp4",
    module: "Tender",
    href: "/tender",
    summary: "Every tender from the portal to the work order: sort, research, apply, then win or lose — and hand a won tender over to a project.",
    concepts: [
      "Pipeline board: Sorting → Research → Applied → Won / Completed, or Lost / Cancelled. Drag a card to move it; Lost asks why.",
      "Health Analysis prices each BOQ item (material, labour, machinery) and shows the margin at your bid %.",
      "EMD register, document tracker and hard-copy tracker keep the paperwork for each tender in one place.",
      "A won tender becomes a project with its BOQ and targets in one click.",
    ],
    howTo: [
      { q: "Add a tender", steps: ["Tender → Pipeline → New tender", "Fill the department, tender ID, name of work, due date", "Save — it lands in Sorting"] },
      { q: "See overdue tenders", steps: ["Pipeline → Due date filter → passed (or all)"] },
      { q: "Turn a won tender into a project", steps: ["Drag it to Won (or Mark Won)", "Click Create project on its card", "Pick what to carry across — BOQ, targets"] },
    ],
  },
  {
    key: "project",
    tagline: "BOQ, targets, site store and files",
    video: "/help/videos/project.mp4",
    module: "Project",
    href: "/project",
    summary: "One page per site: BOQ, targets and progress, transactions, parties, material, staff, attendance and files.",
    concepts: [
      "BOQ is organised in titles (Earthwork, Pipe laying…) with items inside; each item can have a target that measures progress.",
      "Target progress is reported in quantity against a BOQ line; the project's % follows the value of work done.",
      "Material tab is the site store: receive from POs, transfer, consume, and raise material requests.",
      "Office staff see every project; site staff see only the projects they are members of.",
    ],
    howTo: [
      { q: "Import a BOQ", steps: ["Project → BOQ → Import BOQ (Excel / PDF / OCR)", "Pick the Excel, PDF or a photo", "Check the rows, choose the title, Import"] },
      { q: "Report or correct progress", steps: ["Project → Target → open a target", "+ Progress to add; the pencil edits an entry"] },
    ],
  },
  {
    key: "taskopad",
    tagline: "Tasks, checklists and completion approval",
    video: "/help/videos/taskopad.mp4",
    module: "Taskopad",
    href: "/taskopad",
    summary: "Tasks with assignees, due dates, checklists and approval of completion — plus a daily checklist that must be ticked before punch-out.",
    concepts: [
      "A task moves To Do → In Progress → Done; completion can need approval up the role ladder.",
      "Checklists repeat daily, weekly, monthly or by financial quarter / half / year.",
    ],
    howTo: [{ q: "Create a task", steps: ["Taskopad → + Task", "Assign people, set a due date, add checklist items", "Save — assignees are notified"] }],
  },
  {
    key: "vyapar",
    tagline: "Sales, purchases, payments and reports",
    video: "/help/videos/vyapar.mp4",
    module: "Vyapar (Accounts)",
    href: "/vyapar",
    summary: "Sales, purchases, expenses, payments, bank and reports — the books of the company, project-wise.",
    concepts: [
      "Parties are customers and suppliers; their balance is what they owe you or you owe them.",
      "Sale invoices, purchase bills, orders, estimates, challans and returns all share one form.",
      "Payment-In / Payment-Out can be linked to the bills they settle; anything unlinked stays as an advance.",
      "Purchase orders and other documents can go through Multi Level Approval (Settings).",
      "Reports: Day Book, party statement, GST reports, profit & loss and more — all printable in the Vyapar layout.",
    ],
    howTo: [
      { q: "Record a purchase bill", steps: ["Vyapar → Purchase → Purchase Bills → Add", "Pick the party and project, add items, Payment For, save"] },
      { q: "Edit a payment's date", steps: ["Vyapar → Payment-Out (or In) → three dots → Edit"] },
      { q: "Set predefined Terms & Conditions", steps: ["Vyapar → Settings → Transaction → Terms & Conditions formats", "Fill a text per title; picking that title on a document fills it in"] },
    ],
  },
  {
    key: "procurement",
    tagline: "Requests, RFQs, purchase orders and work orders",
    video: "/help/videos/procurement.mp4",
    module: "Procurement",
    href: "/procurement",
    summary: "Material requests → RFQ → quotes comparison → purchase order → receipt, and subcontract work orders with running bills.",
    concepts: [
      "An RFQ goes to several suppliers; Compare shows their quotes side by side with an AI view.",
      "Award a supplier and the PO is raised in one click.",
      "Work orders are subcontracts: items with rates; the subcontractor's running bills pick those items and track billed / un-billed quantity.",
    ],
    howTo: [
      { q: "Record a subcontractor bill", steps: ["Procurement → Work Order → open it → Bills → Subcon Bill", "Tick the items done, Next", "Enter quantity and rate, tax, deduction, retention", "Save — Book carries it into Vyapar"] },
      { q: "Reuse an address on a PO", steps: ["PO → Bill To / Ship To → Saved address"] },
    ],
  },
  {
    key: "payroll",
    tagline: "Staff, attendance, leave and salary",
    video: "/help/videos/payroll.mp4",
    module: "Payroll",
    href: "/payroll",
    summary: "Staff, attendance by punch (with selfie and location), leave, loans, reimbursements, salary runs and payslips.",
    concepts: [
      "Each person has a payroll profile: salary structure, shift, holiday policy and leave policy.",
      "Attendance comes from punches; HR can mark or correct days.",
      "Leave goes through the approval chain set for the person's office/site.",
      "My pages (My Attendance, My Leave, Payslips) are the employee's own self-service.",
    ],
    howTo: [
      { q: "Apply for leave", steps: ["Payroll → My Leave → Apply", "Pick the type and dates, add a reason, send"] },
      {
        q: "Cover a leave day by working a Sunday",
        steps: [
          "Payroll → My Leave → Adjust with a Sunday (or Adjust on an approved leave)",
          "Pick the leave day and a weekly off: same month, or the week before / after at a month end",
          "It goes up the same approval chain as your leave (with no chain: whoever approved the leave, else your reporting manager)",
          "Approvers decide it on Payroll → Leave, next to leave requests (badge: Sunday adjustment)",
          "Once the Sunday is worked in full, the leave day shows AD and is paid as a working day; paid leave goes back to your balance",
        ],
      },
      { q: "Run payroll", steps: ["Payroll → Run → pick the month", "Check attendance-based pay, approve, pay"] },
    ],
  },
  {
    key: "warehouse",
    tagline: "Stores, stock and transfers",
    video: "/help/videos/warehouse.mp4",
    module: "Warehouse",
    href: "/warehouse",
    summary: "Stores and stock: receipts, issues, transfers between stores and sites, and material requests.",
    concepts: ["Every movement is recorded against a store; stock is the sum of movements.", "Low-stock levels raise alerts."],
    howTo: [{ q: "Transfer material to a site", steps: ["Warehouse → Transfer", "Pick the items and the site store, dispatch", "The site receives it from its Material tab"] }],
  },
  {
    key: "approvals",
    tagline: "Everything waiting on you, in one place",
    video: "/help/videos/approvals.mp4",
    module: "Approvals",
    href: "/approvals",
    summary: "Everything waiting on you — POs, bills, payments, leave, payroll runs, tender moves — and everything you raised.",
    concepts: [
      "Chains are set in Settings → Multi Level Approval, per document type and optionally per office/site.",
      "You are notified when something needs you, when a level below approves, and when it is finally approved or rejected.",
      "Super Admin's own documents are approved automatically.",
    ],
    howTo: [{ q: "Approve a request", steps: ["Approvals → Waiting on me", "Open it, check the details and attachments", "Approve or Reject with a note"] }],
  },
  {
    key: "settings",
    tagline: "Users, roles, companies and approval chains",
    video: "/help/videos/settings.mp4",
    module: "Settings",
    href: "/settings",
    summary: "Users, roles & access, companies, approval chains and company profile.",
    concepts: [
      "Roles & Access: switch modules on/off per role and pick View / Create / Edit per feature.",
      "Companies: each company has its own books and staff; a person can work in more than one.",
    ],
    howTo: [{ q: "Give a role access to project material", steps: ["Settings → Roles & Access → the role → Project → Material", "Tick View / Create / Edit, Save"] }],
  },
  {
    key: "asset",
    tagline: "What the firm owns and lends out",
    video: null,
    module: "Asset",
    href: "/asset",
    summary: "The register of tools and items the firm owns: how many there are, how many are free, and who holds the rest.",
    concepts: [
      "Each asset has a code, a type, a total and an available count.",
      "Assign gives some to a person or site; Return brings them back with their condition.",
      "Transfer moves an assignment from one holder to another without a return.",
      "The asset's page shows every holder and a dated timeline of what happened.",
    ],
    howTo: [
      { q: "Add an asset", steps: ["Asset → Add asset", "Enter code, name, type and quantity, Save"] },
      { q: "Lend an asset to someone", steps: ["Asset → the row's Assign", "Pick the person or site and quantity, Save"] },
      { q: "Take an asset back", steps: ["Open the asset → its holder → Return", "Set the condition, Save"] },
    ],
  },
  {
    key: "equipment",
    tagline: "Machines on site: rented or owned, and their running",
    video: null,
    module: "Equipment",
    href: "/equipment",
    summary: "The machines working on your sites — owned or hired, where each one is now, and how much it has run.",
    concepts: [
      "A machine is owned or rented; a rented one records its vendor and rate.",
      "Deploy sends it to a site; its page lists every deployment.",
      "Log usage records hours or kilometres run, so running cost can be worked out.",
    ],
    howTo: [
      { q: "Add a machine", steps: ["Equipment → Add equipment", "Name, owned or rented, vendor and rate, Save"] },
      { q: "Send a machine to a site", steps: ["Open the machine → Deploy", "Pick the site and the start date, Save"] },
      { q: "Record running hours", steps: ["Open the machine → Log usage", "Enter the date and reading, Save"] },
    ],
  },
  {
    key: "audit",
    tagline: "Who changed what, and when",
    video: null,
    module: "Audit",
    href: "/audit",
    summary: "A log of every change made in the ERP: who did it, when, from which screen, and what the values were before and after.",
    concepts: [
      "Every save, approval and delete is recorded automatically.",
      "Filter by person, module, action or date to find one change.",
      "Open a row to see the change field by field.",
    ],
    howTo: [{ q: "Find who changed a record", steps: ["Audit → filter by module and date", "Open the row to see before and after"] }],
  },
  {
    key: "library",
    tagline: "Shared parties, past tenders and materials",
    video: null,
    module: "Library",
    href: "/library",
    summary: "One place to look up shared master data: parties, past tenders, materials and material categories — read from the modules that own them.",
    concepts: [
      "Pick the library from the drop-down at the top.",
      "Parties come from Members and Vyapar; materials from Vyapar's item list.",
      "Nothing is copied: change a record in its own module and the library shows it.",
    ],
    howTo: [{ q: "Look up a material", steps: ["Library → Material Library", "Search by name or category"] }],
  },
  {
    key: "templates",
    tagline: "Design every PDF the ERP prints",
    video: null,
    module: "Templates",
    href: "/templates",
    summary: "Set how invoices, purchase orders, work orders and other PDFs look: header, what prints, wording, terms, signature and footer — with the real PDF redrawn as you type.",
    concepts: [
      "Each module you can open has its own document designs.",
      "Change settings on the left; the preview on the right is the real PDF.",
      "Nothing saved means the standard layout is used.",
    ],
    howTo: [
      { q: "Add your logo and signature to PDFs", steps: ["Templates → pick the document", "Header → upload the logo; Signature & stamp → upload, Save"] },
      { q: "Change the terms printed on a document", steps: ["Templates → pick the document → Terms & conditions", "Edit the text, Save"] },
    ],
  },
];

/** A card in the Help Center's Video Tutorials grid. */
export interface HelpTutorial {
  key: string;
  /** Server id; absent for the built-in fallback list. */
  id?: number;
  title: string;
  subtitle: string;
  /** The module it belongs to (its concepts show beside the video); "overview" for the full walkthrough. */
  topicKey: string;
  video: string;
  /** A still for the card; empty when none was given. */
  thumb: string;
  kind?: "TUTORIAL" | "TESTING";
  hidden?: boolean;
  language?: "en" | "gu" | "hi";
  durationSec?: number | null;
  testResult?: "PASSED" | "FAILED" | "NEEDS_FIX" | null;
  /** Operation ids (lib/helpCatalog.ts) this video teaches. */
  covers?: string[];
  /** The server row, for the edit drawer. */
  api?: import("./helpApi").ApiTutorial;
}

const thumbOf = (video: string) => video.replace(/\.mp4$/, ".jpg");

/** The full overview first, then one tutorial per module that has a clip. */
export const HELP_TUTORIALS: HelpTutorial[] = [
  {
    key: "overview",
    title: "Complete ERP overview",
    subtitle: "Every module in one walkthrough",
    topicKey: "overview",
    video: ERP_TOUR_VIDEO,
    thumb: thumbOf(ERP_TOUR_VIDEO),
  },
  ...HELP_TOPICS.filter((t) => !!t.video).map((t) => ({
    key: t.key,
    title: `${t.module.replace(/ \(.*\)$/, "")} module`,
    subtitle: t.tagline,
    topicKey: t.key,
    video: t.video!,
    thumb: thumbOf(t.video!),
  })),
];

/** Every word a search should look through for one module. */
export function topicText(t: HelpTopic): string {
  return [t.module, t.summary, t.tagline, ...t.concepts, ...t.howTo.flatMap((h) => [h.q, ...h.steps])].join(" ").toLowerCase();
}
