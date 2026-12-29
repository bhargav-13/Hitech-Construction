import { apiRequest } from "./api";

/**
 * Mirrors warehouse-service (com.hitech.erp.warehouse). Stores, the movement ledger behind them,
 * material requests, and who may do what where.
 *
 * Two shapes carry the design, and both are deliberate absences:
 *
 *  - **There is no quantity field.** Nothing in this file writes a balance, because the server does
 *    not store one — `StockRow.onHand` is the sum of the movement rows, computed per request. A
 *    `setStock` would be the one call that could put the ledger and the balance out of step, so it
 *    does not exist on either side.
 *  - **A store's movements are not deleted.** A correction is an `ADJUSTMENT` carrying a reason, which
 *    leaves both facts in the book. The exception is a project site's own entries, which the
 *    person who made one may delete (`deleteSiteEntry`); the Recycle Bin keeps it, so nothing goes quietly.
 *
 * Every id here is a number, as the server sends it. The store maps them to strings at its own edge
 * so the screens keep the ids they were written against.
 */

const BASE = "/api/v1/warehouse";

// ---------------------------------------------------------------- stores

export type ApiWarehouseKind = "CENTRAL" | "SITE" | "TRANSIT";
export type ApiWarehouseRole = "VIEWER" | "KEEPER" | "SUPERVISOR";

export interface ApiWarehouse {
  id: number;
  code: string;
  name: string;
  kind: ApiWarehouseKind;
  projectId: number | null;
  address: string | null;
  inChargeUserId: number | null;
  inChargeName: string | null;
  isActive: boolean;
  /** The caller's own standing here. The server sends it so a screen never has to work it out. */
  myRole: ApiWarehouseRole | null;
  teamSize: number;
  itemsHeld: number;
}

export interface ApiWarehouseInput {
  code: string;
  name: string;
  kind: ApiWarehouseKind;
  projectId: number | null;
  address: string | null;
  inChargeUserId: number | null;
  isActive: boolean;
}

export const getWarehouses = () => apiRequest<ApiWarehouse[]>(`${BASE}/warehouses`);

export const createWarehouse = (body: ApiWarehouseInput) =>
  apiRequest<ApiWarehouse>(`${BASE}/warehouses`, { method: "POST", body });

export const updateWarehouse = (id: number, body: ApiWarehouseInput) =>
  apiRequest<ApiWarehouse>(`${BASE}/warehouses/${id}`, { method: "PUT", body });

/** Closes a store that has history rather than removing it; deletes an unused one outright. */
export const deleteWarehouse = (id: number) =>
  apiRequest<void>(`${BASE}/warehouses/${id}`, { method: "DELETE" });

// ---------------------------------------------------------------- access

export interface ApiMember {
  id: number;
  warehouseId: number;
  userId: number;
  userName: string | null;
  role: ApiWarehouseRole;
}

export const getMembers = (warehouseId: number) =>
  apiRequest<ApiMember[]>(`${BASE}/warehouses/${warehouseId}/members`);

/** A null role removes the grant. */
export const setMember = (warehouseId: number, userId: number, role: ApiWarehouseRole | null) =>
  apiRequest<void>(`${BASE}/warehouses/${warehouseId}/members`, {
    method: "PUT",
    body: { userId, role: role ?? "" },
  });

/**
 * The caller's standing in every store they can reach, keyed by warehouse id.
 *
 * Worth fetching even though `ApiWarehouse.myRole` carries the same answer: this includes the
 * read-only standing someone inherits from running a site's project, which no membership row shows.
 */
export const getMyAccess = () => apiRequest<Record<string, ApiWarehouseRole>>(`${BASE}/access`);

// ---------------------------------------------------------------- stock

export interface ApiStockRow {
  itemId: number;
  itemName: string | null;
  unit: string | null;
  itemCode: string | null;
  warehouseId: number;
  onHand: number;
  /** Claimed by an approved request that has not been issued yet. */
  reserved: number;
  /** onHand − reserved: the only figure safe to promise to the next person who asks. */
  available: number;
  reorderLevel: number;
  binLocation: string | null;
  rate: number;
  value: number;
  /** The site's budgeted quantity of the item (Onsite's "Estimated"). */
  estimatedQuantity: number;
  budgetRate: number;
}

