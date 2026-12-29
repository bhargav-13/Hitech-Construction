import { apiRequest } from "./api";

// Mirrors vyapar-service (com.hitech.erp.vyapar). Billing & accounting: parties, items,
// invoices (sale/purchase/estimate/…) and payments.

export type PartyType = "CUSTOMER" | "SUPPLIER";
// Every document type Vyapar can create — the backend stores this verbatim on the invoice.
export type DocType =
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
  | "PARTY_TRANSFER";

/** GST registration types offered by Vyapar's party form. */
export const GST_TYPES = [
  "Unregistered/Consumer",
  "Registered Business - Regular",
  "Registered Business - Composition",
  "Overseas",
  "SEZ",
] as const;
export type GstType = (typeof GST_TYPES)[number];

export interface Party {
  /** Private books only: true = private, false = a normal entry shown there. */
  privateBook?: boolean | null;
  id: number;
  name: string;
  partyType: PartyType;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  gstType: string | null;
  state: string | null;
  billingAddress: string | null;
  shippingAddress: string | null;
  city: string | null;
  /** Optional grouping (e.g. "Wholesale", "Retail") — Vyapar's Party Grouping setting. */
  partyGroup: string | null;
  openingBalance: number;
  /** Date the opening balance is stated as of. */
  openingDate: string | null;
  /** null = no credit limit; a number caps how much this party may owe. */
  creditLimit: number | null;
  /** Four configurable extras, matching Vyapar's Additional Fields tab. */
  field1: string | null;
  field2: string | null;
  field3: string | null;
  field4: string | null;
  isActive: boolean;
  /** The bank/cash account this party belongs to (null = all accounts). */
  bankAccountId: number | null;
  /** The project whose catalogue/directory this belongs to. Null = shared across every project. */
  projectId: number | null;
  /** Opening balance + every posted document and payment. Positive = receivable. */
  balance: number;
  /** The staff member this party is the payroll ledger of (group "Staff"); null otherwise. */
  userId?: number | null;
}

/** A single line in a party's ledger — documents and payments interleaved by date. */
export interface PartyLedgerRow {
  /** Private books only: true = private, false = a normal entry shown there. */
  privateBook?: boolean | null;
  id: number;
  kind: "INVOICE" | "PAYMENT";
  type: string;
  number: string | null;
  date: string | null;
  total: number;
  balance: number;
  status?: string;
}

export interface Item {
  /** Private books only: true = private, false = a normal entry shown there. */
  privateBook?: boolean | null;
  id: number;
  name: string;
  category: string | null;
  description: string | null;
  itemCode: string | null;
  hsn: string | null;
  unit: string;
  salePrice: number;
  /** Whether salePrice already includes tax. */
  salePriceWithTax: boolean;
  /** Discount offered on the sale price. */
  saleDiscount: number;
  saleDiscountType: "PERCENT" | "AMOUNT";
  /** Optional second price tier for bulk buyers. */
  wholesalePrice: number | null;
  wholesaleMinQty: number | null;
  purchasePrice: number;
  purchasePriceWithTax: boolean;
  taxPercent: number;
  stockQty: number;
  /** Opening stock and the price it came in at. */
  openingQty: number;
  openingPrice: number;
  openingDate: string | null;
  lowStockAlert: number;
  location: string | null;
  isService: boolean;
  /** Item photo held inline as a downscaled data URL, or null. */
  imageDataUrl: string | null;
  isActive: boolean;
  /** The bank/cash account this item belongs to (null = all accounts). */
  bankAccountId: number | null;
  /** The project whose catalogue/directory this belongs to. Null = shared across every project. */
  projectId: number | null;
  stockValue: number;
  lowStock: boolean;
}

/** A single movement in an item's stock ledger. */
export interface ItemLedgerRow {
  /** Private books only: true = private, false = a normal entry shown there. */
  privateBook?: boolean | null;
  id: number;
  type: string;
  ref: string | null;
  name: string | null;
  date: string | null;
  quantity: number;
  pricePerUnit: number;
  status: string | null;
}

/** Item categories and units are managed as their own small masters. */
export interface ItemCategory { id: number; name: string; itemCount: number }
export interface ItemUnit { id: number; name: string; shortName: string; itemCount: number }

