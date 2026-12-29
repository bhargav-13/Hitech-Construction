"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAuthStore } from "@/lib/authStore";
import { Drawer } from "@/components/Drawer";
import { Select } from "@/components/Select";
import { DatePicker } from "@/components/DatePicker";
import { TypeaheadPicker } from "@/components/vyapar/TypeaheadPicker";
import { ItemDialog } from "@/components/vyapar/ItemDialog";
import { ItemMasterDialog } from "@/components/vyapar/ItemMasterDialog";
import { PartyDialog } from "@/components/vyapar/PartyDialog";
import { LinkPaymentDialog } from "@/components/vyapar/LinkPaymentDialog";
import { BillShipDialog, type BillShip } from "@/components/BillShipDialog";
// Aliased: `calc` below uses a local `qty` accumulator, and shadowing the formatter would be a trap.
import { inr, qty as formatQty } from "@/lib/format";
import { usePaymentTypeOptions, useBankAccountResolver } from "@/lib/bankScope";
import { getTemplate } from "@/lib/docTemplates";
import { gstRateOptions, promptGstRate, removeGstRate, percentOfCode, ITC_ELIGIBILITY, ITC_DEFAULT, gstCodeForPercent, gstPercent, gstRate } from "@/lib/gstRates";
import { downloadInvoicePdf, getCachedFirmProfile, printRows } from "@/lib/vyaparExport";
import {
  filledNote,
  isScannable,
  isoDate,
  listJoin,
  matchByNameOrGstin,
  matchOption,
  SCAN_ACCEPT,
  SCAN_NOT_READY,
  scanAvailable,
  scanDocument,
  squash,
  stateOfGstin,
  validGstin,
  type ScannedBill,
} from "@/lib/docScan";
import { BillPreviewPane, type ScanNote } from "@/components/vyapar/BillPreviewPane";
import { PoDraftBar } from "@/components/approval/PoDraftBar";
import { ApprovalPanel } from "@/components/approval/ApprovalBadge";
import type { ApprovalState } from "@/lib/api";
import { shareInvoice } from "@/components/vyapar/TxnRowActions";
import { useVyaparSettings } from "@/lib/useVyaparSettings";
import { useFormDraft } from "@/lib/formDraft";
import { DraftBanner } from "@/components/vyapar/DraftBanner";
import { DEFAULT_PAYMENT_CATEGORY, PAYMENT_CATEGORIES } from "@/lib/vyaparConfig";
import { useItemMasters, type ManagedUnit } from "@/lib/useItemMasters";
import { DEFAULT_UNITS } from "@/lib/useItemSettings";
import type { PoDraft } from "@/lib/poHandoff";
import * as wh from "@/lib/warehouseApi";
import { useVyaparProjectId } from "@/lib/projectScope";
import {
  ModuleAttachments,
  PendingAttachmentList,
  usePendingAttachments,
} from "@/components/files/ModuleAttachments";
import { useProjects } from "@/lib/useProjects";
import * as vyapar from "@/lib/vyaparApi";
import { STATES_OF_SUPPLY, TERMS_TITLES, termsFormatsOf } from "@/lib/vyaparApi";
import type { DocType, FirmProfile, Invoice, Item, Party } from "@/lib/vyaparApi";
import {
  ChevronDown,
  Download,
  FileText,
  Eye,
  GripVertical,
  Link2,
  Lock,
  Plus,
  Printer,
  Share2,
  Sparkles,
  X,
} from "lucide-react";
import { todayIST } from "@/lib/datetime";

/**
 * Sentinel value for the "⊕ Add New Unit" row at the foot of the unit picker. It can never collide
 * with a real short code — the unit form trims and stores what the user types, and `__add__` would
 * have to be typed deliberately, brackets and all.
 */
const ADD_UNIT = "__add__";