export const getStock = (warehouseId?: number) =>
  apiRequest<ApiStockRow[]>(`${BASE}/stock${warehouseId ? `?warehouseId=${warehouseId}` : ""}`);

/**
 * The saved reorder levels and bin locations.
 *
 * Read separately from `getStock` because that one is built from the movement ledger and so only
 * mentions items that have moved. A reorder level set on something the store has not received yet —
 * which is exactly when you would set one — appears nowhere in it.
 */
export interface ApiStockSetting {
  id: number;
  warehouseId: number;
  itemId: number;
  reorderLevel: number | null;
  binLocation: string | null;
  estimatedQuantity: number | null;
  budgetRate: number | null;
}

export const getStockSettings = (warehouseId?: number) =>
  apiRequest<ApiStockSetting[]>(
    `${BASE}/stock/settings${warehouseId ? `?warehouseId=${warehouseId}` : ""}`,
  );

export const saveStockSetting = (body: {
  warehouseId: number;
  itemId: number;
  reorderLevel: number;
  binLocation: string | null;
  estimatedQuantity?: number | null;
  budgetRate?: number | null;
}) => apiRequest<void>(`${BASE}/stock/settings`, { method: "PUT", body });

// ---------------------------------------------------------------- movements

export type ApiMovementKind =
  | "RECEIPT"
  | "ISSUE"
  | "TRANSFER_OUT"
  | "TRANSFER_IN"
  | "RETURN"
  | "ADJUSTMENT";

export interface ApiMovement {
  id: number;
  number: string;
  warehouseId: number;
  warehouseCode: string | null;
  itemId: number;
  itemName: string | null;
  kind: ApiMovementKind;
  /** Always positive — the direction is in `kind`. */
  quantity: number;
  rate: number;
  movedOn: string;
  byUserId: number | null;
  byUserName: string | null;
  target: string | null;
  projectId: number | null;
  partyId: number | null;
  partyName: string | null;
  issuedToUserId: number | null;
  issuedToName: string | null;
  counterWarehouseId: number | null;
  counterWarehouseCode: string | null;
  sourceDocNo: string | null;
  requestId: number | null;
  note: string | null;
  /** Receipts brought over from Onsite that were billed there. */
  billedElsewhere: boolean;
  /** Written by this purchase bill, so it is changed on the bill, not here. */
  fromBillId?: number | null;
}

export interface ApiMovementInput {
  warehouseId: number;
  itemId: number;
  kind: Exclude<ApiMovementKind, "TRANSFER_IN" | "TRANSFER_OUT">;
  quantity: number;
  rate: number;
  movedOn: string;
  target: string | null;
  projectId: number | null;
  partyId: number | null;
  issuedToUserId: number | null;
  sourceDocNo: string | null;
  /** Set when this issue fills a request — the line's issued quantity moves with it. */
  requestId: number | null;
  note: string | null;
  /** KAN-81: a receipt against this purchase order — it then counts as received on the PO. */
  poId?: number | null;
}

export const getMovements = (warehouseId?: number) =>
  apiRequest<ApiMovement[]>(`${BASE}/movements${warehouseId ? `?warehouseId=${warehouseId}` : ""}`);

export const recordMovement = (body: ApiMovementInput) =>
  apiRequest<ApiMovement>(`${BASE}/movements`, { method: "POST", body });

/** Correct a stock adjustment (adjustments only — the server refuses any other kind). */
export const updateAdjustment = (
  id: number,
  body: { quantity?: number; rate?: number; movedOn?: string; note?: string },
) => apiRequest<ApiMovement>(`${BASE}/movements/${id}`, { method: "PUT", body });

/** Remove a stock adjustment posted by mistake. It goes to the Recycle Bin. */
export const deleteAdjustment = (id: number) => apiRequest<void>(`${BASE}/movements/${id}`, { method: "DELETE" });