export interface InvoiceLine {
  id?: number;
  itemId: number | null;
  itemName: string;
  description: string | null;
  /** HSN/SAC as billed on this line — may differ from the item master's. */
  hsn: string | null;
  unit: string | null;
  quantity: number;
  rate: number;
  discountPercent: number;
  discountAmount: number;
  taxPercent: number;
  /** The GST code picked in the Tax column ("GST@18%", "IGST@18%", "EXEMPTED", "NONE"). */
  taxCode: string | null;
  /** Purchase lines only — the input-tax-credit claim. See lib/gstRates.ts. */
  itcEligibility: string | null;
  /** KAN-105: item category on a Purchase Order line; null = none (not printed). */
  category?: string | null;
  taxAmount: number;
  amount: number;
}

export interface Invoice {
  /** Private books only: true = private, false = a normal entry shown there. */
  privateBook?: boolean | null;
  id: number;
  docType: DocType;
  invoiceNo: string;
  partyId: number | null;
  partyName: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  subTotal: number;
  discount: number;
  taxAmount: number;
  total: number;
  paidAmount: number;
  balance: number;
  paymentType: string;
  /** Cheque / NEFT number for the amount received with the document. */
  paymentReference: string | null;
  /** Vyapar-17: Supplier / Party, or one of the Government kinds — see PAYMENT_CATEGORIES. */
  paymentCategory?: string | null;
  /** Walk-in details for a cash bill with no saved party behind it. */
  billingName: string | null;
  billingAddress: string | null;
  /**
   * Where the paperwork goes and where the goods go — two different places on a purchase order.
   * Distinct from billingName/billingAddress above, which are a walk-in's counter details.
   */
  billToName: string | null;
  billToAddress: string | null;
  billToGstin: string | null;
  shipToName: string | null;
  shipToAddress: string | null;
  shipToGstin: string | null;
  /**
   * Party To Party Transfer only: the party the balance moves **to**. `partyId` is the source.
   * The one document in the ledger with two parties on it; null everywhere else.
   */
  transferToPartyId: number | null;
  transferToPartyName: string | null;
  /** Who entered this document. Backs the "User" filter on lists and reports. */
  createdBy: number | null;
  createdByName: string | null;
  /**
   * The module that raised this document ("PROCUREMENT") and its own reference for it
   * ("RFQ-2026-006", "WO-2026-004"). Null for anything entered straight into Vyapar.
   */
  sourceModule: string | null;
  sourceRef: string | null;
  isCash: boolean;
  stateOfSupply: string | null;
  invoicePrefix: string | null;
  terms: string | null;
  discountPercent: number;
  roundOff: number;
  status: "Paid" | "Partial" | "Unpaid" | "Cancelled";
  /** Cancelled documents keep their number but stop counting towards balances and stock. */
  cancelled: boolean;
  /** Purchase orders: closed (Onsite's PO Status "Close") — nothing more is expected against it. */
  poClosed?: boolean;
  notes: string | null;
  /** Vyapar's ADD DESCRIPTION — free text carried with the document. */
  description: string | null;
  /** ADD IMAGE / ADD DOCUMENT, held inline as data URLs (same approach as the firm logo). */
  imageDataUrl: string | null;
  documentName: string | null;
  documentDataUrl: string | null;
  /** The bank/cash account used to settle this document (a payment method, not the scope). */
  bankAccountId: number | null;
  /** The construction project this document belongs to (null = unassigned / All Projects). */
  projectId: number | null;
  lines: InvoiceLine[];
  /** Prices were entered "With Tax" — the form reopens in that mode. Absent on older backends. */
  priceIncludesTax?: boolean;
  /** When the document was created (IST). Lists default to newest-created first. Absent on older backends. */
  createdAt?: string | null;
}

export interface Payment {
  /** Private books only: true = private, false = a normal entry shown there. */
  privateBook?: boolean | null;
  id: number;
  direction: "IN" | "OUT";
  partyId: number | null;
  partyName: string | null;
  invoiceId: number | null;
  paymentDate: string | null;
  amount: number;
  mode: string;
  reference: string | null;
  notes: string | null;
  /** The bank/cash account this payment moved through (a payment method, not the scope). */
  bankAccountId: number | null;
  /** The construction project this payment belongs to (null = unassigned / All Projects). */
  projectId: number | null;
  /** How much of this receipt has been applied to documents. */
  linkedAmount: number;
  /** amount − linkedAmount: an advance sitting against the party, shown as "Unused". */
  unusedAmount: number;
  links: PaymentLink[];
  /** Who recorded it, and when: "entry by …" on the transaction detail panel. */
  createdBy?: number | null;
  createdByName?: string | null;
  createdAt?: string | null;
}