/** Downscale an image in the browser and hand back a data URL — same helper shape as ItemDialog. */
function readImageAsDataUrl(file: File, maxPx = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Couldn't read that image."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("That file isn't a readable image."));
      img.onload = () => {
        const scale = Math.min(1, maxPx / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Couldn't process that image."));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/** A supporting file (supplier's PDF, signed challan) read straight through as a data URL. */
function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Couldn't read that file."));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}

/** Attachments live inside the row the API sends, so keep them small enough to post. */
const MAX_DOC_BYTES = 4 * 1024 * 1024;

/** The heading printed above the terms block — Vyapar's "Title" dropdown (lib/vyaparApi). */

/**
 * The prefixes configured for one document type in Settings → Transaction.
 *
 * Kept out of the component so the parse (and its guard against a malformed blob) doesn't sit
 * inside a `useMemo` body, which the React compiler can't memoize through a try/catch.
 */
function configuredPrefixes(json: string | null, docType: DocType): string[] {
  if (!json) return [];
  try {
    const byType = JSON.parse(json) as Record<string, string>;
    const raw = byType[docType];
    return raw ? raw.split(",").map((s) => s.trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

type LineDraft = {
  itemId: number | null;
  itemName: string;
  description: string;
  /** HSN/SAC as billed on this line. Seeded from the item, editable per document. */
  hsn: string;
  unit: string;
  quantity: number;
  rate: number;
  discountPercent: number;
  /** The GST code from the Tax picker; the rate is derived from it, never typed. */
  taxCode: string;
  /** Purchase lines only. */
  itcEligibility: string;
  /** KAN-105: item category (Purchase Orders). Blank = none, and then it isn't printed. */
  category: string;
};

const emptyLine = (isPurchase: boolean, taxCode: string | null = null): LineDraft => ({
  itemId: null,
  itemName: "",
  description: "",
  hsn: "",
  unit: "NONE",
  quantity: 1,
  rate: 0,
  discountPercent: 0,
  taxCode: taxCode ?? "NONE",
  itcEligibility: isPurchase ? ITC_DEFAULT : "",
  category: "",
});

/**
 * Invoice builder modelled on Vyapar's own Sale/Purchase form: Credit↔Cash toggle, prefixed
 * invoice number, place of supply, a spreadsheet-style line grid with per-line discount and tax,
 * a totals row, terms & conditions, whole-document discount and round-off.
 */
export function InvoiceBuilder({
  docType,
  existing,
  parties,
  items,
  onClose,
  onSaved,
  onItemCreated,
  onPartyCreated,
  projectId: projectOverride,
  initialAttachment,
  autoScan = false,
  prefill,
  initialParty,
  approvalType,
  approval,
  lock,
  onShareDoc,
  onApprovalChanged,
  saveExisting,
  createNew,
  hideSaveAndNew = false,
}: {
  /** No "Save & New" — the form was opened for one specific job (e.g. billing ticked deliveries). */
  hideSaveAndNew?: boolean;
  /** Creates a new document through another module's endpoint (Procurement raises POs itself). */
  createNew?: (body: vyapar.InvoiceInput, opts?: { draft?: boolean }) => Promise<Invoice>;
  /**
   * Saves an edit through another module's endpoint — Procurement edits POs and bills through its
   * own window so buyers don't need Vyapar access. Defaults to Vyapar's own update.
   */
  saveExisting?: (id: number, body: vyapar.InvoiceInput) => Promise<Invoice>;
  docType: DocType;
  existing?: Invoice;
  parties: Party[];
  items: Item[];
  onClose: () => void;
  /** `again` is true when the user chose Save & New, so the form should stay open. */
  onSaved: (again?: boolean) => void;
  /** Lets the parent fold an inline-created master into its own list without a full reload. */
  onItemCreated?: (item: Item) => void;
  onPartyCreated?: (party: Party) => void;
  /** Pre-selects (and effectively fixes) the project when opened inside a project workspace. */
  projectId?: number;
  /**
   * A bill picked in Upload Bill, pre-attached to this document. Only meaningful on a new
   * document — an existing one already carries whatever was filed against it.
   */
  initialAttachment?: { imageDataUrl: string | null; documentName: string | null; documentDataUrl: string | null };
  /** Read `initialAttachment` with AI as soon as the form opens (Upload Bill's "Scan and fill"). */
  autoScan?: boolean;
  /**
   * A document started elsewhere — today, a purchase order carried over from an awarded RFQ.
   * Only meaningful on a new document: an `existing` one already has its own values, and they win.
   */
  prefill?: PoDraft;
  /** Opened from a party's own panel: a new document starts on that party. */
  initialParty?: { id: number; name: string } | null;
  /** Approval chain this document type runs on, and where this document stands on it. */
  approvalType?: string | null;
  approval?: ApprovalState;
  /**
   * Purchase orders: why the form can't be saved (waiting for approval) and why it can't be
   * downloaded or shared yet (not approved). Null/undefined = allowed.
   */
  lock?: { edit?: string | null; output?: string | null };
  /** Share opens the WhatsApp / Email dialog for the saved document instead of downloading it. */
  onShareDoc?: (invoice: Invoice) => void;
  onApprovalChanged?: () => void;
}) {
  const projectId = useVyaparProjectId(projectOverride);
  // Re-read the GST picker after a user-added rate is removed (KAN-114).
  const [, bumpRates] = useState(0);
  const { projects } = useProjects();
  const paymentTypeOptions = usePaymentTypeOptions();
  const bankAccountFor = useBankAccountResolver();
  // The form's shape follows Settings, as it does in Vyapar: due dates, round-off behaviour and
  // which grid columns exist are all switches, not hardcoded decisions.
  const { settings, save: saveSettings } = useVyaparSettings();
  /** Vyapar-7: a new prefix series typed straight from the number dropdown. null = closed. */
  const [newPrefix, setNewPrefix] = useState<string | null>(null);
  // The unit picker reads the same Units master the Items screen manages, so a unit added here
  // shows up there and vice-versa — it used to be a hardcoded twelve, which is why the client
  // couldn't bill in anything the list didn't already know about.
  const { masters, addUnit } = useItemMasters();
  /**
   * KAN-17: each user can remove units they don't use from their own Unit dropdown — departments use
   * different units. Hidden for that user only; items and saved documents keep their unit.
   */
  const myId = useAuthStore((s) => s.user?.id);
  const hiddenUnitsKey = `hitech.hiddenUnits.${myId ?? "anon"}`;
  const [hiddenUnits, setHiddenUnits] = useState<string[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(hiddenUnitsKey) ?? "[]");
      return Array.isArray(raw) ? raw.map(String) : [];
    } catch {
      return [];
    }
  });
  const hideUnit = (short: string) => {
    const next = [...new Set([...hiddenUnits, short])];
    setHiddenUnits(next);
    try {
      localStorage.setItem(hiddenUnitsKey, JSON.stringify(next));
    } catch {
      /* private window — hidden for this visit */
    }
  };
  const isPurchase = docType === "PURCHASE";
  // Estimates, proformas, sale orders and delivery challans are planning docs: they don't move stock
  // or party balance (see vyapar-service POSTED). So: no cash/credit toggle, no received amount.
  const isQuote = docType === "ESTIMATE" || docType === "PROFORMA";
  const isOrder = docType === "SALE_ORDER" || docType === "PURCHASE_ORDER";
  const isChallan = docType === "DELIVERY_CHALLAN";
  // Returns (credit/debit notes) DO move the balance, but Vyapar shows no cash/credit toggle on them.
  const isReturn = docType === "SALE_RETURN" || docType === "PURCHASE_RETURN";
  // Purchase-family docs pick suppliers, not customers.
  const isSupplierSide = docType === "PURCHASE" || docType === "PURCHASE_ORDER" || docType === "PURCHASE_RETURN";
  // A purchase order charges no tax, so it has no place of supply to state; what it does need is
  // the two addresses — bill here, deliver there. The client asked for exactly that swap.
  const isPurchaseOrder = docType === "PURCHASE_ORDER";
  // Purchase bills and debit notes carry Bill To / Ship To instead of a "State of supply" picker
  // (client ask): the tax is not chosen by hand, it follows the two GST numbers — the supplier's
  // and the one we were billed on. Same state → CGST + SGST, different states → IGST.
  const isTaxedPurchase = docType === "PURCHASE" || docType === "PURCHASE_RETURN";
  // Sales carry Bill To / Ship To as well (client ask, Vyapar-25): the buyer is billed at its
  // office while the goods go to a site.
  const isSaleSide = docType === "SALE" || docType === "ESTIMATE" || docType === "PROFORMA" || docType === "SALE_ORDER" || docType === "DELIVERY_CHALLAN";
  // Every taxed document — sale side and purchase side — takes its CGST/SGST vs IGST from the GST
  // numbers rather than a hand-picked "State of supply" (client ask). On a sale: the customer's
  // GSTIN (Bill To, else the party's) against ours. On a purchase: the supplier's against Bill To.
  const gstDriven = !isPurchaseOrder;
  const showStateOfSupply = false;
  const showBillShip = true;
  // Vyapar-23: the client doesn't put terms on purchase-side documents — they're the supplier's
  // paper. Notes stay. A purchase order is the exception (KAN-91 / KAN-95): it is *our* paper to the
  // supplier, so it carries Terms & Conditions in place of Notes, and they print on the PDF.
  const showTerms = !isSupplierSide || isPurchaseOrder;
  const noPayment = isQuote || isOrder || isChallan;
  // Vyapar drives purchase paid/unpaid from a "Paid" amount, not a cash/credit toggle.
  const noToggle = noPayment || isReturn || isPurchase;
  const partyRequired = noPayment || isReturn || isPurchase;
  const singleNumber = noPayment || isReturn || isPurchase; // Bill/Ref/Order/Challan/Return No. — no prefix
  // Vyapar hides Due Date behind Settings → Transaction → "Due Dates and Payment Terms"; orders
  // and challans carry their own delivery date regardless.
  const showDueDate = (docType === "SALE" && settings.dueDatesEnabled) || isOrder || isChallan;
  const moneyLabel = isPurchase ? "Paid" : "Received"; // money out vs money in
  const numberLabel = isPurchase
    ? "Bill Number"
    : isOrder
      ? "Order No."
      : isChallan
        ? "Challan No."
        : isReturn
          ? "Return No."
          : isQuote
            ? "Ref No."
            : "Invoice Number";
  const dateLabel = isPurchase ? "Bill Date" : isOrder ? "Order Date" : isReturn ? "Date" : "Invoice Date";
  const docHeading =
    docType === "ESTIMATE"
      ? "Estimate / Quotation"
      : docType === "PROFORMA"
        ? "Proforma Invoice"
        : docType === "SALE_ORDER"
          ? "Sale Order"
          : docType === "PURCHASE_ORDER"
            ? "Purchase Order"
            : docType === "DELIVERY_CHALLAN"
              ? "Delivery Challan"
            : docType === "SALE_RETURN"
              ? "Credit Note"
              : docType === "PURCHASE_RETURN"
                ? "Debit Note"
                : isPurchase
                  ? "Purchase"
                  : "Sale";

  // Sales default to cash (fully received); purchases default to unpaid until a Paid amount is entered.
  const [isCash, setIsCash] = useState(existing?.isCash ?? docType !== "PURCHASE");
  const [partyId, setPartyId] = useState(
    existing?.partyId ? String(existing.partyId) : prefill?.partyId ? String(prefill.partyId) : initialParty ? String(initialParty.id) : ""
  );
  /** What's typed in the party box — kept apart from `partyId` so free text can be searched. */
  // A walk-in cash document has no party, only the name typed at the counter (billingName). Start
  // the box with it, or re-saving the document would quietly wipe that name.
  const [partyText, setPartyText] = useState(
    existing?.partyName ?? existing?.billingName ?? prefill?.partyName ?? initialParty?.name ?? ""
  );
  // Inline creation, so an unknown item or party doesn't force the document to be abandoned.
  const [creatingItem, setCreatingItem] = useState<{ idx: number; name: string } | null>(null);
  const [creatingParty, setCreatingParty] = useState<string | null>(null);
  /** Which line asked for a new unit — the created unit drops straight back into it. */
  const [creatingUnit, setCreatingUnit] = useState<number | null>(null);
  // Other open bills this document's receipt also settles.
  const [linkingPayment, setLinkingPayment] = useState(false);
  const [paymentLinks, setPaymentLinks] = useState<{ invoiceId: number; amount: number }[]>([]);
  // Which construction project this document belongs to — defaults to the header scope, editable.
  const [selectedProjectId, setSelectedProjectId] = useState(
    existing?.projectId != null
      ? String(existing.projectId)
      : prefill?.projectId != null
        ? String(prefill.projectId)
        : projectId != null
          ? String(projectId)
          : ""
  );
  const [phone, setPhone] = useState("");
  /** Walk-in billing address, used when a cash bill isn't tied to a saved party. */
  const [billingAddress, setBillingAddress] = useState(existing?.billingAddress ?? "");
  const [invoicePrefix, setInvoicePrefix] = useState(existing?.invoicePrefix ?? "");
  const [invoiceNo, setInvoiceNo] = useState(existing?.invoiceNo ?? "");
  const [invoiceDate, setInvoiceDate] = useState(
    existing?.invoiceDate ?? prefill?.orderDate ?? todayIST()
  );
  const [dueDate, setDueDate] = useState(existing?.dueDate ?? prefill?.deliveryDate ?? "");
  const [stateOfSupply, setStateOfSupply] = useState(existing?.stateOfSupply ?? "");
  /**
   * The firm's own state, from its profile/GSTIN. A supply to (or from) another state is IGST; within
   * the state it is CGST + SGST. Vyapar switches the line codes when the place of supply changes —
   * we didn't, so a Gujarat firm billing Madhya Pradesh printed CGST/SGST on an inter-state bill.
   */
  const [ownState, setOwnState] = useState<string | null>(null);
  const [firm, setFirm] = useState<FirmProfile | null>(null);
  useEffect(() => {
    let off = false;
    getCachedFirmProfile()
      .then((f) => {
        if (off) return;
        setFirm(f);
        // Profiles store the state however it was typed ("GUJARAT"); prefer the GSTIN's own code.
        const raw = stateOfGstin(f?.gstin) || f?.state || null;
        setOwnState(raw ? (STATES_OF_SUPPLY.find((x) => x.toLowerCase() === raw.trim().toLowerCase()) ?? raw.trim()) : null);
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, []);
  const sameState = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

  /** GST@x ↔ IGST@x for the given supply; NONE / EXEMPTED are left alone. */
  function codeForSupply(code: string, inter: boolean): string {
    if (inter && code.startsWith("GST@") && gstRate(`I${code}`)) return `I${code}`;
    if (!inter && code.startsWith("IGST@") && gstRate(code.slice(1))) return code.slice(1);
    return code;
  }

  /**
   * Bill To / Ship To — shown on a purchase order, where they are two different places: the bill
   * comes to the office, the material goes to a site. Every other document type has one party and
   * one address, so the panel stays out of their way.
   */
  const [addr, setAddr] = useState<BillShip>({
    billToName: existing?.billToName ?? "",
    billToAddress: existing?.billToAddress ?? "",
    billToGstin: existing?.billToGstin ?? "",
    shipToName: existing?.shipToName ?? "",
    shipToAddress: existing?.shipToAddress ?? "",
    shipToGstin: existing?.shipToGstin ?? "",
    shipSameAsBill: false,
  });
  const [addrOpen, setAddrOpen] = useState(false);
  /** Set once the Bill To / Ship To dialog is saved — from then on the user's own entry stands. */
  const [addrEdited, setAddrEdited] = useState(false);
  // A purchase bill is addressed to us, so a new one starts with Bill To = the firm profile.
  const billShip: BillShip =
    isTaxedPurchase && !existing && !addrEdited && firm && !addr.billToName.trim() && !addr.billToGstin.trim()
      ? { ...addr, billToName: firm.businessName ?? "", billToAddress: firm.address ?? "", billToGstin: firm.gstin ?? "" }
      : addr;

  /**
   * Whose registration the tax is measured against. On a sale it's the firm's own state. On a
   * purchase it's the GSTIN the supplier billed — the Bill To — falling back to the firm's own.
   */
  const homeStateFor = (billToGstin: string) =>
    isTaxedPurchase ? stateOfGstin(validGstin(billToGstin)) || ownState : ownState;
  const homeState = homeStateFor(billShip.billToGstin);
  const interState = !!homeState && !!stateOfSupply && !sameState(stateOfSupply, homeState);
  /**
   * Once both states are known the document carries one levy, so the Tax picker offers only that
   * one — the user chooses a percentage, the address decides GST vs IGST (client ask).
   */
  const taxKind: "GST" | "IGST" | null = gstDriven && homeState && stateOfSupply ? (interState ? "IGST" : "GST") : null;

  /** Switch every line between GST@x and IGST@x for this supply. Waits until both states are known. */
  function rekeyLines(supply: string, home: string | null) {
    if (!supply || !home) return;
    const inter = !sameState(supply, home);
    setLines((prev) => prev.map((l) => ({ ...l, taxCode: codeForSupply(l.taxCode, inter) })));
    setBulkTaxCode((c) => (c ? codeForSupply(c, inter) : c));
  }

  /** Change the place of supply (on a purchase: the supplier's state) and re-key the lines' tax. */
  function changeSupplyState(next: string) {
    setStateOfSupply(next);
    rekeyLines(next, homeState);
  }

  /** Saving Bill To can move the bill across a state border — the Bill To GSTIN decides. */
  function saveBillShip(next: BillShip) {
    setAddr(next);
    setAddrEdited(true);
    if (isTaxedPurchase) rekeyLines(stateOfSupply, homeStateFor(next.billToGstin));
    else if (gstDriven) {
      // On a sale the Bill To is the customer: its GSTIN is the place of supply; without one, the
      // picked party's own GSTIN / state stands.
      // The state picked in the dialog stands — it is prefilled from the GSTIN there, and is the
      // only way to say where a customer with no GSTIN (a government department) is.
      const billed = stateOfGstin(validGstin(next.billToGstin));
      const p = parties.find((x) => String(x.id) === partyId);
      changeSupplyState(next.state || billed || (p ? partySupplyState(p) : "") || stateOfSupply);
    }
  }

  /**
   * KAN-156: a form opened with its party already chosen (Unbilled material → Purchase, an RFQ
   * award, PO → bill) never runs pickParty, so the supplier's GSTIN never set the supply state and
   * the lines stayed GST even for a supplier in another state. Do what picking the party does, once,
   * as soon as the party and our own (Bill To) state are both known — the firm profile loads late.
   */
  const prefillTaxed = useRef(false);
  useEffect(() => {
    if (prefillTaxed.current || existing || !prefill?.partyId || !gstDriven) return;
    const p = parties.find((x) => x.id === prefill.partyId);
    if (!p) return;
    const supply = stateOfSupply || partySupplyState(p);
    if (!supply) {
      prefillTaxed.current = true;
      return;
    }
    if (!stateOfSupply) setStateOfSupply(supply);
    if (!homeState) return;
    prefillTaxed.current = true;
    rekeyLines(supply, homeState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parties, homeState, stateOfSupply]);

  /** A party's state for tax: its GSTIN's state code first, the state typed on it as the fallback. */
  function partySupplyState(p: Party): string {
    const savedState = p.state && STATES_OF_SUPPLY.includes(p.state) ? p.state : null;
    return stateOfGstin(validGstin(p.gstin)) ?? savedState ?? "";
  }
  const initialTermsTitle = isPurchaseOrder ? "Terms and Conditions" : isPurchase ? "Purchase Bill" : "Sale Invoice";
  // KAN-118: a new document starts with its title's predefined terms (Settings → Transaction).
  const [terms, setTerms] = useState(
    () =>
      existing?.terms ??
      prefill?.terms ??
      (termsFormatsOf(settings)[initialTermsTitle]?.trim() ||
        (isPurchaseOrder ? "" : "Thank you for doing business with us."))
  );
  // A new PO starts from the Purchase Order template's default terms (Templates → Purchase Order).
  useEffect(() => {
    if (!isPurchaseOrder || existing?.terms || prefill?.terms) return;
    let off = false;
    getTemplate("PURCHASE_ORDER")
      .then((t) => {
        if (!off && t.defaultTerms.trim()) setTerms((cur) => (cur.trim() ? cur : t.defaultTerms));
      })
      .catch(() => {});
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [termsTitle, setTermsTitle] = useState(initialTermsTitle);
  /** Vyapar lets the round-off figure itself be nudged by hand. */
  const [roundOffOverride, setRoundOffOverride] = useState<number | null>(null);
  const [notes, setNotes] = useState(existing?.notes ?? prefill?.notes ?? "");
  const [discountPercent, setDiscountPercent] = useState(existing?.discountPercent ?? 0);
  const [discountAmount, setDiscountAmount] = useState(existing?.discount ?? prefill?.discountAmount ?? 0);
  const [roundOffOn, setRoundOffOn] = useState(true);
  // Vyapar's Price/Unit column can be entered tax-inclusive or exclusive; the toggle applies to every row.
  // Reopens the way the prices were typed. Saving used to forget this, so a bill keyed "With Tax"
  // came back showing its pre-tax base rates under "Without Tax".
  const [priceHasTax, setPriceHasTax] = useState(existing?.priceIncludesTax ?? false);
  // Received amount, so a sale can be saved fully/partly paid — mirrors Vyapar's Received / Balance.
  const [received, setReceived] = useState(existing?.paidAmount ?? 0);
  // A fully-paid cash document keeps following its total, so changing a price on a cash expense
  // doesn't leave the old figure as "paid" and a few rupees outstanding. A part-paid one (a real,
  // deliberate Received figure) keeps its amount fixed while lines are edited, and so does a credit
  // one, whose paid amount comes from the Payment-In/Out entries linked to it.
  const [receivedTouched, setReceivedTouched] = useState(
    existing != null && !(existing.isCash && (existing.paidAmount ?? 0) >= (existing.total ?? 0))
  );
  /** Vyapar's ☑ next to Received — off books the document as fully outstanding. */
  // A new credit document starts unticked: nothing has been received, so nothing is owed back.
  const [receiveOn, setReceiveOn] = useState(existing ? (existing.paidAmount ?? 0) > 0 : isCash);
  /** Cheque/NEFT number for the received portion. */
  const [paymentReference, setPaymentReference] = useState(existing?.paymentReference ?? "");
  // Vyapar-17: supplier bill or a Government due (GST, TDS, royalty…). Bills only.
  const hasCategory = docType === "PURCHASE";
  const [paymentCategory, setPaymentCategory] = useState<string>(
    existing?.paymentCategory ?? (hasCategory ? DEFAULT_PAYMENT_CATEGORY : "")
  );
  // Payment mode for the received portion — Vyapar's "Payment Type" picker on a paid invoice.
  const [paymentMode, setPaymentMode] = useState(
    existing?.paymentType && existing.paymentType !== "Credit" ? existing.paymentType : "Cash"
  );
  /**
   * Vyapar's "+ Add Payment type": the money can arrive split across accounts (part cash, part
   * bank). The first line stays on the document itself as its `paidAmount`; each extra line is
   * posted as a real payment linked to this document, which is the same machinery the Link Payment
   * path already uses — so the server, not the form, recomputes what the document is left owing.
   */
  const [extraPayments, setExtraPayments] = useState<{ mode: string; reference: string; amount: number }[]>([]);
  const [lines, setLines] = useState<LineDraft[]>(
    existing?.lines.length
      ? existing.lines.map((l) => ({
          itemId: l.itemId,
          itemName: l.itemName,
          description: l.description ?? "",
          hsn: l.hsn ?? "",
          unit: l.unit ?? "NONE",
          quantity: l.quantity,
          // Stored rates are pre-tax; a "With Tax" document shows them tax-inclusive again.
          rate: existing.priceIncludesTax
            ? Math.round(l.rate * (1 + gstPercent(l.taxCode ?? gstCodeForPercent(l.taxPercent)) / 100) * 100) / 100
            : l.rate,
          discountPercent: l.discountPercent,
          // Rows saved before the Tax column became a code carry only a percent; read it as
          // intra-state GST, which is what the old picker meant.
          taxCode: l.taxCode ?? gstCodeForPercent(l.taxPercent),
          itcEligibility: l.itcEligibility ?? (isPurchase ? ITC_DEFAULT : ""),
          category: l.category ?? "",
        }))
      : prefill?.lines.length
        ? prefill.lines.map((l) => ({
            itemId: l.itemId,
            itemName: l.itemName,
            description: l.description,
            // An RFQ line carries no HSN. Left blank rather than guessed: the print and the export
            // both fall back to the item master when a line's own HSN is empty, so nothing is lost.
            hsn: "",
            unit: l.unit,
            quantity: l.quantity,
            rate: l.rate,
            discountPercent: 0,
            taxCode: l.taxCode,
            itcEligibility: isPurchase ? ITC_DEFAULT : "",
            category: items.find((it) => it.id === l.itemId)?.category ?? "",
          }))
        : [emptyLine(isPurchase), emptyLine(isPurchase)]
  );
  /**
   * The GST picked on the totals' Tax line, applied to every row at once (KAN-208: on every document,
   * not only orders). Not saved: each line keeps its own code, so on reopening it is the rate all rows share, if any.
   */
  const [bulkTaxCode, setBulkTaxCode] = useState<string | null>(() => (isPurchaseOrder ? commonTaxCode(lines) : null));
  /** Muted once any filled row carries a GST other than the bulk one (set on the row itself). */
  const shownBulkTax = isPurchaseOrder ? bulkTaxCode : (commonTaxCode(lines) ?? bulkTaxCode);
  const bulkTaxMuted = lines.some((l) => l.itemName.trim() && l.taxCode !== "NONE" && l.taxCode !== shownBulkTax);

  /** Set every row — blank ones too, so new items start there — to one GST, for this supply. */
  function applyBulkTax(code: string) {
    const next = code === "NONE" ? null : taxKind ? codeForSupply(code, taxKind === "IGST") : code;
    setBulkTaxCode(next);
    setLines((prev) => prev.map((l) => ({ ...l, taxCode: next ?? "NONE" })));
  }
  /** Vyapar's ADD DESCRIPTION / ADD IMAGE / ADD DOCUMENT, carried with the document. */
  const [description, setDescription] = useState(existing?.description ?? "");
  const [showDescription, setShowDescription] = useState(!!existing?.description);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(
    existing?.imageDataUrl ?? initialAttachment?.imageDataUrl ?? null
  );
  const [documentName, setDocumentName] = useState<string | null>(
    existing?.documentName ?? initialAttachment?.documentName ?? null
  );
  const [documentDataUrl, setDocumentDataUrl] = useState<string | null>(
    existing?.documentDataUrl ?? initialAttachment?.documentDataUrl ?? null
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  /**
   * Scan bill (OCR) and the bill-beside-the-form view.
   *
   * The client keys supplier bills with the PDF open in one window and this form in another. The
   * bill now sits in the form's left half, and "Scan bill" reads it — bill number, date, party, and
   * every item line — so the job becomes checking rather than typing. A bill arriving from Upload
   * Bill opens with the preview already showing.
   */
  const [previewOpen, setPreviewOpen] = useState(!existing && !!initialAttachment);
  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState("");
  const [scanNote, setScanNote] = useState<ScanNote | null>(null);
  /** Preview for a file too large to attach — still worth reading and showing. */
  const [scanOnlyPreview, setScanOnlyPreview] = useState<{ name: string; dataUrl: string } | null>(null);
  const scanInputRef = useRef<HTMLInputElement>(null);
  /** Lines the last scan added, so reading the bill again replaces them instead of doubling up. */
  const lastScanLines = useRef<LineDraft[]>([]);
  const preview =
    scanOnlyPreview ??
    (documentDataUrl
      ? { name: documentName || "Bill.pdf", dataUrl: documentDataUrl }
      : imageDataUrl
        ? { name: "Bill image", dataUrl: imageDataUrl }
        : null);
  const showPreview = previewOpen && preview != null;

  // Hidden on a server with no scanning key, like every other "Scan with AI" button.
  const [scanReady, setScanReady] = useState(false);
  useEffect(() => {
    let live = true;
    scanAvailable().then((ok) => live && setScanReady(ok));
    return () => {
      live = false;
    };
  }, []);

  async function scanFile(file: File, attach = true) {
    if (!isScannable(file)) {
      setScanNote({ tone: "bad", text: "Pick a PDF, or a JPEG / PNG photo of the bill." });
      setPreviewOpen(true);
      return;
    }
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    setScanNote(null);
    setScanning(true);
    setScanStatus("Reading the bill…");
    setPreviewOpen(true);
    try {
      if (attach) {
        setScanOnlyPreview(null);
        if (isPdf && file.size > MAX_DOC_BYTES) {
          // Still read and show it; it just can't ride along with the document.
          setScanOnlyPreview({ name: file.name, dataUrl: await readFileAsDataUrl(file) });
        } else if (isPdf) {
          setDocumentName(file.name);
          setDocumentDataUrl(await readFileAsDataUrl(file));
        } else {
          setImageDataUrl(await readImageAsDataUrl(file, 1400));
        }
      }
      const firm = await getCachedFirmProfile().catch(() => null);
      const scanned = await scanDocument("BILL", file, {
        onProgress: setScanStatus,
        hints: {
          "Our firm (not the counterparty)": [firm?.businessName, firm?.gstin].filter(Boolean).join(", "),
          "This form": `${docHeading} — the counterparty is the ${isSupplierSide ? "supplier (usually the seller)" : "customer (usually the buyer)"}`,
        },
      });
      const firmState = ownState ?? (stateOfGstin(firm?.gstin) || firm?.state || null);
      let note: ScanNote = applyScan(scanned, firm?.businessName ?? null, firm?.gstin ?? null, firmState);
      if (attach && isPdf && file.size > MAX_DOC_BYTES) {
        note = { ...note, text: `${note.text} The PDF is over 4 MB, so it wasn't attached to the document.` };
      }
      setScanNote(note);
    } catch (err) {
      setScanNote({ tone: "bad", text: err instanceof Error ? err.message : "Couldn't read that bill." });
    } finally {
      setScanning(false);
    }
  }

  /** Re-read the bill already attached (from Upload Bill, or an earlier scan). */
  async function scanAttached() {
    if (!preview) return;
    const blob = await (await fetch(preview.dataUrl)).blob();
    await scanFile(new File([blob], preview.name, { type: blob.type }), false);
  }

  /**
   * Put what was read onto the form. Returns the note shown above the bill.
   *
   * Values only — nothing is saved. The user checks the form against the bill beside it and
   * presses Save themselves.
   */
  function applyScan(bill: ScannedBill, ownName: string | null, ownGstin: string | null, ownState: string | null): ScanNote {
    const filled: string[] = [];
    const warnings: string[] = [];
    let partyHint = "";

    // Which side of the bill is the other party: whichever isn't us; failing that, the side this
    // kind of document deals with.
    const isUs = (p: ScannedBill["seller"]) =>
      (!!ownGstin && !!p.gstin && p.gstin.toUpperCase() === ownGstin.toUpperCase()) ||
      (!!ownName && !!p.name && squash(p.name) === squash(ownName));
    const other = isUs(bill.seller) ? bill.buyer : isUs(bill.buyer) ? bill.seller : isSupplierSide ? bill.seller : bill.buyer;
    const otherGstin = validGstin(other.gstin);

    if (bill.documentNo && !invoiceNo.trim()) {
      setInvoiceNo(bill.documentNo);
      filled.push(isPurchase ? "bill no." : "number");
    }
    const docDate = isoDate(bill.documentDate);
    if (docDate) {
      setInvoiceDate(docDate);
      filled.push("date");
    }
    const due = isoDate(bill.dueDate);
    if (due && !dueDate) {
      setDueDate(due);
      filled.push("due date");
    }

    const partyState =
      stateOfGstin(otherGstin) ?? matchOption(STATES_OF_SUPPLY, other.state) ?? matchOption(STATES_OF_SUPPLY, bill.placeOfSupply);
    let match: Party | null = null;
    if (!partyId) {
      match = matchByNameOrGstin(parties, other.name, otherGstin);
      if (match) {
        pickParty(match);
        filled.push("party");
      } else if (other.name) {
        setPartyText(other.name);
        partyHint = ` “${other.name}” isn't a saved party yet — use Add Party in the party box to create it${
          otherGstin ? ` (GSTIN ${otherGstin})` : ""
        }.`;
      }
    }
    const supply = matchOption(STATES_OF_SUPPLY, bill.placeOfSupply) ?? partyState;
    if (gstDriven && supply && !stateOfSupply && !match?.state && !match?.gstin) {
      setStateOfSupply(supply);
      if (showStateOfSupply) filled.push("state of supply");
    }

    // A supplier in another state bills IGST; the same slab within the state is CGST + SGST.
    // On a purchase "our" state is the Bill To GSTIN's, not necessarily the firm profile's.
    const home = isTaxedPurchase ? homeState : ownState;
    const inter = !!supply && !!home ? !sameState(supply, home) : (bill.igst ?? 0) > 0;
    const unitFor = (u: string | null) => {
      if (!u) return null;
      const n = squash(u);
      return masters.units.find((x) => squash(x.short) === n || squash(x.name) === n)?.short ?? u.toUpperCase();
    };
    const newLines: LineDraft[] = bill.lines
      .filter((l) => (l.name ?? "").trim() || (l.rate ?? 0) > 0 || (l.amount ?? 0) > 0)
      .map((l) => {
        const item = matchByNameOrGstin(items, l.name);
        const quantity = l.quantity && l.quantity > 0 ? l.quantity : 1;
        // No rate printed but an amount is: the rate is what makes the amount.
        const rate = l.rate ?? (l.amount != null ? Math.round((l.amount / quantity) * 10000) / 10000 : 0);
        const code = codeForSupply(gstCodeForPercent(l.taxPercent ?? item?.taxPercent ?? 0), inter);
        return {
          itemId: item?.id ?? null,
          itemName: item?.name ?? l.name ?? "",
          description: "",
          hsn: l.hsn ?? item?.hsn ?? "",
          unit: unitFor(l.unit) ?? (item?.unit || "NONE"),
          quantity,
          rate,
          discountPercent: l.discountPercent ?? 0,
          taxCode: code,
          itcEligibility: isPurchase ? ITC_DEFAULT : "",
          category: item?.category ?? "",
        };
      });
    if (newLines.length > 0) {
      // Replace the blank starter rows and any earlier scan; keep anything the user typed or edited.
      const previous = lastScanLines.current;
      setLines((prev) => [...prev.filter((l) => l.itemName.trim() && !previous.includes(l)), ...newLines]);
      lastScanLines.current = newLines;
      setPriceHasTax(!!bill.pricesIncludeTax);
      filled.unshift(`${newLines.length} item${newLines.length === 1 ? "" : "s"}`);
      const unmatched = newLines.filter((l) => l.itemId == null).length;
      if (unmatched) warnings.push(`${unmatched} line${unmatched === 1 ? " isn't" : "s aren't"} a saved item yet.`);
    }

    const charges = bill.otherCharges.filter((c) => (c.amount ?? 0) !== 0);
    if (charges.length) {
      warnings.push(
        `The bill also charges ${listJoin(charges.map((c) => `${c.label ?? "other"} ${inr(c.amount ?? 0)}`))} — add ${
          charges.length === 1 ? "it" : "them"
        } as a line if it should count.`,
      );
    }

    // Does what was read add up to what the bill says? A mismatch almost always means a missed row.
    if (bill.grandTotal && newLines.length) {
      const sum =
        newLines.reduce((s, l) => {
          const base = l.quantity * l.rate * (1 - l.discountPercent / 100);
          return s + (bill.pricesIncludeTax ? base : base * (1 + gstPercent(l.taxCode) / 100));
        }, 0) + charges.reduce((s, c) => s + (c.amount ?? 0), 0);
      if (Math.abs(sum - bill.grandTotal) > Math.max(5, bill.grandTotal * 0.001)) {
        warnings.push(`The bill says ${inr(bill.grandTotal)} but the lines add up to ${inr(sum)} — look for a missed or misread row.`);
      } else {
        filled.push(`total ${inr(bill.grandTotal)} matches`);
      }
    }

    return filledNote(filled, bill.uncertainFields, (warnings.join(" ") + partyHint).trim());
  }

  /** A bill handed over from Upload Bill with "Scan and fill" is read as soon as the form opens. */
  const autoScanned = useRef(false);
  useEffect(() => {
    if (!autoScan || autoScanned.current || !scanReady || !preview) return;
    autoScanned.current = true;
    void scanAttached();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoScan, scanReady, preview]);

  /**
   * The error banner sits at the top of the form, but Save sits at the bottom of a tall one. A
   * rejected save — a duplicate document number, most often — would otherwise look like nothing
   * happened at all, so bring the message into view.
   */
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [error]);
  /** A clash is about the number field, so mark it rather than making the reader hunt for it. */
  const numberClash = /number .*already used|already used/i.test(error);


  /**
   * A signature of everything the user can edit. Comparing it against the value captured on mount
   * tells us whether closing would throw work away — which is what Vyapar's "Current changes will
   * be discarded" prompt guards. Comparing a snapshot rather than setting a flag in every setter
   * means an edit that's typed and then undone correctly reads as clean.
   */
  const signature = JSON.stringify({
    partyId, selectedProjectId, invoicePrefix, invoiceNo, invoiceDate, dueDate, stateOfSupply, addr,
    terms, notes, discountPercent, discountAmount, roundOffOn, priceHasTax, received, isCash,
    paymentMode, paymentReference, paymentCategory, receiveOn, partyText, lines,
    description, imageDataUrl, documentName, documentDataUrl,
  });
  // Captured on the first render only — state, not a ref, so nothing is read during render.
  // A prefilled form starts dirty: it holds real work the moment it opens, the draft behind it has
  // already been consumed, and losing an awarded PO to a stray click on the backdrop is exactly
  // what this guard is for.
  const [initialSignature] = useState(prefill ? "" : signature);
  const dirty = signature !== initialSignature;

  // Vyapar-10: a new document survives being closed (to change a setting, say) as a local draft.
  const draftData = {
    partyId, partyText, phone, billingAddress, selectedProjectId, invoicePrefix, invoiceNo, invoiceDate,
    dueDate, stateOfSupply, addr, terms, termsTitle, notes, discountPercent, discountAmount, roundOffOn,
    priceHasTax, received, receivedTouched, receiveOn, isCash, paymentMode, paymentReference, lines, description,
  };
  const draft = useFormDraft(existing || prefill ? null : `vyapar.${docType}`, draftData, dirty);

  function restoreDraft() {
    const d = draft.offered?.data;
    if (!d) return;
    setPartyId(d.partyId); setPartyText(d.partyText); setPhone(d.phone); setBillingAddress(d.billingAddress);
    setSelectedProjectId(d.selectedProjectId); setInvoicePrefix(d.invoicePrefix); setInvoiceNo(d.invoiceNo);
    setInvoiceDate(d.invoiceDate); setDueDate(d.dueDate); setStateOfSupply(d.stateOfSupply); setAddr(d.addr);
    setTerms(d.terms); setTermsTitle(d.termsTitle); setNotes(d.notes); setDiscountPercent(d.discountPercent);
    setDiscountAmount(d.discountAmount); setRoundOffOn(d.roundOffOn); setPriceHasTax(d.priceHasTax);
    setReceived(d.received); setReceivedTouched(d.receivedTouched); setReceiveOn(d.receiveOn); setIsCash(d.isCash);
    setPaymentMode(d.paymentMode); setPaymentReference(d.paymentReference); setLines(d.lines);
    if (isPurchaseOrder) setBulkTaxCode(commonTaxCode(d.lines));
    setDescription(d.description);
    if (d.description) setShowDescription(true);
    draft.dismiss();
  }

  /** Mirrors the server's maths exactly so the on-screen preview always matches what gets saved. */
  const calc = useMemo(() => {
    let qty = 0;
    let discTotal = 0;
    let taxTotal = 0;
    let net = 0;
    // The classification the tax return (and the printed bill) needs, not just the total.
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    const rows = lines.map((l) => {
      const taxPct = gstPercent(l.taxCode);
      const rawRate = Number(l.rate) || 0;
      // When the price is entered "with tax", strip the tax back out to get the taxable base.
      const baseRate = priceHasTax ? rawRate / (1 + taxPct / 100) : rawRate;
      const gross = (Number(l.quantity) || 0) * baseRate;
      const disc = (gross * (Number(l.discountPercent) || 0)) / 100;
      const taxable = gross - disc;
      const tax = (taxable * taxPct) / 100;
      qty += Number(l.quantity) || 0;
      discTotal += disc;
      taxTotal += tax;
      net += taxable;
      const kind = gstRate(l.taxCode)?.kind;
      if (kind === "IGST") igst += tax;
      else if (kind === "GST") {
        cgst += tax / 2;
        sgst += tax / 2;
      }
      return { disc, tax, amount: taxable + tax, baseRate };
    });
    const headerDisc = discountPercent > 0 ? (net * discountPercent) / 100 : Number(discountAmount) || 0;
    const beforeRound = net + taxTotal - headerDisc;
    // Round-off follows Settings → Transaction: Nearest/Up/Down, to 1, 10 or 100. We used to
    // hardcode "nearest rupee", which is only one of nine combinations Vyapar offers.
    const step = settings.roundOffTo > 0 ? settings.roundOffTo : 1;
    const rounded =
      settings.roundOffMode === "UP"
        ? Math.ceil(beforeRound / step) * step
        : settings.roundOffMode === "DOWN"
          ? Math.floor(beforeRound / step) * step
          : Math.round(beforeRound / step) * step;
    // A hand-typed round-off wins over the computed one, until the checkbox is cleared.
    const roundOff = !roundOffOn ? 0 : (roundOffOverride ?? rounded - beforeRound);
    return { rows, qty, discTotal, taxTotal, cgst, sgst, igst, net, headerDisc, roundOff, total: beforeRound + roundOff };
  }, [
    lines, discountPercent, discountAmount, roundOffOn, priceHasTax, roundOffOverride,
    settings.roundOffMode, settings.roundOffTo,
  ]);

  // Ticked and not typed over, Received follows the total. It used to freeze at whatever the total
  // was when the box was ticked, so adding a line afterwards left a phantom "Balance Due" on a bill
  // that was meant to be fully paid (Vyapar-16).
  const displayReceived = !receiveOn ? 0 : receivedTouched ? received : calc.total;
  /** Vyapar-15: with nothing received there is no payment, so no payment type either. */
  const nothingReceived = displayReceived <= 0;
  const balanceDue = Math.max(0, calc.total - displayReceived);
  const selectedParty = parties.find((p) => String(p.id) === partyId) ?? null;

  /**
   * Attachments now live in the shared file registry rather than in this document's own
   * `imageDataUrl` / `documentDataUrl` columns, so a bill's scan turns up in the project's Files
   * tab without being stored a second time.
   *
   * A new document has no id to attach to yet, so the chosen files wait here and are uploaded the
   * moment it saves. The old columns are still sent on save — an existing bill must not lose the
   * attachment it already had — but nothing new is ever written into them.
   */
  const pendingFiles = usePendingAttachments("VYAPAR", {
    type: docType,
    label: `${docType.replace(/_/g, " ")} ${invoicePrefix}${invoiceNo}`.trim(),
    party: selectedParty?.name,
  });

  /**
   * The unit dropdown's options. Vyapar-3: only the units that matter, not every unit Vyapar ships
   * with — the ones the catalogue actually uses plus any the user added themselves. Anything already
   * on a line stays too: on an old document, a unit deleted from the master since it was billed
   * would otherwise vanish from its own invoice. A line on a catalogue item narrows further to that
   * item's own unit (see `unitOptionsFor`).
   */
  const unitOptions = useMemo(() => {
    const builtIn = new Set(DEFAULT_UNITS.map((u) => u.short));
    const used = new Set(items.map((it) => (it.unit ?? "").trim()).filter((u) => u && u !== "NONE"));
    const seen = new Set(["NONE"]);
    const hidden = new Set(hiddenUnits);
    const onLines = new Set(lines.map((l) => (l.unit ?? "").trim()));
    const opts: { value: string; label: string; short?: string; removable?: boolean }[] = [{ value: "NONE", label: "Select Unit", short: "NONE" }];
    for (const u of masters.units) {
      const short = u.short.trim();
      if (!short || seen.has(short)) continue;
      if (hidden.has(short) && !onLines.has(short)) continue;
      if (builtIn.has(short) && !used.has(short)) continue;
      seen.add(short);
      // The list reads "Bags (BAG)", as on the item form; the closed control shows just "BAG" so the
      // narrow grid cell doesn't overflow.
      const name = u.name.trim();
      opts.push({ value: short, label: name && name.toUpperCase() !== short.toUpperCase() ? `${name} (${short})` : short, short, removable: true });
    }
    for (const short of [...used, ...onLines]) {
      if (!short || seen.has(short)) continue;
      if (hidden.has(short) && !onLines.has(short)) continue;
      seen.add(short);
      opts.push({ value: short, label: short, short, removable: true });
    }
    return [...opts, { value: ADD_UNIT, label: "⊕ Add New Unit" }];
  }, [masters.units, lines, items, hiddenUnits]);

  /** A line on a catalogue item offers that item's unit (and whatever the line already holds). */
  function unitOptionsFor(l: LineDraft) {
    const item = l.itemId != null ? items.find((it) => it.id === l.itemId) : undefined;
    const own = (item?.unit ?? "").trim();
    if (!own || own === "NONE") return unitOptions;
    const keep = new Set([own, (l.unit ?? "").trim()]);
    return unitOptions.filter((o) => keep.has(o.value) || o.value === ADD_UNIT);
  }

  function setLine(idx: number, patch: Partial<LineDraft>) {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }

  /** Reorder a line. Vyapar lets rows be dragged; up/down covers the same need without a DnD lib. */
  function moveLine(idx: number, delta: number) {
    setLines((prev) => {
      const to = idx + delta;
      if (to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[to]] = [next[to], next[idx]];
      return next;
    });
  }

  /**
   * On a sale the customer is who gets billed, so an empty Bill To opens prefilled from the picked
   * party — editable, and only saved if the dialog is saved.
   */
  function billShipWithParty(): BillShip {
    if (isTaxedPurchase || isPurchaseOrder || addr.billToName.trim() || !partyId) return billShip;
    const p = parties.find((x) => String(x.id) === partyId);
    if (!p) return addr;
    return { ...addr, billToName: p.name, billToAddress: p.billingAddress ?? "", billToGstin: p.gstin ?? "" };
  }

  /** Picking a party pulls in its phone and, for a sale, its state as the place of supply. */
  function pickParty(p: Party) {
    setPartyId(String(p.id));
    setPartyText(p.name);
    setPhone(p.phone ?? "");
    if (!gstDriven) return;
    // Taxed by the party's GST number; its typed state is only the fallback. A party with neither
    // leaves the tax as entered on the lines. On a sale, a Bill To GSTIN the user typed wins.
    const billed = isSaleSide || docType === "SALE_RETURN" ? stateOfGstin(validGstin(addr.billToGstin)) : null;
    changeSupplyState(billed ?? partySupplyState(p));
  }

  /** KAN-105: the item categories set up under Items, offered on each PO line. */
  const categoryNames = useMemo(
    () =>
      [...new Set([...masters.categories, ...items.map((it) => (it.category ?? "").trim())].filter(Boolean))].sort((a, b) =>
        a.localeCompare(b),
      ),
    [items, masters.categories],
  );

  /** Choosing a catalogue item fills in its rate, unit and tax — the usual billing shortcut. */
  function applyItem(idx: number, item: Item) {
    setLine(idx, {
      itemId: item.id,
      itemName: item.name,
      // Seeded, not linked: the line keeps its own copy so a later edit to the master doesn't
      // silently rewrite the HSN on an invoice that has already been issued.
      hsn: item.hsn ?? "",
      // KAN-105: the item's category comes across; the buyer can change or clear it on the line.
      category: item.category ?? "",
      unit: item.unit || "NONE",
      rate: isPurchase ? item.purchasePrice : item.salePrice,
      // The catalogue stores a bare rate, so read it as intra-state GST — the picker can be
      // switched to the IGST twin on the line if this supply crosses a state border.
      // A rate set for the whole order on the Tax line wins over the catalogue's.
      taxCode: codeForSupply(bulkTaxCode ?? gstCodeForPercent(item.taxPercent), interState),
    });
  }

  /** Returns the saved document so the Print / Share actions can act on it, or null if it failed. */
  async function save(again = false, asDraft = false): Promise<Invoice | null> {
    if (lock?.edit) {
      setError(lock.edit);
      return null;
    }
    const clean = lines.filter((l) => l.itemName.trim());
    if (clean.length === 0) {
      setError("Add at least one item.");
      return null;
    }
    // A credit bill must be tied to a party so the outstanding balance has an owner.
    if (!isCash && !partyId && !noToggle) {
      setError(`Select a ${isPurchase ? "supplier" : "customer"} for a credit bill.`);
      return null;
    }
    // Planning docs and returns always need a party.
    if (partyRequired && !partyId) {
      setError("Select a party.");
      return null;
    }
    // Every document must be booked against a project.
    if (!selectedProjectId) {
      setError("Select a project.");
      return null;
    }
    setSaving(true);
    setError("");
    try {
      const body: vyapar.InvoiceInput = {
        docType,
        priceIncludesTax: priceHasTax,
        projectId: selectedProjectId ? Number(selectedProjectId) : null,
        invoiceNo: invoiceNo || undefined,
        invoicePrefix: invoicePrefix || null,
        partyId: partyId ? Number(partyId) : null,
        invoiceDate,
        dueDate: dueDate || null,
        discount: discountPercent > 0 ? 0 : Number(discountAmount) || 0,
        discountPercent: Number(discountPercent) || 0,
        roundOff: calc.roundOff,
        paidAmount: noPayment ? 0 : Math.min(displayReceived, calc.total),
        isCash: noPayment ? false : isCash,
        paymentType: noPayment ? "Credit" : displayReceived > 0 ? paymentMode : "Credit",
        // The account behind that Payment Type. The bank balance and statement are derived from
        // bankAccountId, so a settled document that only carried the account's *name* never showed
        // up against the account the user picked. See bankScope.useBankAccountResolver.
        bankAccountId: noPayment || displayReceived <= 0 ? null : bankAccountFor(paymentMode),
        paymentReference: displayReceived > 0 ? paymentReference || null : null,
        ...(hasCategory ? { paymentCategory } : {}),
        // Only meaningful on a cash bill with no party — otherwise the party carries the address.
        billingName: !partyId && partyText.trim() ? partyText.trim() : null,
        billingAddress: !partyId && billingAddress.trim() ? billingAddress.trim() : null,
        // Place of supply decides IGST vs CGST/SGST on a sale. A purchase order is not a tax
        // document — no tax is charged by it — so the field is not shown there and not sent.
        // A prefilled form was opened from another module's screen — an RFQ award or a
        // subcontractor bill. Stamp where it came from so that module can list its own documents
        // rather than the firm's entire purchase ledger. Editing later never clears it.
        sourceModule: prefill ? "PROCUREMENT" : undefined,
        sourceRef: prefill?.rfqNo ?? undefined,
        // On a purchase this is the supplier's state, taken from its GSTIN — kept for the GST reports.
        stateOfSupply: gstDriven ? stateOfSupply || null : null,
        billToName: showBillShip ? billShip.billToName.trim() || null : null,
        billToAddress: showBillShip ? billShip.billToAddress.trim() || null : null,
        billToGstin: showBillShip ? billShip.billToGstin.trim() || null : null,
        shipToName: showBillShip ? billShip.shipToName.trim() || null : null,
        shipToAddress: showBillShip ? billShip.shipToAddress.trim() || null : null,
        shipToGstin: showBillShip ? billShip.shipToGstin.trim() || null : null,
        terms: showTerms ? terms || null : existing?.terms ?? null,
        notes: notes || null,
        description: description.trim() || null,
        imageDataUrl,
        documentName,
        documentDataUrl,
        lines: clean.map((l) => {
          const taxPct = gstPercent(l.taxCode);
          const rawRate = Number(l.rate) || 0;
          // Persist the tax-exclusive base rate; the server re-applies tax on top.
          // Four decimals: at two, ₹100 @ 18% became 84.75 and came back as ₹100.01.
          const rate = priceHasTax ? Number((rawRate / (1 + taxPct / 100)).toFixed(4)) : rawRate;
          return {
            itemId: l.itemId,
            itemName: l.itemName.trim(),
            description: l.description || null,
            hsn: l.hsn.trim() || null,
            unit: l.unit === "NONE" ? null : l.unit,
            quantity: Number(l.quantity) || 1,
            rate,
            discountPercent: Number(l.discountPercent) || 0,
            taxPercent: taxPct,
            taxCode: l.taxCode,
            // ITC is a claim on what you buy — a sale line has no such concept.
            itcEligibility: isPurchase ? l.itcEligibility || null : null,
            category: isPurchaseOrder ? l.category.trim() || null : null,
          };
        }),
      };
      // When the receipt also settles other bills, the money can't live on this document's
      // paidAmount alone — it becomes a real payment whose links the server uses to recompute
      // every touched document's paid amount (including this one).
      const spreading = !noPayment && paymentLinks.length > 0 && displayReceived > 0;
      if (spreading) body.paidAmount = 0;

      const saved = existing
        ? await (saveExisting ?? vyapar.updateInvoice)(existing.id, body)
        : await (createNew ?? vyapar.createInvoice)(body, asDraft && docType === "PURCHASE_ORDER" ? { draft: true } : undefined);

      if (spreading) {
        const spentElsewhere = paymentLinks.reduce((s, l) => s + l.amount, 0);
        const onThisDoc = Math.max(0, Math.min(displayReceived - spentElsewhere, calc.total));
        await vyapar.createPayment({
          direction: isPurchase ? "OUT" : "IN",
          partyId: Number(partyId),
          amount: displayReceived,
          mode: paymentMode,
          bankAccountId: bankAccountFor(paymentMode),
          reference: paymentReference || null,
          paymentDate: invoiceDate,
          projectId: selectedProjectId ? Number(selectedProjectId) : null,
          links: [
            ...(onThisDoc > 0 ? [{ invoiceId: saved.id, amount: onThisDoc }] : []),
            ...paymentLinks,
          ],
        });
      }

      // Material requests carried into this PO: their lines now count as ordered on it, capped at
      // what the PO actually carries of each material (the buyer may have trimmed a quantity).
      if (!existing && docType === "PURCHASE_ORDER" && prefill?.mrLines?.length) {
        const onPo = new Map<number, number>();
        for (const l of clean) if (l.itemId != null) onPo.set(l.itemId, (onPo.get(l.itemId) ?? 0) + (Number(l.quantity) || 0));
        const failed: string[] = [];
        for (const m of prefill.mrLines) {
          const left = onPo.get(m.itemId) ?? 0;
          const q = Math.min(left, m.quantity);
          if (q <= 0) continue;
          onPo.set(m.itemId, left - q);
          try {
            await wh.orderRequestLine(m.requestId, m.lineId, { poId: saved.id, quantity: q });
          } catch {
            failed.push(m.requestNo);
          }
        }
        if (failed.length) alert(`The PO is saved, but ${[...new Set(failed)].join(", ")} couldn't be marked as ordered — link it from Material requests.`);
      }

      // Split payment: each extra "Payment type" line is its own receipt against this document.
      // Posting them rather than folding them into paidAmount keeps the account each portion
      // landed in visible — which is the whole point of splitting it.
      for (const p of extraPayments) {
        if (p.amount <= 0 || !partyId) continue;
        await vyapar.createPayment({
          direction: isPurchase ? "OUT" : "IN",
          partyId: Number(partyId),
          amount: p.amount,
          mode: p.mode,
          bankAccountId: bankAccountFor(p.mode),
          reference: p.reference || null,
          paymentDate: invoiceDate,
          projectId: selectedProjectId ? Number(selectedProjectId) : null,
          links: [{ invoiceId: saved.id, amount: p.amount }],
        });
      }
      // The document now has an id, so anything picked before it was saved can be attached. This
      // runs after the payments above deliberately: a failed upload must not cost the user the
      // document and its receipts, so it is reported without unwinding the save.
      try {
        await pendingFiles.flush(saved.id, selectedProjectId ? Number(selectedProjectId) : null);
      } catch (err) {
        setError(
          err instanceof Error
            ? `Saved, but a file didn't attach: ${err.message}`
            : "Saved, but a file didn't attach."
        );
      }

      if (again) {
        // Vyapar's "Save & New": keep the form open with a clean slate and the party retained, so
        // a run of documents for the same customer can be entered without reopening the form.
        setInvoiceNo("");
        setLines([emptyLine(isPurchase, bulkTaxCode), emptyLine(isPurchase, bulkTaxCode)]);
        setDescription("");
        setShowDescription(false);
        setImageDataUrl(null);
        setDocumentName(null);
        setDocumentDataUrl(null);
        setScanOnlyPreview(null);
        setScanNote(null);
        pendingFiles.clear();
        setPreviewOpen(false);
        lastScanLines.current = [];
        setReceived(0);
        setReceivedTouched(false);
        setNotes("");
        setDiscountPercent(0);
        setDiscountAmount(0);
        setSaving(false);
      }
      draft.clear();
      onSaved(again);
      return saved;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save this document.");
      setSaving(false);
      return null;
    }
  }

  /**
   * Vyapar's Print / Share act on a real document, so an unsaved form is saved first — the same
   * order Vyapar uses. The drawer stays open afterwards so the user can keep editing.
   */
  async function saveThen(action: "download" | "print" | "share") {
    if (lock?.output) {
      setError(lock.output);
      return;
    }
    // An order that can't be changed is acted on as it stands — there is nothing to save.
    const saved = lock?.edit && existing ? existing : await save(false);
    if (!saved) return;
    if (action === "download") await downloadInvoicePdf(saved, selectedParty, items);
    else if (action === "print")
      await printRows(
        `${saved.invoiceNo || `#${saved.id}`}`,
        ["Item", "Qty", "Rate", "Tax", "Amount"],
        saved.lines.map((l) => [l.itemName, l.quantity, inr(l.rate), inr(l.taxAmount), inr(l.amount)]),
        `${saved.partyName ?? "—"} · ${saved.invoiceDate ?? ""} · Total ${inr(saved.total)}`
      );
    else if (onShareDoc) onShareDoc(saved);
    else shareInvoice(saved, parties);
  }

  /**
   * Every party is selectable on every document.
   *
   * Vyapar has no customer/supplier field at all — the direction is derived from the transactions
   * a party appears in, so the same firm can both buy from you and sell to you. We keep the
   * `partyType` column (it drives grouping and reporting elsewhere) but no longer filter by it:
   * hiding a supplier from a sale was the concrete bug that behaviour caused. The likely side is
   * sorted first so the common case is still one keystroke away.
   */
  /**
   * Saves a prefix into Settings → Transaction for this document type and selects it, so a new
   * series no longer means abandoning the half-filled bill to go and set it up.
   */
  async function addPrefix() {
    const clean = (newPrefix ?? "").trim();
    if (!clean) return;
    let byType: Record<string, string> = {};
    try {
      byType = settings.prefixes ? (JSON.parse(settings.prefixes) as Record<string, string>) : {};
    } catch {}
    const list = configuredPrefixes(settings.prefixes, docType);
    if (!list.includes(clean)) {
      byType[docType] = [...list, clean].join(",");
      try {
        await saveSettings({ ...settings, prefixes: JSON.stringify(byType) });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't save the prefix.");
        return;
      }
    }
    setInvoicePrefix(clean);
    setNewPrefix(null);
  }

  /**
   * Prefixes offered for this document type, plus whatever the document already carries (so
   * editing an old bill never silently rewrites its number) and a "None" escape.
   */
  const existingPrefix = existing?.invoicePrefix ?? "";
  const configuredPrefixList = settings.prefixes;
  const prefixOptions = useMemo(() => {
    const all = [
      ...new Set([...configuredPrefixes(configuredPrefixList, docType), ...(existingPrefix ? [existingPrefix] : [])]),
    ];
    return [{ value: "", label: "None" }, ...all.map((p) => ({ value: p, label: p }))];
  }, [configuredPrefixList, docType, existingPrefix]);

  const partyOptions = useMemo(() => {
    const wanted = isSupplierSide ? "SUPPLIER" : "CUSTOMER";
    // Deactivated parties stay out of the picker — except one already on this document.
    return vyapar.partiesForProject(parties, selectedProjectId)
      .filter((p) => p.isActive !== false || String(p.id) === partyId)
      .sort((a, b) => {
      const rank = (p: Party) => (p.partyType === wanted ? 0 : 1);
      return rank(a) - rank(b) || a.name.localeCompare(b.name);
    });
  }, [parties, isSupplierSide, partyId, selectedProjectId]);

  return (
    <Drawer
      title={existing ? existing.invoiceNo : docHeading}
      onClose={onClose}
      onSave={lock?.edit ? undefined : () => save(false)}
      // Only offered when creating — "Save & New" on an edit would be a confusing no-op.
      onSaveAndNew={existing || lock?.edit || prefill?.mrLines?.length || hideSaveAndNew ? undefined : () => save(true)}
      saveLabel={saving ? "Saving…" : "Save"}
      dirty={dirty}
      width={showPreview ? "max-w-[98vw]" : "max-w-6xl"}
      footer={
        <>
          {/* Vyapar keeps LINK PAYMENT permanently in the bottom-left of a document form: the
              money received with this bill can settle *other* open bills for the same party.
              We used to hide it until an amount had been typed, so it looked missing. */}
          <button
            type="button"
            disabled={noPayment || !partyId}
            title={
              noPayment
                ? "This document type doesn't carry a payment."
                : !partyId
                  ? "Pick a party first — a receipt has to belong to someone."
                  : "Settle other open bills for this party with this receipt"
            }
            onClick={() => setLinkingPayment(true)}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold tracking-wide text-white uppercase transition-all duration-150 hover:bg-emerald-700 active:scale-95 disabled:cursor-not-allowed disabled:bg-gray-300"
          >
            <Link2 size={14} /> Link Payment
            {paymentLinks.length > 0 && (
              <span className="rounded bg-white/25 px-1.5 text-xs">{paymentLinks.length}</span>
            )}
          </button>
          {docType === "PURCHASE_ORDER" && !existing && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void save(false, true)}
              title="Keep this PO as a draft — it isn't sent for approval and can't be received until it's published"
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:border-brand-accent hover:text-brand-accent disabled:opacity-60"
            >
              Save as Draft
            </button>
          )}
          {!lock?.output && (
            <SaveMenu
              onDownload={() => saveThen("download")}
              onPrint={() => saveThen("print")}
              onShare={() => saveThen("share")}
              onSaveAndNew={existing || lock?.edit || prefill?.mrLines?.length || hideSaveAndNew ? undefined : () => save(true)}
              busy={saving}
            />
          )}
        </>
      }
    >
      <div className={showPreview ? "grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" : ""}>
      {showPreview && preview && (
        <BillPreviewPane
          name={preview.name}
          dataUrl={preview.dataUrl}
          scanning={scanning}
          status={scanStatus}
          note={scanNote}
          onRead={scanReady ? () => void scanAttached() : undefined}
          onClose={() => setPreviewOpen(false)}
        />
      )}
      <div className="min-w-0 space-y-5">
        {existing && docType === "PURCHASE_ORDER" && approvalType && !approval && (
          <PoDraftBar entityId={existing.id} onPublished={() => onApprovalChanged?.()} />
        )}
        {existing && approval && approvalType && approval.status !== "CANCELLED" && (
          <ApprovalPanel
            entityType={approvalType}
            entityId={existing.id}
            state={approval}
            onChanged={() => onApprovalChanged?.()}
            allowRecall={docType === "PURCHASE_ORDER"}
            rejectHint="Rejecting cancels this document — it keeps its number, stops counting in balances and stock, and can be reopened once fixed."
          />
        )}
        {(lock?.edit || lock?.output) && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <Lock size={15} className="mt-0.5 shrink-0" />
            <span>{lock.edit ?? lock.output}</span>
          </div>
        )}
        <fieldset disabled={!!lock?.edit} className="m-0 min-w-0 space-y-5 border-0 p-0">
        {draft.offered && (
          <DraftBanner what={docHeading.toLowerCase()} savedAt={draft.offered.savedAt} onRestore={restoreDraft} onDiscard={draft.clear} />
        )}
        {error && (
          <div ref={errorRef} className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">
            {error}
          </div>
        )}

        {/* Credit ↔ Cash toggle, exactly like Vyapar's form header (payment docs only) */}
        <div className="flex items-center gap-3">
          <span className="text-base font-semibold text-gray-800">{docHeading}</span>
          {!noToggle && (
            <div className="flex items-center gap-2">
              <span className={`text-sm ${!isCash ? "font-medium text-brand-accent" : "text-gray-400"}`}>Credit</span>
              <button
                type="button"
                role="switch"
                aria-checked={isCash}
                onClick={() => {
                  // Cash means received in full; Credit means nothing received until typed in.
                  const next = !isCash;
                  setIsCash(next);
                  setReceiveOn(next);
                  setReceivedTouched(false);
                }}
                className={`relative h-6 w-11 rounded-full transition-colors duration-200 ${isCash ? "bg-brand-accent" : "bg-gray-300"}`}
              >
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${isCash ? "left-[22px]" : "left-0.5"}`} />
              </button>
              <span className={`text-sm ${isCash ? "font-medium text-brand-accent" : "text-gray-400"}`}>Cash</span>
            </div>
          )}
          <div className="ml-auto flex items-center gap-2">
            {preview && !showPreview && (
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 transition-all duration-150 hover:border-brand-accent hover:text-brand-accent active:scale-95"
              >
                <Eye size={14} /> Show bill
              </button>
            )}
            <button
              type="button"
              onClick={() => scanInputRef.current?.click()}
              disabled={scanning || !scanReady}
              title={
                scanReady
                  ? "Pick the PDF or a photo of the document — AI reads its details into this form for you to check"
                  : SCAN_NOT_READY
              }
              className="flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-sm font-medium text-violet-700 transition-all duration-150 hover:border-violet-400 hover:bg-violet-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Sparkles size={14} /> {scanning ? "Reading…" : "Scan with AI"}
            </button>
            <input
              ref={scanInputRef}
              type="file"
              accept={SCAN_ACCEPT}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void scanFile(file);
              }}
            />
          </div>
        </div>

        {/* Party on the left, document meta on the right */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="space-y-3">
            <Field label="Project *">
              <Select
                value={selectedProjectId}
                onChange={setSelectedProjectId}
                placeholder="Select project"
                options={[{ value: "", label: "Select project" }, ...projects.map((p) => ({ value: p.id, label: p.name }))]}
              />
            </Field>
            <div>
              <Field label={isCash && !partyRequired ? "Billing Name (Optional)" : partyRequired ? "Party *" : isPurchase ? "Supplier *" : "Customer *"}>
                <TypeaheadPicker<Party>
                  value={partyText}
                  onChange={(text) => {
                    setPartyText(text);
                    // Editing the text clears the selection until another party is picked.
                    setPartyId("");
                  }}
                  rows={partyOptions}
                  getKey={(p) => p.id}
                  getLabel={(p) => p.name}
                  columns={[
                    {
                      label: "Balance",
                      get: (p) => inr(Math.abs(p.balance)),
                      className: (p) => (p.balance >= 0 ? "text-emerald-600" : "text-rose-600"),
                    },
                  ]}
                  onPick={pickParty}
                  onCreate={(typed) => setCreatingParty(typed)}
                  createLabel="Add Party"
                  placeholder="Search by Name/Phone"
                />
              </Field>
              {selectedParty && (
                <div className={`mt-1 text-xs font-medium ${selectedParty.balance >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                  Bal: {inr(Math.abs(selectedParty.balance))} {selectedParty.balance >= 0 ? "to receive" : "to pay"}
                </div>
              )}
            </div>
            <Field label="Phone No.">
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className="input" placeholder="Phone No." />
            </Field>

            {/* Cash mode: Vyapar drops the party requirement and takes a walk-in's name and
                address instead, with the saved-party list tucked behind SHOW PARTIES. */}
            {isCash && !partyRequired && (
              <Field label="Billing Address">
                <textarea
                  value={billingAddress}
                  onChange={(e) => setBillingAddress(e.target.value)}
                  rows={3}
                  className="input resize-none"
                  placeholder="Billing Address"
                />
              </Field>
            )}
          </div>

          <div className="space-y-3">
            {singleNumber ? (
              <Field label={numberLabel}>
                <input
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value)}
                  placeholder="Auto"
                  className={`input ${numberClash ? "border-rose-400 bg-rose-50/40" : ""}`}
                />
              </Field>
            ) : (
              <Field label={numberLabel}>
                <div className="flex gap-2">
                  {/* Vyapar picks the prefix from the ones configured per document type in
                      Settings → Transaction, rather than letting each bill invent its own. */}
                  <Select
                    value={invoicePrefix}
                    onChange={setInvoicePrefix}
                    size="sm"
                    className="w-36"
                    options={prefixOptions}
                    onCreate={() => setNewPrefix("")}
                    createLabel="Add new prefix"
                  />
                  <input
                    value={invoiceNo}
                    onChange={(e) => setInvoiceNo(e.target.value)}
                    placeholder="Auto"
                    className={`input flex-1 ${numberClash ? "border-rose-400 bg-rose-50/40" : ""}`}
                  />
                </div>
                {newPrefix !== null && (
                  <div className="mt-2 flex items-center gap-2 rounded-lg border border-cyan-200 bg-cyan-50/50 p-2">
                    <input
                      value={newPrefix}
                      onChange={(e) => setNewPrefix(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void addPrefix();
                        }
                      }}
                      placeholder="e.g. HTB/26-27/"
                      autoFocus
                      className="input flex-1 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => void addPrefix()}
                      disabled={!newPrefix.trim()}
                      className="rounded-lg bg-brand-accent px-3 py-1.5 text-sm font-medium text-white transition-opacity duration-150 hover:opacity-90 disabled:opacity-40"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewPrefix(null)}
                      aria-label="Cancel new prefix"
                      className="rounded-lg p-1.5 text-gray-400 transition-colors duration-150 hover:bg-white hover:text-gray-600"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}
              </Field>
            )}
            <div className={showDueDate ? "grid grid-cols-2 gap-3" : ""}>
              <Field label={dateLabel}>
                <DatePicker value={invoiceDate} onChange={setInvoiceDate} placeholder={dateLabel.toLowerCase()} />
              </Field>
              {showDueDate && (
                <Field label="Due Date">
                  <DatePicker value={dueDate} onChange={setDueDate} min={invoiceDate || undefined} placeholder="Due date" />
                </Field>
              )}
            </div>
            {showStateOfSupply && (
              <Field label="State of supply">
                <Select
                  value={stateOfSupply}
                  onChange={changeSupplyState}
                  placeholder="Select"
                  options={[{ value: "", label: "Select" }, ...STATES_OF_SUPPLY.map((s) => ({ value: s, label: s }))]}
                />
              </Field>
            )}
            {showBillShip && (() => {
              const shown = billShipWithParty();
              return (
                <Field label="Bill To / Ship To">
                  <button
                    type="button"
                    onClick={() => setAddrOpen(true)}
                    className="flex w-full items-center justify-between rounded-lg border border-gray-200 px-3 py-2 text-left text-sm transition-colors duration-150 hover:border-brand-accent"
                  >
                    <span className="min-w-0 truncate text-gray-700">
                      {shown.billToName || shown.shipToName ? (
                        <>
                          {shown.billToName || "—"}
                          {shown.shipToName && shown.shipToName !== shown.billToName && (
                            <span className="text-gray-400"> → {shown.shipToName}</span>
                          )}
                        </>
                      ) : (
                        <span className="text-gray-400">Not set</span>
                      )}
                    </span>
                    <span className="shrink-0 text-xs font-medium text-brand-accent">
                      {shown.billToName || shown.shipToName ? "View / edit" : "+ Add"}
                    </span>
                  </button>
                  {gstDriven && (
                    <p className="mt-1 text-xs text-gray-500">
                      {isTaxedPurchase
                        ? !stateOfSupply
                          ? "Add the supplier's GSTIN to set CGST/SGST or IGST automatically."
                          : !homeState
                            ? "Add the Bill To GSTIN to set CGST/SGST or IGST automatically."
                            : interState
                              ? `IGST — supplier in ${stateOfSupply}, billed to ${homeState}.`
                              : `CGST + SGST — supplier and Bill To both in ${homeState}.`
                        : !stateOfSupply
                          ? "Add the customer's GSTIN or state (Bill To / Ship To) to set CGST/SGST or IGST automatically."
                          : !homeState
                            ? "Add your company GSTIN in Settings → Company to set CGST/SGST or IGST automatically."
                            : interState
                              ? `IGST — customer in ${stateOfSupply}, we are in ${homeState}.`
                              : `CGST + SGST — customer and us both in ${homeState}.`}
                    </p>
                  )}
                </Field>
              );
            })()}
          </div>
        </div>

        {/* Line grid */}
        <div className="overflow-x-auto rounded-xl border border-gray-200">
          <table className={`w-full ${isPurchase ? "min-w-[1220px]" : "min-w-[1100px]"} vy-grid text-sm`}>
            <thead>
              {/* Vyapar groups the grid header: DISCOUNT and TAX each span a % and an Amount
                  column, so the two pairs read as one concept rather than four loose columns. */}
              <tr className="border-b border-gray-100 bg-gray-50 text-center text-[11px] font-medium tracking-wide text-gray-500 uppercase">
                <th colSpan={isPurchaseOrder ? 7 : 6} className="px-2 pt-2" />
                <th colSpan={2} className="border-l border-gray-200 px-2 pt-2">Discount</th>
                <th colSpan={2} className="border-l border-gray-200 px-2 pt-2">Tax</th>
                <th colSpan={2} className="px-2 pt-2" />
              </tr>
              <tr className="border-b border-gray-200 bg-gray-50 text-left text-[11px] font-medium tracking-wide text-gray-500 uppercase">
                <th className="w-8 px-2 py-2 text-center">#</th>
                {/* Vyapar-8/9: the description sits on a second line under the item (as Vyapar
                    prints it), so the item takes the width the Description column had. */}
                <th className="min-w-[260px] px-2 py-2">Item / Description</th>
                {/* HSN/SAC sits beside the description because that's where the person entering a
                    line is already looking, and a GST invoice is not compliant without it. */}
                <th className="w-24 min-w-[80px] px-2 py-2">HSN/SAC</th>
                {isPurchaseOrder && <th className="w-36 min-w-[130px] px-2 py-2">Category</th>}
                <th className="w-20 min-w-[72px] px-2 py-2 text-right">Qty</th>
                <th className="w-24 min-w-[88px] px-2 py-2">Unit</th>
                <th className="w-32 min-w-[110px] px-2 py-2 text-right">
                  <div className="flex flex-col items-end gap-1">
                    <span>Price/Unit</span>
                    <select
                      value={priceHasTax ? "with" : "without"}
                      onChange={(e) => setPriceHasTax(e.target.value === "with")}
                      className="rounded border border-gray-200 bg-white px-1 py-0.5 text-[10px] font-normal normal-case text-gray-600 outline-none focus:border-cyan-500"
                    >
                      <option value="without">Without Tax</option>
                      <option value="with">With Tax</option>
                    </select>
                  </div>
                </th>
                {/* KAN-71: auto table layout squeezed the discount % to a sliver when the form isn't
                    maximised — every number column keeps a floor width now. */}
                <th className="w-20 min-w-[72px] px-2 py-1 text-right">%</th>
                <th className="w-24 min-w-[88px] px-2 py-1 text-right">Amount</th>
                {/* Wide enough for "Ineligible as Per Section 17(5)" — the longest ITC label. */}
                <th className={`${isPurchase ? "w-56 min-w-[200px]" : "w-32 min-w-[120px]"} px-2 py-1 text-right`}>%</th>
                <th className="w-24 min-w-[88px] px-2 py-1 text-right">Amount</th>
                <th className="w-28 min-w-[100px] px-2 py-2 text-right">Amount</th>
                <th className="w-8 px-1 py-2" />
              </tr>
            </thead>
            <tbody>
              {lines.map((l, idx) => (
                <tr key={idx} className="group/row border-b border-gray-50 align-top last:border-b-0 hover:bg-cyan-50/20">
                  {/* Vyapar reveals a move handle and a delete on hover at the row start. */}
                  <td className="group/num px-1 py-1.5 text-center text-xs text-gray-400">
                    <span className="inline-flex items-center gap-0.5">
                      <button
                        type="button"
                        title="Move row up"
                        aria-label={`Move row ${idx + 1} up`}
                        disabled={idx === 0}
                        onClick={() => moveLine(idx, -1)}
                        className="rounded p-0.5 text-gray-300 opacity-0 transition-opacity duration-150 group-hover/row:opacity-100 hover:text-brand-accent disabled:!opacity-0"
                      >
                        <GripVertical size={12} />
                      </button>
                      <span>{idx + 1}</span>
                    </span>
                  </td>
                  <td className="px-2 py-1.5">
                    <TypeaheadPicker<Item>
                      value={l.itemName}
                      // Typing over a picked item detaches it — the line becomes a free-text entry,
                      // which Vyapar allows for one-off charges that aren't in the catalogue.
                      onChange={(text) => setLine(idx, { itemName: text, itemId: null })}
                      rows={items}
                      getKey={(i) => i.id}
                      getLabel={(i) => i.name}
                      columns={[
                        { label: "Sale Price", get: (i) => inr(i.salePrice) },
                        { label: "Purchase Price", get: (i) => inr(i.purchasePrice) },
                        {
                          label: "Stock",
                          get: (i) => formatQty(i.stockQty),
                          className: (i) => (i.lowStock ? "text-rose-600" : "text-emerald-600"),
                        },
                      ]}
                      onPick={(item) => applyItem(idx, item)}
                      onCreate={(typed) => setCreatingItem({ idx, name: typed })}
                      createLabel="Add Item"
                      placeholder="Item name"
                    />
                    <input
                      value={l.description}
                      onChange={(e) => setLine(idx, { description: e.target.value })}
                      placeholder="Add description"
                      className="vy-sub w-full px-2 py-1 text-xs text-gray-500 outline-none"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      value={l.hsn}
                      onChange={(e) => setLine(idx, { hsn: e.target.value })}
                      placeholder="HSN"
                      className="w-full rounded-md border border-gray-200 px-2 py-1 text-sm outline-none focus:border-cyan-500"
                    />
                  </td>
                  {isPurchaseOrder && (
                    <td className="px-2 py-1.5">
                      <Select
                        value={l.category}
                        onChange={(v) => setLine(idx, { category: v })}
                        size="sm"
                        placeholder="—"
                        options={[
                          { value: "", label: "None" },
                          ...[...new Set([...categoryNames, l.category].filter(Boolean))].map((c) => ({ value: c, label: c })),
                        ]}
                      />
                    </td>
                  )}
                  <Num value={l.quantity} onChange={(v) => setLine(idx, { quantity: v })} />
                  <td className="px-2 py-1.5">
                    <Select
                      value={l.unit}
                      onChange={(v) => (v === ADD_UNIT ? setCreatingUnit(idx) : setLine(idx, { unit: v }))}
                      size="sm"
                      options={unitOptionsFor(l).map((o) => ({ ...o, removable: o.removable && o.value !== l.unit }))}
                      onRemove={hideUnit}
                    />
                  </td>
                  <Num value={l.rate} onChange={(v) => setLine(idx, { rate: v })} />
                  <Num value={l.discountPercent} onChange={(v) => setLine(idx, { discountPercent: v })} />
                  {/* Discount ₹ is editable in Vyapar and back-solves the percentage. */}
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      value={calc.rows[idx] ? Number(calc.rows[idx].disc.toFixed(2)) : 0}
                      onChange={(e) => {
                        const amount = Number(e.target.value) || 0;
                        const gross = (Number(l.quantity) || 0) * (calc.rows[idx]?.baseRate ?? 0);
                        setLine(idx, { discountPercent: gross > 0 ? (amount / gross) * 100 : 0 });
                      }}
                      className="w-full rounded-md border border-gray-200 px-2 py-1 text-right text-sm outline-none focus:border-cyan-500"
                    />
                  </td>
                  {/* Vyapar's Tax cell: the GST code, plus (on a purchase) the ITC claim beneath
                      it. Both are pickers — an arbitrary typed rate is how you end up with a 17%
                      line that no return will accept. */}
                  <td className="px-2 py-1.5 align-top">
                    <Select
                      value={l.taxCode}
                      onChange={(v) => setLine(idx, { taxCode: v })}
                      size="sm"
                      placeholder="Select"
                      options={gstRateOptions(l.taxCode, taxKind)}
                      onCreate={() => {
                        const code = promptGstRate();
                        if (code) setLine(idx, { taxCode: taxKind ? codeForSupply(code, taxKind === "IGST") : code });
                      }}
                      createLabel="Add GST rate"
                      onRemove={(code) => {
                        removeGstRate(percentOfCode(code));
                        bumpRates((n) => n + 1);
                      }}
                    />
                    {isPurchase && (
                      <div className="mt-1">
                        <Select
                          value={l.itcEligibility}
                          onChange={(v) => setLine(idx, { itcEligibility: v })}
                          size="sm"
                          placeholder="ITC eligibility"
                          title="Input tax credit eligibility"
                          options={ITC_ELIGIBILITY.map((o) => ({ value: o, label: o }))}
                        />
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-right text-gray-500">{calc.rows[idx] ? inr(calc.rows[idx].tax) : "—"}</td>
                  <td className="px-2 py-1.5 text-right font-medium text-gray-800">{calc.rows[idx] ? inr(calc.rows[idx].amount) : "—"}</td>
                  <td className="px-1 py-1.5">
                    {lines.length > 1 && (
                      <button
                        onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}
                        className="rounded-md p-1 text-gray-300 transition-colors duration-150 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {/* Totals row, as in Vyapar's grid footer */}
              <tr className="border-t border-gray-200 bg-gray-50 text-sm font-medium text-gray-700">
                <td className="px-2 py-2" />
                <td className="px-2 py-2">
                  <button
                    onClick={() => setLines((p) => [...p, emptyLine(isPurchase, bulkTaxCode)])}
                    className="flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-600 transition-all duration-150 hover:border-brand-accent hover:text-brand-accent active:scale-95"
                  >
                    <Plus size={12} /> Add Row
                  </button>
                </td>
                <td className="px-2 py-2 text-right text-xs text-gray-500">TOTAL</td>
                {isPurchaseOrder && <td />}
                <td className="px-2 py-2 text-right">{calc.qty}</td>
                <td />
                <td />
                <td />
                <td className="px-2 py-2 text-right">{inr(calc.discTotal)}</td>
                <td />
                <td className="px-2 py-2 text-right">{inr(calc.taxTotal)}</td>
                <td className="px-2 py-2 text-right">{inr(calc.net + calc.taxTotal)}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>

        {/* Vyapar's three columns under the grid: terms, then payment + attachments, then totals. */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="rounded-xl border border-gray-200 p-4">
            {showTerms && (
            <>
            <div className="mb-2 text-sm font-semibold text-gray-700">Terms &amp; Conditions</div>
            {/* Vyapar titles the block, and the title prints on the document. */}
            <div className="mb-2">
              <Field label="Title">
                <Select
                  value={termsTitle}
                  onChange={(t) => {
                    setTermsTitle(t);
                    // KAN-118: each title has its own predefined text (Settings → Transaction).
                    const preset = termsFormatsOf(settings)[t];
                    if (preset && preset.trim()) setTerms(preset);
                  }}
                  size="sm"
                  options={TERMS_TITLES.map((t) => ({ value: t, label: t }))}
                />
              </Field>
            </div>
            <textarea
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              rows={3}
              className="input resize-none"
            />
            </>
            )}
            {/* A PO shows Terms instead of Notes; an old PO that already has notes keeps them visible. */}
            {(!isPurchaseOrder || notes.trim() !== "") && (
            <div className={showTerms ? "mt-3" : ""}>
              <Field label="Notes">
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="input resize-none" />
              </Field>
            </div>
            )}
          </div>

          {/* Middle column — Payment Type / Reference No. / + Add Payment type, then the three
              attachment buttons. Vyapar shows all of this whether or not money has been received;
              hiding it until a Received amount was typed was our own invention. */}
          <div className="space-y-3 rounded-xl border border-gray-200 p-4">
            {hasCategory && (
              <Field label="Payment For">
                <Select
                  value={paymentCategory}
                  onChange={setPaymentCategory}
                  options={PAYMENT_CATEGORIES.map((c) => ({ value: c, label: c }))}
                />
              </Field>
            )}
            {!noPayment && (
              <>
                <Field label="Payment Type">
                  {nothingReceived ? (
                    <Select value="" onChange={() => {}} disabled placeholder="None" options={[{ value: "", label: "None" }]} />
                  ) : (
                    <Select value={paymentMode} onChange={setPaymentMode} options={paymentTypeOptions} />
                  )}
                </Field>
                {!nothingReceived && (
                  <Field label="Reference No.">
                    <input
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      placeholder="NEFT / cheque no"
                      className="input"
                    />
                  </Field>
                )}

                {extraPayments.map((p, i) => (
                  <div key={i} className="space-y-2 rounded-lg border border-dashed border-gray-200 p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium tracking-wide text-gray-400 uppercase">
                        Payment Type {i + 2}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExtraPayments((prev) => prev.filter((_, j) => j !== i))}
                        className="rounded p-0.5 text-gray-300 transition-colors duration-150 hover:bg-rose-50 hover:text-rose-600"
                        aria-label={`Remove payment type ${i + 2}`}
                      >
                        <X size={13} />
                      </button>
                    </div>
                    <Select
                      value={p.mode}
                      onChange={(v) =>
                        setExtraPayments((prev) => prev.map((x, j) => (j === i ? { ...x, mode: v } : x)))
                      }
                      size="sm"
                      options={paymentTypeOptions}
                    />
                    <div className="flex items-center gap-2">
                      <input
                        value={p.reference}
                        onChange={(e) =>
                          setExtraPayments((prev) => prev.map((x, j) => (j === i ? { ...x, reference: e.target.value } : x)))
                        }
                        placeholder="Reference"
                        className="w-full rounded-md border border-gray-200 px-2 py-1 text-sm outline-none focus:border-cyan-500"
                      />
                      <input
                        type="number"
                        value={p.amount}
                        onChange={(e) =>
                          setExtraPayments((prev) =>
                            prev.map((x, j) => (j === i ? { ...x, amount: Number(e.target.value) || 0 } : x))
                          )
                        }
                        placeholder="Amount"
                        className="w-28 rounded-md border border-gray-200 px-2 py-1 text-right text-sm outline-none focus:border-cyan-500"
                      />
                    </div>
                  </div>
                ))}

                {!nothingReceived && (
                <button
                  type="button"
                  onClick={() => setExtraPayments((prev) => [...prev, { mode: "Cash", reference: "", amount: 0 }])}
                  className="flex items-center gap-1 text-sm font-medium text-brand-accent transition-opacity duration-150 hover:opacity-80"
                >
                  <Plus size={13} /> Add Payment type
                </button>
                )}
              </>
            )}

            {/* ADD DESCRIPTION / ADD IMAGE / ADD DOCUMENT */}
            <div className={`space-y-2 ${!noPayment ? "border-t border-gray-100 pt-3" : ""}`}>
              {showDescription ? (
                <Field label="Description">
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={3}
                    autoFocus
                    className="input resize-none"
                    placeholder="Description"
                  />
                </Field>
              ) : (
                <AttachButton icon={FileText} label="Add Description" onClick={() => setShowDescription(true)} />
              )}

              {/*
                Attachments go to the shared file registry, not into this document's own columns.
                One row, one stored object — and the same file shows up in the project's Files tab
                under "Bills & Vouchers" with no copy and nothing to keep in step.

                The old `imageDataUrl` / `documentDataUrl` are shown read-only for documents saved
                before the change, and are still sent on save so editing one doesn't wipe it.
                Nothing new is ever written into them.
              */}
              {existing?.id ? (
                <ModuleAttachments
                  module="VYAPAR"
                  type={docType}
                  sourceId={existing.id}
                  projectId={selectedProjectId ? Number(selectedProjectId) : null}
                  label={`${docType.replace(/_/g, " ")} ${invoicePrefix}${invoiceNo}`.trim()}
                  party={selectedParty?.name}
                  legacy={[
                    ...(imageDataUrl ? [{ name: "Bill image", dataUrl: imageDataUrl }] : []),
                    ...(documentDataUrl
                      ? [{ name: documentName ?? "Document", dataUrl: documentDataUrl }]
                      : []),
                  ]}
                  compact
                />
              ) : (
                <PendingAttachmentList pending={pendingFiles} />
              )}
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50/60 p-4 text-sm">
            <Row label="Sub Total" value={inr(calc.net)} />
            {calc.rows.length > 0 ? (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-gray-500">Tax</span>
                  <div className="flex items-center gap-2">
                    <div
                      className="w-32"
                      title={bulkTaxMuted ? "Items have different GST: set it per item, or reset all." : "Set the GST of every item"}
                    >
                      {bulkTaxMuted ? (
                        <Select value="MIXED" onChange={() => {}} size="sm" disabled options={[{ value: "MIXED", label: "Mixed" }]} />
                      ) : (
                        <Select
                          value={shownBulkTax ?? "NONE"}
                          onChange={applyBulkTax}
                          size="sm"
                          disabled={!!lock?.edit}
                          options={gstRateOptions(shownBulkTax ?? "NONE", taxKind)}
                        />
                      )}
                    </div>
                    <span className="min-w-[5.5rem] text-right font-medium text-gray-800">{inr(calc.taxTotal)}</span>
                  </div>
                </div>
                {bulkTaxMuted && (
                  <p className="mt-1 text-right text-[11px] text-gray-500">
                    Items have different GST: set it per item, or{" "}
                    <button type="button" onClick={() => applyBulkTax("NONE")} className="font-medium text-cyan-700 hover:underline">
                      reset all
                    </button>
                    .
                  </p>
                )}
              </div>
            ) : (
              <Row label="Tax" value={inr(calc.taxTotal)} />
            )}
            {(calc.cgst > 0 || calc.igst > 0) && (
              <div className="space-y-1 border-l-2 border-gray-200 pl-3 text-xs">
                {calc.cgst > 0 && (
                  <>
                    <Row label={`CGST${taxRateSuffix(lines, "GST", 2)}`} value={inr(calc.cgst)} />
                    <Row label={`SGST${taxRateSuffix(lines, "GST", 2)}`} value={inr(calc.sgst)} />
                  </>
                )}
                {calc.igst > 0 && <Row label={`IGST${taxRateSuffix(lines, "IGST", 1)}`} value={inr(calc.igst)} />}
              </div>
            )}
            {showStateOfSupply && interState && calc.cgst > 0 && (
              <p className="text-[11px] text-amber-700">
                Place of supply is outside {ownState} — this should normally be IGST. Re-pick the state of supply to switch
                the lines.
              </p>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-gray-500">Discount</span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  value={discountPercent}
                  onChange={(e) => {
                    setDiscountPercent(Number(e.target.value));
                    if (Number(e.target.value) > 0) setDiscountAmount(0);
                  }}
                  className="w-16 rounded-md border border-gray-200 px-2 py-1 text-right text-sm outline-none focus:border-cyan-500"
                />
                <span className="text-xs text-gray-400">%</span>
                <span className="text-gray-300">–</span>
                <input
                  type="number"
                  value={discountPercent > 0 ? Math.round(calc.headerDisc) : discountAmount}
                  disabled={discountPercent > 0}
                  onChange={(e) => setDiscountAmount(Number(e.target.value))}
                  className="w-24 rounded-md border border-gray-200 px-2 py-1 text-right text-sm outline-none focus:border-cyan-500 disabled:bg-gray-100 disabled:text-gray-400"
                />
                <span className="text-xs text-gray-400">₹</span>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <label className="flex cursor-pointer items-center gap-2 text-gray-500">
                <input
                  type="checkbox"
                  checked={roundOffOn}
                  onChange={(e) => {
                    setRoundOffOn(e.target.checked);
                    setRoundOffOverride(null);
                  }}
                  className="h-4 w-4 accent-cyan-600"
                />
                Round Off
              </label>
              <input
                type="number"
                step="0.01"
                value={Number(calc.roundOff.toFixed(2))}
                disabled={!roundOffOn}
                onChange={(e) => setRoundOffOverride(Number(e.target.value) || 0)}
                className="w-24 rounded-md border border-gray-200 px-2 py-1 text-right text-sm outline-none focus:border-cyan-500 disabled:bg-gray-100 disabled:text-gray-400"
              />
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-gray-200 pt-2">
              <span className="font-semibold text-gray-700">Total</span>
              <span className="text-xl font-semibold text-gray-900">{inr(calc.total)}</span>
            </div>
            {/* Vyapar gates the received amount behind a checkbox — unticking it books the whole
                document as outstanding without having to zero the number by hand. */}
            {!noPayment && (
              <div className="mt-1 flex items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 text-gray-500">
                  <input
                    type="checkbox"
                    checked={receiveOn}
                    onChange={(e) => {
                      setReceiveOn(e.target.checked);
                      setReceivedTouched(false);
                    }}
                    className="h-4 w-4 accent-cyan-600"
                  />
                  {moneyLabel}
                </label>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-gray-400">₹</span>
                  <input
                    type="number"
                    value={displayReceived}
                    disabled={!receiveOn}
                    onChange={(e) => { setReceived(Number(e.target.value)); setReceivedTouched(true); }}
                    className="w-28 rounded-md border border-gray-200 px-2 py-1 text-right text-sm outline-none focus:border-cyan-500 disabled:bg-gray-100 disabled:text-gray-400"
                  />
                </div>
              </div>
            )}
            {/* Balance Due only means something once part of the money has come in; on a plain
                credit bill it would just repeat the total (Vyapar-16). */}
            {!noPayment && !nothingReceived && (
              <div className="flex items-center justify-between">
                <span className="text-gray-500">Balance Due</span>
                <span className={`font-medium ${balanceDue > 0 ? "text-rose-600" : "text-emerald-600"}`}>{inr(balanceDue)}</span>
              </div>
            )}
            {!noPayment && (
              <p className="pt-1 text-[11px] text-gray-400">
                {balanceDue <= 0
                  ? "Fully paid on save."
                  : nothingReceived
                    ? `On credit — the full ${inr(calc.total)} stays outstanding.`
                    : `${inr(balanceDue)} will stay outstanding.`}
              </p>
            )}
          </div>
        </div>

        {paymentLinks.length > 0 && (
          <p className="text-xs text-gray-500">
            This receipt also settles {paymentLinks.length} other transaction
            {paymentLinks.length > 1 ? "s" : ""}.
          </p>
        )}
        </fieldset>
      </div>
      </div>

      {linkingPayment && partyId && (
        <LinkPaymentDialog
          partyId={Number(partyId)}
          partyName={selectedParty?.name ?? "—"}
          received={displayReceived}
          onClose={() => setLinkingPayment(false)}
          onDone={(links, amount) => {
            setPaymentLinks(links);
            setReceived(amount);
            setReceivedTouched(true);
            setLinkingPayment(false);
          }}
        />
      )}

      {/* Inline masters — Vyapar's ⊕ Add Item / ⊕ Add Party rows open the real form, and the new
          record drops straight back into the line or field that asked for it. */}
      {creatingItem && (
        <ItemDialog
          initialName={creatingItem.name}
          onClose={() => setCreatingItem(null)}
          onSaved={(saved) => {
            onItemCreated?.(saved);
            applyItem(creatingItem.idx, saved);
            setCreatingItem(null);
          }}
        />
      )}

      {creatingUnit !== null && (
        <ItemMasterDialog
          kind="unit"
          taken={masters.units.map((u) => u.short)}
          onClose={() => setCreatingUnit(null)}
          onSubmit={(value) => {
            const unit = value as ManagedUnit;
            addUnit(unit);
            setLine(creatingUnit, { unit: unit.short });
            setCreatingUnit(null);
          }}
        />
      )}

      {creatingParty !== null && (
        <PartyDialog
          initialName={creatingParty}
          projectId={selectedProjectId ? Number(selectedProjectId) : null}
          onClose={() => setCreatingParty(null)}
          onSaved={(saved) => {
            onPartyCreated?.(saved);
            pickParty(saved);
            setCreatingParty(null);
          }}
        />
      )}

      {addrOpen && (
        <BillShipDialog
          value={{ ...billShipWithParty(), state: stateOfSupply }}
          // On a sale the customer's state decides GST vs IGST; a purchase reads the supplier's.
          askState={gstDriven && !isTaxedPurchase}
          projects={projects}
          projectId={selectedProjectId}
          onClose={() => setAddrOpen(false)}
          onSave={(next) => {
            saveBillShip(next);
            setAddrOpen(false);
          }}
        />
      )}
    </Drawer>
  );
}

/**
 * The `Download ▾` split button at the bottom-right of a document form. The caret menu carries
 * Share, Print and Save & New.
 */
function SaveMenu({
  onDownload,
  onPrint,
  onShare,
  onSaveAndNew,
  busy,
}: {
  onDownload: () => void;
  onPrint: () => void;
  onShare: () => void;
  onSaveAndNew?: () => void;
  busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative flex items-center">
      <button
        type="button"
        disabled={busy}
        onClick={onDownload}
        className="flex items-center gap-1.5 rounded-l-lg border border-r-0 border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors duration-150 hover:border-brand-accent hover:text-brand-accent disabled:opacity-60"
      >
        <Download size={14} /> Download
      </button>
      <button
        type="button"
        aria-label="More save actions"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="rounded-r-lg border border-gray-300 bg-white px-2 py-2 text-gray-500 transition-colors duration-150 hover:border-brand-accent hover:text-brand-accent"
      >
        <ChevronDown size={14} className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <>
          {/* Click-away catcher — the menu opens upward, out of the drawer's scroll area. */}
          <button type="button" aria-hidden className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
          <div className="animate-fade-in-scale absolute right-0 bottom-full z-50 mb-1 w-48 origin-bottom-right rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
            <MenuItem
              icon={Share2}
              label="Share"
              onClick={() => {
                setOpen(false);
                onShare();
              }}
            />
            <MenuItem
              icon={Printer}
              label="Print"
              onClick={() => {
                setOpen(false);
                onPrint();
              }}
            />
            {onSaveAndNew && (
              <MenuItem
                icon={Plus}
                label="Save & New"
                onClick={() => {
                  setOpen(false);
                  onSaveAndNew();
                }}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}

function MenuItem({
  icon: Icon,
  label,
  onClick,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-gray-700 transition-colors duration-150 hover:bg-gray-50"
    >
      <Icon size={14} className="text-gray-400" />
      {label}
    </button>
  );
}

/**
 * One of Vyapar's three attachment buttons. With `onFile` it opens a hidden file input; without,
 * it's a plain button (Add Description just reveals a textarea — there's nothing to pick).
 */
function AttachButton({
  icon: Icon,
  label,
  accept,
  onClick,
  onFile,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  accept?: string;
  onClick?: () => void;
  onFile?: (file: File) => void;
}) {
  const body = (
    <span className="flex items-center justify-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-xs font-medium tracking-wide text-gray-500 uppercase transition-colors duration-150 hover:border-brand-accent hover:text-brand-accent">
      <Icon size={14} />
      {label}
    </span>
  );
  if (!onFile) {
    return (
      <button type="button" onClick={onClick} className="block w-full cursor-pointer">
        {body}
      </button>
    );
  }
  return (
    <label className="block w-full cursor-pointer">
      <input
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Clear the input so re-picking the same file still fires a change event.
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
      {body}
    </label>
  );
}

/** Numeric grid cell. */
function Num({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <td className="px-2 py-1.5">
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full rounded-md border border-gray-200 px-2 py-1 text-right text-sm outline-none focus:border-cyan-500"
      />
    </td>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium tracking-wide text-gray-400 uppercase">{label}</span>
      {children}
    </label>
  );
}

/** " @ 9%" when every line of that kind shares one rate; blank when rates are mixed. */
/** The GST every filled row shares, or null when they differ or carry none. */
function commonTaxCode(lines: LineDraft[]): string | null {
  const codes = new Set(lines.filter((l) => l.itemName.trim()).map((l) => l.taxCode));
  const [only] = codes;
  return codes.size === 1 && only !== "NONE" ? only : null;
}

function taxRateSuffix(lines: LineDraft[], kind: "GST" | "IGST", divisor: number): string {
  const rates = new Set(lines.filter((l) => gstRate(l.taxCode)?.kind === kind).map((l) => gstPercent(l.taxCode) / divisor));
  return rates.size === 1 ? ` @ ${[...rates][0]}%` : "";
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-gray-500">{label}</span>
      <span className="font-medium text-gray-800">{value}</span>
    </div>
  );
}