/** Two rows, one number, one transaction — the two stores can never disagree about what moved. */
export const transferStock = (body: {
  fromWarehouseId: number;
  toWarehouseId: number;
  itemId: number;
  quantity: number;
  rate: number;
  movedOn: string;
  note: string | null;
}) => apiRequest<void>(`${BASE}/movements/transfer`, { method: "POST", body });

// ---------------------------------------------------------------- requests

export type ApiRequestStatus =
  | "DRAFT"
  | "PENDING"
  | "APPROVED"
  | "PARTIAL"
  | "ISSUED"
  | "REJECTED"
  // purchase requests: fulfilled by purchase orders rather than by issuing from the store
  | "PART_ORDERED"
  | "ORDERED"
  | "CLOSED";

/** ISSUE asks the store for what it holds (and reserves it once approved); PURCHASE asks for it to be bought. */
export type ApiRequestType = "ISSUE" | "PURCHASE";

export interface ApiRequestLine {
  id: number;
  itemId: number;
  itemName: string | null;
  unit: string | null;
  quantity: number;
  issuedQuantity: number;
  /** What the store holds right now, so a decision can be made without leaving the screen. */
  onHand: number;
  /** The line's own state on a purchase request: APPROVED / ORDERED / REJECTED. */
  lineStatus: string | null;
  /** How much has been put on purchase orders (purchase requests). */
  orderedQuantity: number;
  /** The purchase orders it went on, e.g. "PO/JKC/-4 (980)". */
  poRefs: string | null;
  remark: string | null;
  statusNote: string | null;
  statusChangedOn: string | null;
  /** KAN-81: what has arrived for this line — receipts against the request or the POs it is on. */
  receivedQuantity?: number;
  /** What the Central store holds of it (null when the request was made to Central itself). */
  centralOnHand?: number | null;
}

export interface ApiMaterialRequest {
  id: number;
  number: string;
  warehouseId: number;
  warehouseCode: string | null;
  projectId: number | null;
  requestedByUserId: number | null;
  requestedByName: string | null;
  raisedOn: string;
  neededBy: string | null;
  status: ApiRequestStatus;
  decidedByUserId: number | null;
  decidedByName: string | null;
  decisionNote: string | null;
  note: string | null;
  lines: ApiRequestLine[];
  requestType: ApiRequestType;
}

export interface ApiMaterialRequestInput {
  warehouseId: number;
  projectId: number | null;
  neededBy: string | null;
  note: string | null;
  lines: { itemId: number; quantity: number }[];
  requestType?: ApiRequestType;
}

export const getRequests = (warehouseId?: number) =>
  apiRequest<ApiMaterialRequest[]>(`${BASE}/requests${warehouseId ? `?warehouseId=${warehouseId}` : ""}`);

export const createRequest = (body: ApiMaterialRequestInput) =>
  apiRequest<ApiMaterialRequest>(`${BASE}/requests`, { method: "POST", body });

export const updateRequest = (id: number, body: ApiMaterialRequestInput) =>
  apiRequest<ApiMaterialRequest>(`${BASE}/requests/${id}`, { method: "PUT", body });

export const decideRequest = (id: number, action: "APPROVE" | "REJECT", note?: string) =>
  apiRequest<ApiMaterialRequest>(`${BASE}/requests/${id}/decide`, {
    method: "POST",
    body: { action, note: note ?? null },
  });

export const deleteRequest = (id: number) =>
  apiRequest<void>(`${BASE}/requests/${id}`, { method: "DELETE" });

// ---- KAN-80 / KAN-81: PO receipts and request ordering ----

/** One PO line, with how much of it has reached a store. */
export interface ApiPendingPoItem {
  poId: number;
  poNo: string | null;
  poDate: string | null;
  vendorId: number | null;
  vendorName: string | null;
  projectId: number | null;
  projectName: string | null;
  itemId: number | null;
  itemName: string | null;
  unit: string | null;
  rate: number | null;
  ordered: number;
  received: number;
  pending: number;
}