export interface DashboardSummary {
  totalReceivable: number;
  receivableParties: number;
  totalPayable: number;
  payableParties: number;
  totalSale: number;
  totalPurchase: number;
  cashInHand: number;
  stockItems: number;
  stockValue: number;
  lowStockCount: number;
  salesTrend: { label: string; value: number }[];
}

/**
 * A document's number as people say it: the series prefix and the running number together.
 *
 * They are two columns because the number restarts inside each series — "HTB/25-26/22" and
 * "HTB/26-27/22" are different bills — but nobody reads them apart, so anywhere a number is shown,
 * printed or searched it is this, not the bare `invoiceNo`.
 */
export function fullInvoiceNo(inv: { invoiceNo: string; invoicePrefix?: string | null }): string {
  return `${inv.invoicePrefix ?? ""}${inv.invoiceNo}`;
}

const BASE = "/api/v1/vyapar";

// A query-string helper: appends ?key=value pairs, skipping null/undefined/empty.
function qs(params: Record<string, string | number | null | undefined>): string {
  const parts = Object.entries(params).filter(([, v]) => v !== null && v !== undefined && v !== "");
  return parts.length ? `?${parts.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&")}` : "";
}

// ---- Dashboard ----
export const getDashboard = (projectId?: number) =>
  apiRequest<DashboardSummary>(`${BASE}/dashboard${qs({ projectId })}`);

// ---- Parties ----
/**
 * @param own on a project, list only that project's own parties plus shared ones already used there
 *   (the Parties screen and reports). Leave off for pickers — a bill must be able to pick any shared
 *   party, or a new site could never reuse an existing supplier.
 */
/**
 * Vyapar-18: the parties a form on `projectId` may pick — that project's own plus shared ones
 * (projectId null). Another site's own parties stay out. No project picked yet → everyone.
 */
export function partiesForProject<P extends { projectId: number | null }>(parties: P[], projectId: string | number | null | undefined): P[] {
  if (projectId == null || projectId === "") return parties;
  const pid = Number(projectId);
  return parties.filter((p) => p.projectId == null || p.projectId === pid);
}

export const getParties = (type?: PartyType, projectId?: number, own?: boolean) =>
  apiRequest<Party[]>(`${BASE}/parties${qs({ type, projectId, own: own ? "true" : undefined })}`);
/** Parties added to a project's directory (Onsite's project party members) — listed there even at ₹0. */
export const getProjectPartyMembers = (projectId: number) =>
  apiRequest<number[]>(`${BASE}/projects/${projectId}/party-members`);
export const addPartyToProject = (projectId: number, partyId: number) =>
  apiRequest<void>(`${BASE}/projects/${projectId}/party-members/${partyId}`, { method: "POST" });
export const removePartyFromProject = (projectId: number, partyId: number) =>
  apiRequest<void>(`${BASE}/projects/${projectId}/party-members/${partyId}`, { method: "DELETE" });
export const createParty = (body: Partial<Party>) =>
  apiRequest<Party>(`${BASE}/parties`, { method: "POST", body });
export const updateParty = (id: number, body: Partial<Party>) =>
  apiRequest<Party>(`${BASE}/parties/${id}`, { method: "PUT", body });
export const deleteParty = (id: number) =>
  apiRequest<void>(`${BASE}/parties/${id}`, { method: "DELETE" });
/** Full ledger for one party (documents + payments, newest first). */
export const getPartyLedger = (id: number) =>
  apiRequest<PartyLedgerRow[]>(`${BASE}/parties/${id}/ledger`);
/** Bulk create from an imported sheet. */
/** One line of the delete pop-up: what goes, how many and, for money, how much. */
export interface PartyLinkedCount {
  key: string;
  label: string;
  count: number;
  amount: number | null;
}
export interface PartyDeletePreview {
  partyId: number;
  partyName: string;
  balance: number;
  /** A staff member's payroll ledger — never deletable from Vyapar. */
  staffLedger: boolean;
  total: number;
  linked: PartyLinkedCount[];
  /** Other parties whose balance moves because a transfer with this one is deleted. */
  affectedParties: { id: number; name: string; transfers: number; amount: number }[];
}
export const getPartyDeletePreview = (id: number) =>
  apiRequest<PartyDeletePreview>(`${BASE}/parties/${id}/delete-preview`);
