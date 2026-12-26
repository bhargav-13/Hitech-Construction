/**
 * The Vyapar module's structure, transcribed from the real Vyapar desktop app so our ERP is a
 * like-for-like replacement: every document type, the sidebar tree, and the full report catalogue.
 */

export type VyaparDocType =
  | "SALE"
  | "PAYMENT_IN"
  | "SALE_RETURN"
  | "SALE_ORDER"
  | "ESTIMATE"
  | "PROFORMA"
  | "DELIVERY_CHALLAN"
  | "PURCHASE"
  | "PAYMENT_OUT"
  | "PURCHASE_RETURN"
  | "PURCHASE_ORDER"
  | "EXPENSE"
  | "PARTY_TRANSFER"
  | "PAYMENT_REQUEST";

export interface DocConfig {
  type: VyaparDocType;
  label: string;
  /** Plural page title, e.g. "Sale Invoices". */
  title: string;
  /** Route segment under /vyapar. */
  slug: string;
  group: "SALE" | "PURCHASE" | "OTHERS";
  /** Invoice-number prefix used when auto-numbering. */
  prefix: string;
  /** Money direction: in = customer owes us, out = we owe supplier. */
  flow: "in" | "out";
  /** Documents that move stock and party balances (estimates/orders don't). */
  posts: boolean;
  /** Whether the document carries line items at all (payments/expenses don't). */
  hasLines: boolean;
}

export const DOC_CONFIGS: DocConfig[] = [
  // ---- Sale ----
  { type: "SALE", label: "Sale Invoice", title: "Sale Invoices", slug: "sale", group: "SALE", prefix: "INV", flow: "in", posts: true, hasLines: true },
  { type: "PAYMENT_IN", label: "Payment-In", title: "Payment-In", slug: "payment-in", group: "SALE", prefix: "PI", flow: "in", posts: true, hasLines: false },
  { type: "SALE_RETURN", label: "Sale Return / Cr Note", title: "Sale Return / Credit Note", slug: "sale-return", group: "SALE", prefix: "CN", flow: "out", posts: true, hasLines: true },
  { type: "SALE_ORDER", label: "Sale Order", title: "Sale Orders", slug: "sale-order", group: "SALE", prefix: "SO", flow: "in", posts: false, hasLines: true },
  { type: "ESTIMATE", label: "Estimate / Quotation", title: "Estimate / Quotation", slug: "estimate", group: "SALE", prefix: "EST", flow: "in", posts: false, hasLines: true },
  { type: "PROFORMA", label: "Proforma Invoice", title: "Proforma Invoices", slug: "proforma", group: "SALE", prefix: "PRO", flow: "in", posts: false, hasLines: true },
  { type: "DELIVERY_CHALLAN", label: "Delivery Challan", title: "Delivery Challans", slug: "delivery-challan", group: "SALE", prefix: "DC", flow: "in", posts: false, hasLines: true },
  // ---- Purchase ----
  { type: "PURCHASE", label: "Purchase Bill", title: "Purchase Bills", slug: "purchase", group: "PURCHASE", prefix: "PUR", flow: "out", posts: true, hasLines: true },
  { type: "PAYMENT_OUT", label: "Payment-Out", title: "Payment-Out", slug: "payment-out", group: "PURCHASE", prefix: "PO", flow: "out", posts: true, hasLines: false },
  { type: "PURCHASE_RETURN", label: "Purchase Return / Dr Note", title: "Purchase Return / Debit Note", slug: "purchase-return", group: "PURCHASE", prefix: "DN", flow: "in", posts: true, hasLines: true },
  { type: "PURCHASE_ORDER", label: "Purchase Order", title: "Purchase Orders", slug: "purchase-order", group: "PURCHASE", prefix: "PO", flow: "out", posts: false, hasLines: true },
  // ---- Others ----
  { type: "EXPENSE", label: "Expenses", title: "Expenses", slug: "expenses", group: "OTHERS", prefix: "EXP", flow: "out", posts: true, hasLines: true },
  // KAN-68: Onsite's Payment Request — ask for money to pay a party, approve, then pay.
  { type: "PAYMENT_REQUEST", label: "Payment Request", title: "Payment Requests", slug: "payment-request", group: "OTHERS", prefix: "PR", flow: "out", posts: false, hasLines: false },
  { type: "PARTY_TRANSFER", label: "Party To Party Transfer", title: "Party To Party Transfer", slug: "party-transfer", group: "OTHERS", prefix: "PTP", flow: "out", posts: true, hasLines: false },
];

/**
 * The Roles & Access (sub-)feature a document type belongs to. Mirrors VyaparController.featureOf.
 * Sales and purchases are split per document (V77), so a role can hold Sale Invoices alone.
 */