export const getPendingPoItems = (projectId?: number | null, all = false) => {
  const q = new URLSearchParams();
  if (projectId) q.set("projectId", String(projectId));
  if (all) q.set("all", "true");
  const qs = q.toString();
  return apiRequest<ApiPendingPoItem[]>(`${BASE}/pending-po-items${qs ? `?${qs}` : ""}`);
};

/**
 * A PO line typed as free text has no item, so it can't be stocked. Links it to the catalogue (the
 * item of that name, or a new one made from the line) and returns the item id.
 */
export const linkPoLine = (poId: number, itemName: string) =>
  apiRequest<{ itemId: number }>(`${BASE}/po-items/link`, { method: "POST", body: { poId, itemName } });

export const receiveAgainstPo = (body: { poId: number; itemId: number; warehouseId: number; quantity: number; movedOn?: string | null; note?: string | null }) =>
  apiRequest<ApiMovement>(`${BASE}/po-receipts`, { method: "POST", body });

export interface ApiPoOption {
  poId: number;
  poNo: string | null;
  poDate: string | null;
  vendorName: string | null;
  /** How much of this request line's item the PO carries (0 = not on it). */
  orderedOfItem: number;
}

export const getPoOptions = (requestId: number, lineId: number) =>
  apiRequest<ApiPoOption[]>(`${BASE}/requests/${requestId}/lines/${lineId}/po-options`);

export const orderRequestLine = (requestId: number, lineId: number, body: { poId: number; quantity: number }) =>
  apiRequest<void>(`${BASE}/requests/${requestId}/lines/${lineId}/order`, { method: "POST", body });

// ---- Project → Material (Onsite parity) ----

/** The project's site store; `create` makes it the first time the project needs one. */
export const getSiteStore = (projectId: number, create = false) =>
  apiRequest<ApiWarehouse | null>(`${BASE}/projects/${projectId}/site-store${create ? "?create=true" : ""}`);

export const getProjectRequests = (projectId: number) =>
  apiRequest<ApiMaterialRequest[]>(`${BASE}/projects/${projectId}/requests`);

export type SiteEntryType = "RECEIVED" | "USED" | "WASTAGE" | "SUBCON_ISSUE";

export interface SiteEntryLine {
  itemId: number;
  quantity: number;
  rate?: number | null;
  /** A receipt against this purchase order. */
  poId?: number | null;
  requestId?: number | null;
  note?: string | null;
}

/** One entry, several materials, one number (GRN-…, ISS-…). */
export const recordSiteEntry = (body: {
  warehouseId: number;
  type: SiteEntryType;
  movedOn?: string | null;
  partyId?: number | null;
  sourceDocNo?: string | null;
  vehicleNo?: string | null;
  note?: string | null;
  wastageType?: string | null;
  lines: SiteEntryLine[];
}) => apiRequest<ApiMovement[]>(`${BASE}/entries`, { method: "POST", body });

/** Delete one site entry made by mistake: its creator or Super Admin. It goes to the Recycle Bin. */
export const deleteSiteEntry = (id: number) => apiRequest<void>(`${BASE}/entries/${id}`, { method: "DELETE" });

/** Send material on; it lands when the receiving store / site accepts it. */
export const dispatchTransfer = (body: {
  fromWarehouseId: number;
  /** One of: a store, a project (its site store), or the Central store. */
  toWarehouseId?: number | null;
  toProjectId?: number | null;
  toCentral?: boolean;
  movedOn?: string | null;
  vehicleNo?: string | null;
  note?: string | null;
  requestId?: number | null;
  lines: SiteEntryLine[];
}) => apiRequest<ApiMovement[]>(`${BASE}/transfers/dispatch`, { method: "POST", body });

export interface ApiPendingTransfer {
  number: string;
  fromWarehouseId: number;
  fromWarehouseName: string;
  toWarehouseId: number;
  toWarehouseName: string;
  toProjectId: number | null;
  movedOn: string;
  byUserName: string | null;
  note: string | null;
  requestId: number | null;
  lines: { itemId: number; itemName: string; unit: string | null; quantity: number }[];
}

