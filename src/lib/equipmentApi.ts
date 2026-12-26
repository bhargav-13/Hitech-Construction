import { apiRequest } from "./api";

// Mirrors warehouse-service com.hitech.erp.equipment. The machines the sites run: where each is and
// on what rent, its readings and shifts, its tank, papers and services. Every figure worked out about
// a machine comes from the server (EquipmentMath), so no screen has its own formula.

const BASE = "/api/v1/equipment";
const post = <T>(path: string, body: unknown) => apiRequest<T>(`${BASE}${path}`, { method: "POST", body });
const put = <T>(path: string, body: unknown) => apiRequest<T>(`${BASE}${path}`, { method: "PUT", body });
const del = (path: string) => apiRequest<void>(`${BASE}${path}`, { method: "DELETE" });
const q = (params: Record<string, string | number | null | undefined>) => {
  const s = Object.entries(params).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&");
  return s ? `?${s}` : "";
};

export type Ownership = "RENTED" | "OWNED";
export type Measure = "CLOCK" | "METER" | "OUTPUT";
export type MileageBasis = "L_PER_UNIT" | "UNIT_PER_L";
export type RentType = "monthly" | "daily" | "hourly" | "trip" | "km";
export type FuelRecovery = "FREE" | "DEBIT";
export type ServiceStatus = "UNDER_SERVICE" | "OVERDUE" | "DUE_SOON" | "OK" | "NOT_SET";
export type PaperStatus = "EXPIRED" | "EXPIRING" | "OK";
export type PaperKind = "INSURANCE" | "ROAD_TAX" | "FITNESS" | "REGISTRATION" | "PERMIT" | "PUC" | "OTHER";
export type ServiceKind = "SCHEDULED" | "RUNNING" | "ACCIDENT" | "BREAKDOWN";
export type FuelKind = "ADD" | "UP" | "DOWN";
export type FuelSource = "SITE_STOCK" | "PUMP" | "VENDOR";

export interface EquipmentBody {
  name: string;
  code: string | null;
  make: string | null;
  model: string | null;
  category: string | null;
  ownership: Ownership;
  measure: Measure;
  /** What a reading counts: hours, km, trips, or an output unit such as Cum. */
  unit: string;
  fuel: string | null;
  /** The material its fuel is, so filling it comes out of site stock. */
  fuelItemId: number | null;
  expectedMileage: number;
  mileageBasis: MileageBasis;
  trackTrips: boolean;
  distanceUnit: string | null;
  loadUnit: string | null;
  openingFuel: number;
  openingFuelOn: string | null;
  serviceEveryUsage: number | null;
  serviceEveryDays: number | null;
  lastServiceOn: string | null;
  vendorPartyId: number | null;
  notes: string | null;
  active: boolean;
}

/** One machine on one site on one day. */
export interface DayState {
  deploymentId: number | null;
  rentType: RentType | null;
  rentAmount: number | null;
  shifts: number;
  shiftRemark: string | null;
  shiftBilled: boolean;
  used: number;
  readings: number;
  /** Started and not stopped yet, whatever day it began. */
  running: UsageEntry | null;
}

export interface Equipment extends EquipmentBody {
  id: number;
  vendorName: string | null;
  activeProjectIds: number[];
  usageEntries: number;
  usedQty: number;
  usedHours: number;
  distance: number;
  lastUsedOn: string | null;
  /** Null when it can't be known: no mileage set and nobody measured what it burnt. */
  remainingFuel: number | null;
  fuelAdded: number;
  actualMileage: number | null;
  overConsuming: boolean;
  service: { status: ServiceStatus; usedSince: number | null; lastOn: string | null; dueOn: string | null; openServiceId: number | null };
  paperStatus: PaperStatus | null;
  paperCount: number;
  idleDays: number | null;
  /** Null for a role that may not see costs — as every money figure here. */
  unbilledRent: number | null;
  day: DayState | null;
}

export interface Deployment {
  id: number;
  projectId: number | null;
  vendorPartyId: number | null;
  vendorName: string | null;
  rentAmount: number | null;
  rentType: RentType | null;
  fuelRecovery: FuelRecovery;
  startedOn: string | null;
  endedOn: string | null;
  active: boolean;
}
export interface DeploymentBody {
  projectId: number;
  vendorPartyId: number | null;
  rentAmount: number | null;
  rentType: RentType | null;
  fuelRecovery: FuelRecovery;
  startedOn: string | null;
  endedOn: string | null;
}