export function docFeature(type: string): string {
  switch (type) {
    case "PURCHASE":
      return "VYAPAR_PURCHASE_BILL";
    case "PURCHASE_ORDER":
      return "VYAPAR_PURCHASE_ORDER";
    case "PURCHASE_RETURN":
      return "VYAPAR_PURCHASE_RETURN";
    case "ESTIMATE":
      return "VYAPAR_SALE_ESTIMATE";
    case "PROFORMA":
      return "VYAPAR_SALE_PROFORMA";
    case "SALE_ORDER":
      return "VYAPAR_SALE_ORDER";
    case "DELIVERY_CHALLAN":
      return "VYAPAR_SALE_CHALLAN";
    case "SALE_RETURN":
      return "VYAPAR_SALE_RETURN";
    case "EXPENSE":
      return "VYAPAR_EXPENSE";
    case "PAYMENT_IN":
    case "PAYMENT_OUT":
    case "PARTY_TRANSFER":
      return "VYAPAR_PAYMENT";
    case "PAYMENT_REQUEST":
      return "VYAPAR_PAYMENT_REQUEST";
    default:
      return "VYAPAR_SALE_INVOICE";
  }
}

/**
 * Vyapar-17 (KAN-31): who a bill or expense is really paid to. Government dues (GST, TDS, royalty,
 * labour cess, local-body fees) are kept apart from supplier bills so they can be filtered, totalled
 * and seen on the printed bill. Not the same thing as Payment Type, which is *how* it was paid
 * (cash / which bank).
 */
export const PAYMENT_CATEGORIES = [
  "Supplier / Party",
  "Government - GST",
  "Government - TDS",
  "Government - Royalty / Mining",
  "Government - Labour Cess / BOCW",
  "Government - Municipal / Local Body",
  "Government - Other",
] as const;
export const DEFAULT_PAYMENT_CATEGORY = PAYMENT_CATEGORIES[0];
export const isGovernmentCategory = (c: string | null | undefined) => !!c && c.startsWith("Government");

export const docBySlug = (slug: string) => DOC_CONFIGS.find((d) => d.slug === slug);
export const docByType = (type: VyaparDocType) => DOC_CONFIGS.find((d) => d.type === type)!;

/** Sidebar tree, mirroring Vyapar's left rail including its nested sections. */
export interface NavNode {
  label: string;
  href?: string;
  /** Roles & Access feature this screen needs ("TENDER_TRACKER"); hidden from roles without it. */
  feature?: string | string[];
  icon?: string;
  children?: NavNode[];
  badge?: string;
}

/** Only while the private books are open: bills against work orders and machines, kept apart from the normal ones. */
export const PRIVATE_NAV: NavNode[] = [
  { label: "Work Orders", href: "/vyapar/work-orders", feature: "PROCUREMENT_WORK_ORDER", icon: "workorder" },
  { label: "Equipment", href: "/vyapar/equipment", feature: "EQUIPMENT", icon: "equipment" },
];

export const VYAPAR_NAV: NavNode[] = [
  { label: "Home", href: "/vyapar", icon: "home" },
  // Parties is a direct link — Details and Groups live as tabs on the one page, and Party
  // Settings is reached from the main Settings hub, so there's no sub-menu to expand.
  { label: "Parties", href: "/vyapar/parties", feature: "VYAPAR_PARTY", icon: "users" },
  { label: "Items", href: "/vyapar/items", feature: "VYAPAR_ITEM", icon: "boxes" },
  {
    label: "Sale",
    icon: "file",
    children: [
      { label: "Sale Invoices", href: "/vyapar/sale", feature: "VYAPAR_SALE_INVOICE" },
      { label: "Estimate / Quotation", href: "/vyapar/estimate", feature: "VYAPAR_SALE_ESTIMATE" },
      { label: "Proforma Invoice", href: "/vyapar/proforma", feature: "VYAPAR_SALE_PROFORMA" },
      { label: "Payment-In", href: "/vyapar/payment-in", feature: "VYAPAR_PAYMENT" },
      { label: "Sale Order", href: "/vyapar/sale-order", feature: "VYAPAR_SALE_ORDER" },
      { label: "Delivery Challan", href: "/vyapar/delivery-challan", feature: "VYAPAR_SALE_CHALLAN" },
      { label: "Sale Return / Credit Note", href: "/vyapar/sale-return", feature: "VYAPAR_SALE_RETURN" },
    ],
  },
  {
    label: "Purchase & Expense",
    icon: "cart",
    children: [
      { label: "Purchase Bills", href: "/vyapar/purchase", feature: "VYAPAR_PURCHASE_BILL" },
      { label: "Payment-Out", href: "/vyapar/payment-out", feature: "VYAPAR_PAYMENT" },
      { label: "Payment Request", href: "/vyapar/payment-request", feature: "VYAPAR_PAYMENT_REQUEST" },
      { label: "Expenses", href: "/vyapar/expenses", feature: "VYAPAR_EXPENSE" },
      { label: "Purchase Order", href: "/vyapar/purchase-order", feature: "VYAPAR_PURCHASE_ORDER" },
      { label: "Purchase Return / Dr. Note", href: "/vyapar/purchase-return", feature: "VYAPAR_PURCHASE_RETURN" },
    ],
  },
  {
    label: "Cash & Bank",
    icon: "bank",
    children: [
      { label: "Bank Accounts", href: "/vyapar/bank", feature: "VYAPAR_CASH_BANK" },
      { label: "Cheques", href: "/vyapar/cheques", feature: "VYAPAR_CASH_BANK" },
      { label: "Loan Accounts", href: "/vyapar/loans", feature: "VYAPAR_CASH_BANK" },
    ],
  },
  // Everything in Vyapar waiting on someone's approval — invoices, bills, orders, expenses,
  // payments and payment requests. Badge = what's waiting on me.
  { label: "Approvals", href: "/vyapar/approvals", feature: "VYAPAR_APPROVALS", icon: "approval" },
  { label: "Reports", href: "/vyapar/reports", feature: "VYAPAR_REPORTS", icon: "chart" },
  {
    label: "Utilities",
    icon: "tool",
    children: [
      { label: "Import Items", href: "/vyapar/utilities/import-items", feature: "VYAPAR_ITEM:CREATE" },
      { label: "Import Parties", href: "/vyapar/utilities/import-parties", feature: "VYAPAR_PARTY:CREATE" },
      { label: "Bulk Update Items", href: "/vyapar/utilities/bulk-items", feature: "VYAPAR_ITEM:EDIT" },
    ],
  },
  { label: "Settings", href: "/vyapar/settings", feature: "VYAPAR_SETTINGS", icon: "settings" },
];