export const getPendingTransfers = (opts: { projectId?: number | null; warehouseId?: number | null } = {}) => {
  const q = new URLSearchParams();
  if (opts.projectId) q.set("projectId", String(opts.projectId));
  if (opts.warehouseId) q.set("warehouseId", String(opts.warehouseId));
  const qs = q.toString();
  return apiRequest<ApiPendingTransfer[]>(`${BASE}/transfers/pending${qs ? `?${qs}` : ""}`);
};

export const receiveTransfer = (number: string, body: { movedOn?: string | null; note?: string | null } = {}) =>
  apiRequest<ApiMovement[]>(`${BASE}/transfers/${encodeURIComponent(number)}/receive`, { method: "POST", body });

/** Raised from a project: what Central can spare becomes a store request, the rest a purchase request. */
export const raiseMaterialRequest = (body: {
  projectId: number;
  neededBy?: string | null;
  note?: string | null;
  lines: { itemId: number; quantity: number }[];
}) => apiRequest<ApiMaterialRequest[]>(`${BASE}/requests/raise`, { method: "POST", body });

/** Every purchase request, for procurement. */
export const getPurchaseRequests = () => apiRequest<ApiMaterialRequest[]>(`${BASE}/requests/purchase`);

export const setRequestLineStatus = (
  requestId: number,
  lineId: number,
  status: "APPROVED" | "REJECTED" | "CLOSED" | "PENDING",
  note?: string | null,
) =>
  apiRequest<ApiMaterialRequest>(`${BASE}/requests/${requestId}/lines/${lineId}/status`, {
    method: "POST",
    body: { status, note: note ?? null },
  });

// ---------------------------------------------------------------- checkouts

export interface ApiCheckout {
  itemId: number;
  itemName: string | null;
  warehouseId: number;
  warehouseCode: string | null;
  issuedToUserId: number | null;
  issuedToName: string | null;
  projectId: number | null;
  issuedQuantity: number;
  returnedQuantity: number;
  outstanding: number;
  issuedOn: string;
  daysOut: number;
}

export const getCheckouts = (warehouseId?: number) =>
  apiRequest<ApiCheckout[]>(`${BASE}/checkouts${warehouseId ? `?warehouseId=${warehouseId}` : ""}`);


// ---- Unbilled material (Onsite: Project → Transaction → Unbilled Materials) ----

/** A vendor delivery on a site that no purchase bill has been made for yet. */
export interface ApiUnbilledReceipt {
  id: number;
  number: string;
  movedOn: string;
  projectId: number;
  projectName: string | null;
  partyId: number;
  partyName: string | null;
  itemId: number;
  itemName: string | null;
  unit: string | null;
  quantity: number;
  rate: number;
  taxPercent: number;
  poId: number | null;
  poNo: string | null;
  sourceDocNo: string | null;
  note?: string | null;
  /** Who recorded it: they or Super Admin may delete it. */
  byUserId: number | null;
}

/** Correct an unbilled delivery; fields left out stay as they are. */
export const updateUnbilled = (
  id: number,
  body: {
    movedOn?: string;
    partyId?: number;
    itemId?: number;
    quantity?: number;
    rate?: number;
    sourceDocNo?: string;
    note?: string;
  },
) => apiRequest<ApiUnbilledReceipt>(`${BASE}/unbilled/${id}`, { method: "PUT", body });

/** Delete an unbilled delivery entered by mistake (Recycle Bin keeps it). */
export const deleteUnbilled = (id: number) => apiRequest<void>(`${BASE}/unbilled/${id}`, { method: "DELETE" });

export const getUnbilled = (projectId: number) =>
  apiRequest<ApiUnbilledReceipt[]>(`${BASE}/projects/${projectId}/unbilled`);

/** Every site's unbilled deliveries (Procurement → Purchase Bills). */
export const getUnbilledAll = () => apiRequest<ApiUnbilledReceipt[]>(`${BASE}/unbilled`);

/** Create the purchase bill for ticked deliveries; they are marked billed by it. */
export const billUnbilled = (invoice: import("./vyaparApi").InvoiceInput, receiptIds: number[]) =>
  apiRequest<import("./vyaparApi").Invoice>(`${BASE}/unbilled/bill`, { method: "POST", body: { invoice, receiptIds } });