/** Deletes the party and every linked record in one transaction (VYAPAR_PARTY_PURGE:DELETE). */
export const deletePartyWithLinkedData = (id: number) =>
  apiRequest<{ partyName: string; total: number; deleted: PartyLinkedCount[] }>(
    `${BASE}/parties/${id}/with-linked-data`,
    { method: "DELETE" },
  );
export const importParties = (rows: Partial<Party>[]) =>
  apiRequest<Party[]>(`${BASE}/parties/import`, { method: "POST", body: { rows } });

// ---- Items ----
export const getItems = (projectId?: number) => apiRequest<Item[]>(`${BASE}/items${qs({ projectId })}`);
export const createItem = (body: Partial<Item>) =>
  apiRequest<Item>(`${BASE}/items`, { method: "POST", body });
export const updateItem = (id: number, body: Partial<Item>) =>
  apiRequest<Item>(`${BASE}/items/${id}`, { method: "PUT", body });
export const deleteItem = (id: number) =>
  apiRequest<void>(`${BASE}/items/${id}`, { method: "DELETE" });
export const getItemLedger = (id: number) =>
  apiRequest<ItemLedgerRow[]>(`${BASE}/items/${id}/ledger`);
/** Manual stock correction (add/reduce) with a reason. */
export const adjustStock = (id: number, body: { mode: "ADD" | "REDUCE"; quantity: number; atPrice?: number; date?: string; note?: string }) =>
  apiRequest<Item>(`${BASE}/items/${id}/adjust`, { method: "POST", body });
export const importItems = (rows: Partial<Item>[]) =>
  apiRequest<Item[]>(`${BASE}/items/import`, { method: "POST", body: { rows } });
export const getItemCategories = () => apiRequest<ItemCategory[]>(`${BASE}/item-categories`);
export const getItemUnits = () => apiRequest<ItemUnit[]>(`${BASE}/item-units`);

// ---- Invoices ----
export interface InvoiceInput {
  docType: DocType;
  priceIncludesTax?: boolean;
  invoiceNo?: string;
  partyId: number | null;
  invoiceDate?: string;
  dueDate?: string | null;
  discount?: number;
  discountPercent?: number;
  paidAmount?: number;
  paymentType?: string;
  paymentReference?: string | null;
  /** null = leave as is; "" clears it. */
  paymentCategory?: string | null;
  billingName?: string | null;
  billingAddress?: string | null;
  billToName?: string | null;
  billToAddress?: string | null;
  billToGstin?: string | null;
  shipToName?: string | null;
  shipToAddress?: string | null;
  shipToGstin?: string | null;
  /** Party To Party Transfer only: the party the balance moves to. `partyId` is the source. */
  transferToPartyId?: number | null;
  /** Stamped by the screen that prefilled this form, so procurement can find its own documents. */
  sourceModule?: string | null;
  sourceRef?: string | null;
  isCash?: boolean;
  stateOfSupply?: string | null;
  invoicePrefix?: string | null;
  terms?: string | null;
  roundOff?: number;
  notes?: string | null;
  description?: string | null;
  imageDataUrl?: string | null;
  documentName?: string | null;
  documentDataUrl?: string | null;
  /** The bank/cash account used to settle this document (a payment method, not the scope). */
  bankAccountId?: number | null;
  /** The construction project this document belongs to (undefined/null = All Projects). */
  projectId?: number | null;
  lines: {
    itemId: number | null;
    itemName: string;
    description?: string | null;
    unit?: string | null;
    quantity: number;
    rate: number;
    discountPercent?: number;
    discountAmount?: number;
    taxPercent: number;
    taxCode?: string | null;
    itcEligibility?: string | null;
    category?: string | null;
  }[];
}

export const getInvoices = (docType?: DocType, projectId?: number) =>
  apiRequest<Invoice[]>(`${BASE}/invoices${qs({ docType, projectId })}`);
export const getInvoice = (id: number) => apiRequest<Invoice>(`${BASE}/invoices/${id}`);
/** `draft` (purchase orders only): save without sending it for approval — Onsite's "Save as Draft". */
export const createInvoice = (body: InvoiceInput, opts?: { draft?: boolean }) =>
  apiRequest<Invoice>(`${BASE}/invoices${opts?.draft ? "?draft=true" : ""}`, { method: "POST", body });
export const updateInvoice = (id: number, body: InvoiceInput) =>
  apiRequest<Invoice>(`${BASE}/invoices/${id}`, { method: "PUT", body });