/**
 * The report catalogue, grouped as Vyapar groups it.
 *
 * Every entry here renders real data from the books. Reports that would need bookkeeping we don't
 * hold — a double-entry chart of accounts (Trial Balance, Balance Sheet) or TCS deductee/PAN
 * records (Form 27EQ) — are deliberately absent rather than shown as empty or fabricated.
 */
export interface ReportDef {
  id: string;
  title: string;
  group: string;
}

export const VYAPAR_REPORTS: ReportDef[] = [
  // Transaction
  { id: "sale", title: "Sale Report", group: "Transaction" },
  { id: "purchase", title: "Purchase Report", group: "Transaction" },
  { id: "daybook", title: "Day Book", group: "Transaction" },
  { id: "transactions", title: "All Transactions", group: "Transaction" },
  { id: "profit-loss", title: "Profit And Loss", group: "Transaction" },
  { id: "bill-wise-profit", title: "Bill Wise Profit", group: "Transaction" },
  { id: "cash-flow", title: "Cash Flow", group: "Transaction" },
  // Expense
  { id: "expense", title: "Expense Transaction Report", group: "Expense" },
  { id: "expense-category", title: "Expense Category Report", group: "Expense" },
  { id: "expense-item", title: "Expense Item Report", group: "Expense" },
  // Party
  { id: "party", title: "Party Statement", group: "Party" },
  { id: "party-profit", title: "Party wise Profit & Loss", group: "Party" },
  { id: "all-parties", title: "All Parties", group: "Party" },
  { id: "party-by-item", title: "Party Report By Item", group: "Party" },
  { id: "sale-purchase-by-party", title: "Sale Purchase By Party", group: "Party" },
  { id: "sale-purchase-by-group", title: "Sale Purchase By Party Group", group: "Party" },
  // GST
  { id: "gstr1", title: "GSTR-1", group: "GST" },
  { id: "gstr2", title: "GSTR-2", group: "GST" },
  { id: "gstr3b", title: "GSTR-3B", group: "GST" },
  { id: "hsn-summary", title: "Sale Summary By HSN", group: "GST" },
  { id: "sac-report", title: "SAC Report", group: "GST" },
  // Item / Stock
  { id: "stock", title: "Stock Summary", group: "Item / Stock" },
  { id: "item-by-party", title: "Item Report By Party", group: "Item / Stock" },
  { id: "item-profit", title: "Item Wise Profit And Loss", group: "Item / Stock" },
  { id: "item-category-profit", title: "Item Category Wise Profit And Loss", group: "Item / Stock" },
  { id: "low-stock", title: "Low Stock Summary", group: "Item / Stock" },
  { id: "stock-detail", title: "Stock Detail", group: "Item / Stock" },
  { id: "item-detail", title: "Item Detail", group: "Item / Stock" },
  { id: "sale-purchase-by-category", title: "Sale / Purchase Report By Item Category", group: "Item / Stock" },
  { id: "stock-by-category", title: "Stock Summary Report By Item Category", group: "Item / Stock" },
  { id: "item-discount", title: "Item Wise Discount", group: "Item / Stock" },
  // Business status
  { id: "bank-statement", title: "Bank Statement", group: "Business Status" },
  { id: "discount-report", title: "Discount Report", group: "Business Status" },
  // Taxes
  { id: "gst-report", title: "GST Report", group: "Taxes" },
  { id: "gst-rate", title: "GST Rate Report", group: "Taxes" },
];

export const REPORT_GROUPS = [
  "Transaction",
  "Expense",
  "Party",
  "GST",
  "Item / Stock",
  "Business Status",
  "Taxes",
] as const;