export interface UsageEntry {
  id: number;
  equipmentId: number;
  projectId: number | null;
  usedOn: string;
  startAt: string | null;
  stopAt: string | null;
  startReading: number | null;
  stopReading: number | null;
  usedQty: number;
  usedHours: number;
  distance: number;
  trips: number;
  loadQty: number;
  consumedQty: number | null;
  /** True when somebody typed what it burnt; false when worked out from the mileage. */
  consumedMeasured: boolean;
  targetId: number | null;
  targetName: string | null;
  note: string | null;
  enteredBy: string | null;
  createdBy: number | null;
  rentAmount: number | null;
  billInvoiceId: number | null;
  billNo: string | null;
  billedElsewhere: boolean;
}
export interface UsageBody {
  projectId: number;
  usedOn: string;
  startAt?: string | null;
  stopAt?: string | null;
  startReading?: number | null;
  stopReading?: number | null;
  usedQty?: number | null;
  usedHours?: number | null;
  distance?: number | null;
  trips?: number | null;
  loadQty?: number | null;
  consumedQty?: number | null;
  targetId?: number | null;
  note?: string | null;
  markShifts?: number | null;
}

export interface ShiftEntry {
  id: number;
  equipmentId: number;
  projectId: number | null;
  onDate: string;
  shifts: number;
  rentAmount: number | null;
  remark: string | null;
  billInvoiceId: number | null;
  billNo: string | null;
  enteredBy: string | null;
}

export interface FuelEntry {
  id: number;
  equipmentId: number;
  projectId: number | null;
  kind: FuelKind;
  source: FuelSource | null;
  onDate: string;
  qty: number;
  rate: number | null;
  amount: number | null;
  partyId: number | null;
  partyName: string | null;
  targetId: number | null;
  targetName: string | null;
  note: string | null;
  enteredBy: string | null;
  createdBy: number | null;
  billInvoiceId: number | null;
  billNo: string | null;
  recoveredInvoiceId: number | null;
  recoveredBillNo: string | null;
}
export interface FuelBody {
  projectId: number | null;
  kind: FuelKind;
  source?: FuelSource;
  onDate: string;
  qty: number;
  rate?: number | null;
  partyId?: number | null;
  targetId?: number | null;
  note?: string | null;
}
export interface FuelStock {
  itemId: number | null;
  itemName: string | null;
  unit: string | null;
  hasStore: boolean;
  inStock: number;
  rate: number | null;
}

export interface PaperBody {
  kind: PaperKind;
  provider: string | null;
  refNo: string | null;
  startOn: string | null;
  expiryOn: string | null;
  inspectionDueOn: string | null;
  note: string | null;
}
export interface Paper extends PaperBody {
  id: number;
  equipmentId: number;
  status: PaperStatus | null;
}

export interface ServicePart {
  itemId: number | null;
  name: string;
  unit: string | null;
  qty: number;
  unitCost: number | null;
}
export interface ServiceBody {
  projectId: number | null;
  kind: ServiceKind;
  sentOn: string;
  expectedOn: string | null;
  completedOn: string | null;
  vendorPartyId: number | null;
  invoiceNo: string | null;
  parts: ServicePart[];
  otherLabel: string | null;
  otherCost: number | null;
  remarks: string | null;
}
export interface ServiceEntry extends ServiceBody {
  id: number;
  equipmentId: number;
  equipmentName: string | null;
  equipmentCode: string | null;
  vendorName: string | null;
  total: number | null;
  billInvoiceId: number | null;
  billNo: string | null;
  enteredBy: string | null;
}

export interface EquipmentDetail {
  equipment: Equipment;
  deployments: Deployment[];
  usage: UsageEntry[];
  shifts: ShiftEntry[];
  fuel: FuelEntry[];
  papers: Paper[];
  services: ServiceEntry[];
}