export const deleteInvoice = (id: number) =>
  apiRequest<void>(`${BASE}/invoices/${id}`, { method: "DELETE" });

// ---- Payments ----
export const getPayments = (direction?: "IN" | "OUT", projectId?: number) =>
  apiRequest<Payment[]>(`${BASE}/payments${qs({ direction, projectId })}`);
export const createPayment = (
  // `links` is narrower on the way in than on the way out — the server fills in invoiceNo/docType.
  body: Omit<Partial<Payment>, "links"> & {
    bankAccountId?: number | null;
    projectId?: number | null;
    /** Spreads the receipt across open documents; anything unlinked stays as an advance. */
    links?: Pick<PaymentLink, "invoiceId" | "amount">[];
  }
) => apiRequest<Payment>(`${BASE}/payments`, { method: "POST", body });
/** Edit a saved payment — date, amount, type, description, project (KAN-116). Links have their own call. */
export const updatePayment = (
  id: number,
  body: { paymentDate: string; amount: number; mode: string; bankAccountId: number | null; notes: string | null; projectId: number | null },
) => apiRequest<Payment>(`${BASE}/payments/${id}`, { method: "PUT", body });
export const deletePayment = (id: number) =>
  apiRequest<void>(`${BASE}/payments/${id}`, { method: "DELETE" });

// ---- Document row actions (Vyapar's ⋮ menu) ----

/** Keeps the document and its number, but takes it out of the balances. Not a delete. */
export const cancelInvoice = (id: number) =>
  apiRequest<Invoice>(`${BASE}/invoices/${id}/cancel`, { method: "POST" });
export const reopenInvoice = (id: number) =>
  apiRequest<Invoice>(`${BASE}/invoices/${id}/reopen`, { method: "POST" });
/** Copies the document into a fresh, unpaid one with the next number. */
export const duplicateInvoice = (id: number) =>
  apiRequest<Invoice>(`${BASE}/invoices/${id}/duplicate`, { method: "POST" });
/** Sale → credit note, purchase → debit note. */
export const convertToReturn = (id: number) =>
  apiRequest<Invoice>(`${BASE}/invoices/${id}/convert-to-return`, { method: "POST" });

export interface InvoiceHistoryRow {
  id: number;
  action: string;
  detail: string | null;
  userId: number | null;
  at: string | null;
}

export const getInvoiceHistory = (id: number) =>
  apiRequest<InvoiceHistoryRow[]>(`${BASE}/invoices/${id}/history`);

// ---- Link Payment to Txns ----

/** How much of one payment is applied to one document. */
export interface PaymentLink {
  invoiceId: number;
  invoiceNo: string | null;
  docType: string | null;
  amount: number;
}

/** A document offered in the Link Payment dialog. */
export interface OpenTxnRow {
  id: number;
  docType: string;
  type: string;
  number: string | null;
  date: string | null;
  total: number;
  /** Outstanding, with this payment's own existing links added back in. */
  balance: number;
  /** How much of this payment is currently linked to it. */
  linkedAmount: number;
}

export const getOpenTransactions = (partyId: number, paymentId?: number) =>
  apiRequest<OpenTxnRow[]>(`${BASE}/parties/${partyId}/open-transactions${qs({ paymentId })}`);
export const getPaymentLinks = (paymentId: number) =>
  apiRequest<PaymentLink[]>(`${BASE}/payments/${paymentId}/links`);
export const relinkPayment = (paymentId: number, links: Pick<PaymentLink, "invoiceId" | "amount">[]) =>
  apiRequest<Payment>(`${BASE}/payments/${paymentId}/links`, { method: "PUT", body: { links } });

// ---- Settings ----

/**
 * Vyapar's Settings screen. These aren't cosmetic — the forms read them to decide decimals,
 * round-off behaviour, whether Due Date exists, and which document types are available at all.
 */
export interface VyaparSettings {
  amountDecimals: number;
  quantityDecimals: number;
  roundOffEnabled: boolean;
  roundOffMode: "NEAREST" | "UP" | "DOWN";
  roundOffTo: number;
  dueDatesEnabled: boolean;
  linkPaymentsEnabled: boolean;
  itemWiseTax: boolean;
  itemWiseDiscount: boolean;
  displayPurchasePrice: boolean;
  transactionWiseTax: boolean;
  transactionWiseDiscount: boolean;
  estimateEnabled: boolean;
  proformaEnabled: boolean;
  ordersEnabled: boolean;
  deliveryChallanEnabled: boolean;
  /** Per-document-type prefixes as a JSON string, e.g. {"SALE":"GJ/RA/26-27/"}. */
  prefixes: string | null;
  /** KAN-118: predefined Terms & Conditions text per title, JSON {"Sale Invoice":"…"}. */
  termsFormats?: string | null;
}

/** The titles a document's Terms & Conditions block can carry — Vyapar's "Title" dropdown. */
export const TERMS_TITLES = ["Terms and Conditions", "Sale Invoice", "Purchase Bill", "Note", "Declaration"];

/** The predefined text for each title, from settings. */
export function termsFormatsOf(s: Pick<VyaparSettings, "termsFormats"> | null | undefined): Record<string, string> {
  try {
    const v = s?.termsFormats ? JSON.parse(s.termsFormats) : {};
    return v && typeof v === "object" ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** Expense category master (Vyapar-28). An expense still records its category by name. */
export interface ExpenseCategory {
  id: number;
  name: string;
  expenseCount: number;
}
export const getExpenseCategories = () => apiRequest<ExpenseCategory[]>(`${BASE}/expense-categories`);
export const createExpenseCategory = (name: string) =>
  apiRequest<ExpenseCategory>(`${BASE}/expense-categories`, { method: "POST", body: { name } });
export const renameExpenseCategory = (id: number, name: string) =>
  apiRequest<ExpenseCategory>(`${BASE}/expense-categories/${id}`, { method: "PUT", body: { name } });
export const deleteExpenseCategory = (id: number) =>
  apiRequest<void>(`${BASE}/expense-categories/${id}`, { method: "DELETE" });

export const getVyaparSettings = () => apiRequest<VyaparSettings>(`${BASE}/settings`);
export const updateVyaparSettings = (body: VyaparSettings) =>
  apiRequest<VyaparSettings>(`${BASE}/settings`, { method: "PUT", body });

/** Human labels for each document type — used in tabs, titles and number prefixes. */
/** Indian states for the GST place-of-supply picker. */
export const STATES_OF_SUPPLY = [
  "Andhra Pradesh", "Assam", "Bihar", "Chhattisgarh", "Delhi", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra",
  "Odisha", "Punjab", "Rajasthan", "Tamil Nadu", "Telangana", "Uttar Pradesh", "Uttarakhand",
  "West Bengal",
];

export const DOC_LABEL: Record<DocType, string> = {
  SALE: "Sale Invoice",
  PAYMENT_IN: "Payment-In",
  SALE_RETURN: "Sale Return / Credit Note",
  SALE_ORDER: "Sale Order",
  ESTIMATE: "Estimate / Quotation",
  PROFORMA: "Proforma Invoice",
  DELIVERY_CHALLAN: "Delivery Challan",
  PURCHASE: "Purchase Bill",
  PAYMENT_OUT: "Payment-Out",
  PURCHASE_RETURN: "Purchase Return / Debit Note",
  PURCHASE_ORDER: "Purchase Order",
  EXPENSE: "Expense",
  PARTY_TRANSFER: "Party To Party Transfer",
};

// ---- Cash & Bank ----
export interface BankAccount {
  /** Private books only: true = private, false = a normal entry shown there. */
  privateBook?: boolean | null;
  id: number;
  name: string;
  openingBalance: number;
  openingDate: string | null;
  accountNumber: string | null;
  ifsc: string | null;
  bankName: string | null;
  accountHolder: string | null;
  upiId: string | null;
  printUpiQr: boolean;
  printBankDetails: boolean;
  isActive: boolean;
  /** Opening balance plus every posted movement. */
  balance: number;
}

/** One movement against a bank or cash account. */
export interface CashBankTxn {
  /** Private books only: true = private, false = a normal entry shown there. */
  privateBook?: boolean | null;
  id: number;
  accountId: number | null;
  type: string;
  name: string | null;
  date: string | null;
  amount: number;
  /** in = money arriving, out = money leaving. */
  direction: "in" | "out";
  note: string | null;
  /**
   * ENTRY = a transfer / adjustment made on Cash & Bank (edit and delete it here); PAYMENT = a
   * Payment-In / Out; DOC = an invoice or bill settled through the account. Older servers omit it.
   */
  source?: "ENTRY" | "PAYMENT" | "DOC";
  /** DOC rows: the whole bill; `amount` is only what was paid through the account. */
  docTotal?: number | null;
}

export interface Cheque {
  /** Private books only: true = private, false = a normal entry shown there. */
  privateBook?: boolean | null;
  id: number;
  chequeNo: string;
  partyName: string | null;
  invoiceNo: string | null;
  direction: "IN" | "OUT";
  amount: number;
  chequeDate: string | null;
  transferDate: string | null;
  status: "OPEN" | "DEPOSITED" | "WITHDRAWN" | "REOPENED";
  accountId: number | null;
}

export interface LoanAccount {
  /** Private books only: true = private, false = a normal entry shown there. */
  privateBook?: boolean | null;
  id: number;
  name: string;
  lender: string | null;
  accountNumber: string | null;
  loanAmount: number;
  balance: number;
  interestRate: number;
  termMonths: number;
  startDate: string | null;
  emiAmount: number;
}

const CB = `${BASE}`;
/**
 * Bank accounts. Called without a project, every balance is the account's real, company-wide
 * figure (opening + every movement) — what Cash & Bank shows to everyone. Passing a project narrows
 * the money to what moved on that project, for reports that want it.
 */
export const getBankAccounts = (projectId?: number) =>
  apiRequest<BankAccount[]>(`${CB}/bank-accounts${qs({ projectId })}`);
export const createBankAccount = (body: Partial<BankAccount>) =>
  apiRequest<BankAccount>(`${CB}/bank-accounts`, { method: "POST", body });
export const updateBankAccount = (id: number, body: Partial<BankAccount>) =>
  apiRequest<BankAccount>(`${CB}/bank-accounts/${id}`, { method: "PUT", body });
export const deleteBankAccount = (id: number) =>
  apiRequest<void>(`${CB}/bank-accounts/${id}`, { method: "DELETE" });
export const getAccountTxns = (id: number, projectId?: number) =>
  apiRequest<CashBankTxn[]>(`${CB}/bank-accounts/${id}/transactions${qs({ projectId })}`);

/** Bank↔cash, bank↔bank transfers and manual balance adjustments. */
export const postCashBankEntry = (body: {
  kind: "BANK_TO_CASH" | "CASH_TO_BANK" | "BANK_TO_BANK" | "ADJUST_BANK" | "ADJUST_CASH";
  fromAccountId?: number | null;
  toAccountId?: number | null;
  amount: number;
  date?: string;
  description?: string;
  /** For adjustments: increase or decrease the balance. */
  mode?: "ADD" | "REDUCE";
}) => apiRequest<CashBankTxn>(`${CB}/cash-bank/entries`, { method: "POST", body });

/** Change a transfer or adjustment; a transfer's two legs move together. */
export const updateCashBankEntry = (
  id: number,
  body: { amount?: number; date?: string; description?: string; mode?: "ADD" | "REDUCE" },
) => apiRequest<CashBankTxn>(`${CB}/cash-bank/entries/${id}`, { method: "PUT", body });

/** Delete a transfer (both legs) or an adjustment. */
export const deleteCashBankEntry = (id: number) =>
  apiRequest<void>(`${CB}/cash-bank/entries/${id}`, { method: "DELETE" });

export const getCashTxns = () => apiRequest<CashBankTxn[]>(`${CB}/cash-in-hand`);
export const getCheques = () => apiRequest<Cheque[]>(`${CB}/cheques`);
export const updateCheque = (id: number, body: Partial<Cheque>) =>
  apiRequest<Cheque>(`${CB}/cheques/${id}`, { method: "PUT", body });
export const getLoanAccounts = () => apiRequest<LoanAccount[]>(`${CB}/loan-accounts`);
export const createLoanAccount = (body: Partial<LoanAccount>) =>
  apiRequest<LoanAccount>(`${CB}/loan-accounts`, { method: "POST", body });

// ---- Firm profile — the letterhead stamped onto every PDF and print-out ----
export interface FirmProfile {
  businessName: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  state: string | null;
  /** A small base64 data URL, or null if no logo has been uploaded. */
  logoDataUrl: string | null;
  footerNote: string | null;
}

export const getFirmProfile = () => apiRequest<FirmProfile>(`${BASE}/firm-profile`);
export const updateFirmProfile = (body: Partial<FirmProfile>) =>
  apiRequest<FirmProfile>(`${BASE}/firm-profile`, { method: "PUT", body });