export interface UnbilledLine {
  kind: "RENT" | "FUEL" | "SERVICE";
  equipmentId: number;
  equipmentName: string;
  equipmentCode: string | null;
  projectId: number | null;
  partyId: number | null;
  partyName: string | null;
  from: string;
  to: string;
  qty: number;
  unit: string;
  amount: number;
  fuelToRecover: number;
  shiftIds: number[];
  usageIds: number[];
  fuelIds: number[];
  recoverFuelIds: number[];
  serviceIds: number[];
}
export interface BillBody {
  partyId: number;
  projectId: number;
  invoiceNo: string | null;
  invoiceDate: string;
  taxPercent: number;
  notes: string | null;
  shiftIds: number[];
  usageIds: number[];
  fuelIds: number[];
  recoverFuelIds: number[];
  serviceIds: number[];
}

/** A bill against a machine that exists only in the private books. */
export type SideBillKind = "RENT" | "FUEL" | "SERVICE" | "OTHER";
export interface SideBillBody {
  equipmentId: number;
  projectId: number | null;
  partyId: number;
  kind: SideBillKind;
  billNo: string | null;
  billDate: string;
  from: string | null;
  to: string | null;
  qty: number;
  unit: string;
  rate: number;
  discount: number;
  taxPercent: number;
  /** Off what is paid, after GST. */
  deduction: number;
  note: string | null;
}
export interface SideBill extends SideBillBody {
  id: number;
  equipmentName: string | null;
  partyName: string | null;
  amount: number;
  invoiceId: number | null;
  invoiceNo: string | null;
  paid: number;
}

export interface ReportRow {
  equipmentId: number;
  name: string;
  code: string | null;
  ownership: Ownership;
  unit: string;
  mileageBasis: MileageBasis;
  vendorName: string | null;
  projectId: number | null;
  used: number;
  hours: number;
  trips: number;
  distance: number;
  readings: number;
  shifts: number;
  fuelQty: number;
  expectedMileage: number;
  actualMileage: number | null;
  overConsuming: boolean;
  fuelCost: number | null;
  rent: number | null;
  unbilledRent: number | null;
  serviceCost: number | null;
  totalCost: number | null;
  costPerUnit: number | null;
}
export interface DayRow {
  onDate: string;
  equipmentId: number;
  name: string;
  code: string | null;
  unit: string;
  projectId: number | null;
  vendorName: string | null;
  shifts: number;
  used: number;
  trips: number;
  loadQty: number;
  fuelQty: number;
  rent: number | null;
  notes: string;
}
export interface MonthRow {
  month: string;
  used: number;
  fuelQty: number;
  shifts: number;
  cost: number | null;
}
export interface EquipmentReport {
  rows: ReportRow[];
  days: DayRow[];
  months: MonthRow[];
}

export const listEquipment = (projectId?: number | null, date?: string) => apiRequest<Equipment[]>(`${BASE}${q({ projectId, date })}`);
export const getEquipment = (id: number, projectId?: number | null) => apiRequest<EquipmentDetail>(`${BASE}/${id}${q({ projectId })}`);
export const createEquipment = (body: EquipmentBody) => post<Equipment>("", body);
export const updateEquipment = (id: number, body: EquipmentBody) => put<Equipment>(`/${id}`, body);
export const deleteEquipment = (id: number) => del(`/${id}`);

export const deployEquipment = (id: number, body: DeploymentBody) => post<Deployment>(`/${id}/deployments`, body);
export const updateDeployment = (id: number, body: DeploymentBody) => put<Deployment>(`/deployments/${id}`, body);
export const deleteDeployment = (id: number) => del(`/deployments/${id}`);

export const logUsage = (id: number, body: UsageBody) => post<UsageEntry>(`/${id}/usage`, body);
export const updateUsage = (id: number, body: UsageBody) => put<UsageEntry>(`/usage/${id}`, body);
export const deleteUsage = (id: number) => del(`/usage/${id}`);
export const setShift = (id: number, body: { projectId: number; onDate: string; shifts: number; remark?: string | null }) =>
  put<ShiftEntry | null>(`/${id}/shift`, body);

export const getFuelStock = (id: number, projectId: number) => apiRequest<FuelStock>(`${BASE}/${id}/fuel-stock${q({ projectId })}`);
export const addFuel = (id: number, body: FuelBody) => post<FuelEntry>(`/${id}/fuel`, body);
export const deleteFuel = (id: number) => del(`/fuel/${id}`);

export const savePaper = (equipmentId: number, paperId: number | null, body: PaperBody) =>
  paperId == null ? post<Paper>(`/${equipmentId}/papers`, body) : put<Paper>(`/papers/${paperId}`, body);
export const deletePaper = (id: number) => del(`/papers/${id}`);

export const listServices = (projectId?: number | null) => apiRequest<ServiceEntry[]>(`${BASE}/services${q({ projectId })}`);
export const saveService = (equipmentId: number, serviceId: number | null, body: ServiceBody) =>
  serviceId == null ? post<ServiceEntry>(`/${equipmentId}/services`, body) : put<ServiceEntry>(`/services/${serviceId}`, body);
export const deleteService = (id: number) => del(`/services/${id}`);

export const listUnbilled = (projectId?: number | null) => apiRequest<UnbilledLine[]>(`${BASE}/unbilled${q({ projectId })}`);
export const makeBill = (body: BillBody) => post<{ invoiceId: number; invoiceNo: string | null; total: number }>("/bill", body);
export const listSideBills = (equipmentId?: number | null, projectId?: number | null) => apiRequest<SideBill[]>(`${BASE}/side-bills${q({ equipmentId, projectId })}`);
export const saveSideBill = (id: number | null, body: SideBillBody) => (id == null ? post<SideBill>("/side-bills", body) : put<SideBill>(`/side-bills/${id}`, body));
export const deleteSideBill = (id: number) => del(`/side-bills/${id}`);
export const getReport = (from: string, to: string, projectId?: number | null) =>
  apiRequest<EquipmentReport>(`${BASE}/report${q({ from, to, projectId })}`);

// ---------------------------------------------------------------- words

export const MEASURES: { value: Measure; label: string; hint: string }[] = [
  { value: "CLOCK", label: "Clock", hint: "Start and stop time" },
  { value: "METER", label: "Meter", hint: "Start and stop number on its hour meter or odometer" },
  { value: "OUTPUT", label: "Output", hint: "The work it did: trips, Cum, days" },
];
export const RENT_TYPES: { value: RentType; label: string; per: string }[] = [
  { value: "monthly", label: "Monthly", per: "/ month" },
  { value: "daily", label: "Daily", per: "/ day" },
  { value: "hourly", label: "Hourly", per: "/ hour" },
  { value: "trip", label: "Per trip", per: "/ trip" },
  { value: "km", label: "Per km", per: "/ km" },
];
export const rentPer = (t: string | null | undefined) => RENT_TYPES.find((r) => r.value === t)?.per ?? "";
export const rentByShift = (t: string | null | undefined) => t === "monthly" || t === "daily";
export const PAPER_LABEL: Record<PaperKind, string> = {
  INSURANCE: "Insurance", ROAD_TAX: "Motor vehicle tax", FITNESS: "Fitness", REGISTRATION: "Registration (RC)", PERMIT: "Permit", PUC: "PUC", OTHER: "Other",
};
export const SERVICE_LABEL: Record<ServiceKind, string> = {
  SCHEDULED: "Scheduled service", RUNNING: "Running repair", ACCIDENT: "Accidental repair", BREAKDOWN: "Breakdown",
};
export const SOURCE_LABEL: Record<FuelSource, string> = { SITE_STOCK: "Site stock", PUMP: "Petrol pump", VENDOR: "Filled by vendor" };

export const SIDE_BILL_LABEL: Record<SideBillKind, string> = { RENT: "Rent", FUEL: "Fuel", SERVICE: "Service", OTHER: "Other" };

const UNIT_SHORT: Record<string, string> = { hours: "h", km: "km", trips: "trips", days: "days" };
export const unitShort = (u: string) => UNIT_SHORT[u] ?? u;
const UNIT_ONE: Record<string, string> = { hours: "hour", trips: "trip", days: "day" };
export const unitOne = (u: string) => UNIT_ONE[u] ?? u;
/** "4.5 L/hour" or "12 km/L". */
export const mileageText = (v: number | null, unit: string, basis: MileageBasis) =>
  v == null || Number(v) === 0 ? "—" : `${num2(v)} ${basis === "UNIT_PER_L" ? `${unitShort(unit)}/L` : `L/${unitOne(unit)}`}`;
/** As people read them: up to two decimals, no trailing zeros (560, 7.5). */
export const num2 = (v: number | null | undefined) => Number(v ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
export const machineName = (e: { name: string; code: string | null }) => (e.code ? `${e.name} (${e.code})` : e.name);
