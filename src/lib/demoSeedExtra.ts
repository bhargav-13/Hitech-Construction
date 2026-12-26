/**
 * The deep half of the demo sample data: everything that makes a project page look lived-in —
 * address and geofence, tower/floor structure, a priced BOQ with targets and daily progress,
 * RA bills, purchase bills, estimates, purchase orders, payments, site material, files — plus the
 * company-wide screens (stores, work orders, expenses, cash & bank).
 *
 * Called by loadSampleData after the basics exist. Every step is best-effort: one rejected call is
 * recorded in `window.__demoSeedErrors` and the rest carries on, so a presenter never ends up with
 * half a company because one endpoint said no.
 */

import {
  createLocation,
  createProject,
  createProjectLocation,
  updateProject,
  type ProjectResponse,
} from "./api";
import { setProjectMembers } from "./tasksApi";
import { getTargets, logProgress, saveBoq, updateTarget, addResource, addDelay, type ApiTarget } from "./projectTargetApi";
import {
  addPartyToProject,
  createBankAccount,
  createInvoice,
  createItem,
  createLoanAccount,
  createParty,
  createPayment,
  postCashBankEntry,
  updateFirmProfile,
  type InvoiceInput,
  type Item,
  type Party,
} from "./vyaparApi";
import {
  createWarehouse,
  getSiteStore,
  getWarehouses,
  raiseMaterialRequest,
  recordMovement,
  recordSiteEntry,
  saveStockSetting,
} from "./warehouseApi";
import { createWorkOrder, saveSubconBill, setItemProgress } from "./workOrderApi";
import { createFolder, uploadFile } from "./filesApi";
import { createTenderApi } from "./tenderApi";
import { createTask, type TaskPriorityApi, type TaskStatusApi } from "./tasksApi";
import { BRAND_NAME } from "./brand";
import { assignAsset, createAsset, createAssetType } from "./assetApi";
import { createEquipment, deployEquipment, logUsage } from "./equipmentApi";
import { createLoanApi, createReimbursementApi, decideReimbursementApi, sendBroadcast } from "./api";
import { createRoutine, toggleRoutineTick } from "./checklistApi";
import { createLetter } from "./tenderLettersApi";
import { createTodo } from "./todoApi";
import { createRequest, decideRequest } from "./warehouseApi";

// ---- Shared with demoSeed ----

export interface ExtraContext {
  /** Browser-local rows by localStorage key — see DemoManifest.local. */
  local: Record<string, unknown[]>;
  /** Arrays on the manifest that "Clear sample data" walks; we add to them as we create. */
  track: {
    projects: number[];
    parties: number[];
    items: number[];
    bankAccounts: number[];
    invoices: number[];
    payments: number[];
    tenders: string[];
    tasks: number[];
  };
  projects: ProjectResponse[];
  parties: Party[];
  items: Item[];
  bankId: number | null;
  pm?: number;
  site?: number;
  acc?: number;
  crewIds: number[];
  onStep: (s: string) => void;
  checkpoint: () => Promise<void>;
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const day = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return iso(d);
};

const errors: string[] = [];
/** Run one call; on failure remember why and hand back null so the caller can skip what depended on it. */
async function attempt<T>(label: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (e) {
    const msg = `${label}: ${e instanceof Error ? e.message : String(e)}`;
    errors.push(msg);
    if (typeof window !== "undefined") (window as unknown as { __demoSeedErrors?: string[] }).__demoSeedErrors = errors;
    console.warn("[demo seed]", msg);
    return null;
  }
}

// ---- Project profiles ----

type BoqLine = [group: string, description: string, unit: string, qty: number, rate: number];

interface Profile {
  /** Matches the project by name prefix. */
  match: string;
  lat: number;
  lng: number;
  state: string;
  details: Partial<ProjectResponse>;
  structure: [string, string[]][];
  boqTitle: string;
  boq: BoqLine[];
  /** Fraction of the BOQ already executed — drives target progress and RA billing. */
  done: number;
  chainage?: boolean;
}

const BUILDING_BOQ: BoqLine[] = [
  ["Earthwork", "Excavation in all types of soil for foundation incl. disposal up to 1 km", "Cum", 4200, 310],
  ["Earthwork", "Backfilling with approved excavated earth in layers incl. compaction", "Cum", 2600, 185],
  ["Earthwork", "Anti-termite treatment to foundation and plinth", "Sqm", 1850, 68],
  ["Concrete", "PCC 1:4:8 below footings and plinth beams", "Cum", 320, 5450],
  ["Concrete", "RCC M25 in footings, columns and plinth beams incl. shuttering", "Cum", 1480, 8900],
  ["Concrete", "RCC M25 in slabs and beams incl. shuttering and curing", "Cum", 2350, 9450],
  ["Concrete", "TMT reinforcement Fe 500D cut, bent and placed in position", "MT", 412, 78500],
  ["Masonry & Plaster", "230 mm fly-ash brick masonry in CM 1:6", "Cum", 1650, 6850],
  ["Masonry & Plaster", "115 mm fly-ash brick partition in CM 1:4", "Sqm", 9200, 890],
  ["Masonry & Plaster", "12 mm internal cement plaster 1:4 with neeru finish", "Sqm", 32500, 345],
  ["Masonry & Plaster", "20 mm external sand-faced plaster in two coats", "Sqm", 11800, 520],
  ["Finishing", "Vitrified tile flooring 600×600 with skirting", "Sqm", 12400, 1380],
  ["Finishing", "Acrylic emulsion paint on internal walls, two coats over putty", "Sqm", 32500, 165],
  ["Finishing", "Weather-shield exterior paint, two coats over primer", "Sqm", 11800, 210],
  ["Services", "Internal plumbing and sanitary fittings per flat", "Nos", 56, 86000],
  ["Services", "Concealed electrical wiring with modular switches per flat", "Nos", 56, 112000],
  ["Services", "Waterproofing to terrace and toilets with APP membrane", "Sqm", 3900, 640],
];

const PIPELINE_BOQ: BoqLine[] = [
  ["Earthwork", "Trench excavation in all strata for pipeline, depth up to 3 m", "Cum", 18500, 290],
  ["Earthwork", "Sand bedding 150 mm thick below pipe", "Cum", 1450, 1650],
  ["Earthwork", "Refilling trench with selected earth incl. watering and ramming", "Cum", 15200, 160],
  ["Pipe Laying", "Supply and lay 400 mm dia DI K7 pipe with rubber gasket joints", "Rmt", 3200, 5850],
  ["Pipe Laying", "Supply and lay 300 mm dia DI K7 pipe with rubber gasket joints", "Rmt", 1800, 4100],
  ["Pipe Laying", "DI specials — bends, tees and reducers", "MT", 14, 142000],
  ["Pipe Laying", "Sluice valves 400 mm dia with chamber", "Nos", 12, 96500],
  ["Structures", "RCC manhole chamber 1.2 m dia up to 3 m depth with CI cover", "Nos", 86, 38500],
  ["Structures", "Thrust blocks in M20 at bends and tees", "Cum", 95, 7200],
  ["Structures", "House service connection chamber", "Nos", 240, 6400],
  ["Road Restoration", "WBM 150 mm over trench", "Sqm", 6400, 420],
  ["Road Restoration", "Bituminous macadam 50 mm and seal coat over trench", "Sqm", 6400, 760],
  ["Testing", "Hydraulic testing of laid pipeline section-wise", "Rmt", 5000, 85],
];

const COMMERCIAL_BOQ: BoqLine[] = [
  ["Earthwork", "Basement excavation with shoring up to 6 m depth", "Cum", 14500, 365],
  ["Earthwork", "Dewatering during excavation and raft casting", "LS", 1, 850000],
  ["Concrete", "PCC 1:4:8 below raft", "Cum", 480, 5450],
  ["Concrete", "RCC M30 raft foundation incl. shuttering", "Cum", 2100, 9800],
  ["Concrete", "RCC M30 retaining walls and columns", "Cum", 1650, 10400],
  ["Concrete", "RCC M30 slabs and beams with post-tensioning", "Cum", 3200, 11200],
  ["Concrete", "TMT reinforcement Fe 550D cut, bent and placed", "MT", 690, 79500],
  ["Masonry & Plaster", "AAC block masonry 200 mm with jointing mortar", "Cum", 1900, 6200],
  ["Masonry & Plaster", "Gypsum plaster 12 mm on internal walls", "Sqm", 28000, 310],
  ["Facade", "Structural glazing with DGU glass", "Sqm", 4200, 6800],
  ["Facade", "ACP cladding on MS framework", "Sqm", 2600, 2950],
  ["Finishing", "Granite flooring in lobbies and staircases", "Sqm", 3800, 2450],
  ["Finishing", "Vitrified tile flooring 800×800 in shops and offices", "Sqm", 14500, 1520],
  ["Services", "Fire-fighting system — hydrant and sprinkler network", "LS", 1, 4200000],
  ["Services", "Passenger lifts 13-person, 8 stops", "Nos", 4, 1850000],
  ["Services", "HT/LT electrical panel, bus duct and DG set", "LS", 1, 5600000],
];

const SHED_BOQ: BoqLine[] = [
  ["Earthwork", "Excavation for column footings and grade beams", "Cum", 1250, 295],
  ["Earthwork", "Murrum filling in plinth in 200 mm layers", "Cum", 2800, 420],
  ["Concrete", "RCC M25 footings, pedestals and grade beams", "Cum", 420, 8700],
  ["Concrete", "Trimix VDF flooring 150 mm with floor hardener", "Sqm", 3600, 780],
  ["Steel Structure", "PEB structural steel — columns, rafters and bracing", "MT", 86, 92000],
  ["Steel Structure", "Purlins and girts in cold-formed Z sections", "MT", 22, 88000],
  ["Steel Structure", "Anchor bolts and base plates", "Nos", 64, 4200],
  ["Roofing & Cladding", "0.5 mm colour-coated galvalume roof sheeting", "Sqm", 4100, 560],
  ["Roofing & Cladding", "Wall cladding sheets above 3 m brick wall", "Sqm", 1900, 540],
  ["Roofing & Cladding", "Turbo ventilators and polycarbonate skylights", "Nos", 36, 7800],
  ["Masonry & Finishing", "230 mm brick wall up to 3 m with plaster both sides", "Sqm", 1450, 1680],
  ["Masonry & Finishing", "Rolling shutters and MS doors", "Sqm", 180, 4600],
  ["Services", "Industrial electrification with high-bay LED lighting", "LS", 1, 980000],
];

const VILLA_BOQ: BoqLine[] = [
  ["Site Development", "Site clearing, levelling and compound wall", "Rmt", 1450, 3200],
  ["Site Development", "Internal WBM roads with paver block finish", "Sqm", 5200, 1150],
  ["Concrete", "RCC M25 footings and plinth beams for 24 villas", "Cum", 960, 8900],
  ["Concrete", "RCC M25 slabs, beams and staircases", "Cum", 1450, 9450],
  ["Concrete", "TMT reinforcement Fe 500D", "MT", 228, 78500],
  ["Masonry & Plaster", "Fly-ash brick masonry 230 mm", "Cum", 1320, 6850],
  ["Masonry & Plaster", "Internal and external plaster", "Sqm", 26400, 410],
  ["Finishing", "Flooring, dado and kitchen platform per villa", "Nos", 24, 385000],
  ["Finishing", "Doors, windows and grills per villa", "Nos", 24, 268000],
  ["Services", "Plumbing, electrification and solar water heater per villa", "Nos", 24, 242000],
  ["Site Development", "Landscaping, street lighting and club house", "LS", 1, 6800000],
];

const ROAD_BOQ: BoqLine[] = [
  ["Earthwork", "Clearing and grubbing road land", "Ha", 6, 48000],
  ["Earthwork", "Embankment with approved material incl. compaction to 97%", "Cum", 22000, 285],
  ["Earthwork", "Sub-grade preparation 500 mm", "Cum", 9800, 340],
  ["Pavement", "Granular sub-base 200 mm", "Cum", 5600, 1680],
  ["Pavement", "Wet mix macadam 250 mm", "Cum", 7000, 1950],
  ["Pavement", "Dense bituminous macadam 60 mm", "Cum", 1680, 9400],
  ["Pavement", "Bituminous concrete 40 mm wearing course", "Cum", 1120, 10800],
  ["Drainage", "RCC box culvert 2 m × 2 m", "Nos", 6, 1450000],
  ["Drainage", "Lined roadside drain 600 mm", "Rmt", 4200, 2350],
  ["Road Furniture", "Thermoplastic road marking", "Sqm", 2800, 620],
  ["Road Furniture", "Sign boards, kerbs and crash barrier", "LS", 1, 2400000],
];

const PROFILES: Profile[] = [
  {
    match: "Sunrise Residency",
    lat: 23.0396,
    lng: 72.5066,
    state: "Gujarat",
    details: { keyPersonnel: "Rohan Mehta (PM), Vikas Patel (Site)", dimension: "G+7, 56 flats, 1.12 lakh sq ft", orientation: "East facing", scopeOfWork: "Civil, finishing and internal services for two residential towers on a turnkey basis." },
    structure: [["Tower A", ["Ground Floor", "1st Floor", "2nd Floor", "3rd Floor", "4th Floor", "5th Floor", "6th Floor", "7th Floor"]], ["Tower B", ["Ground Floor", "1st Floor", "2nd Floor", "3rd Floor", "4th Floor", "5th Floor"]]],
    boqTitle: "Civil & finishing works — Towers A and B",
    boq: BUILDING_BOQ,
    done: 0.46,
  },
  {
    match: "Ring Road Drainage",
    lat: 21.1702,
    lng: 72.8311,
    state: "Gujarat",
    details: { keyPersonnel: "Rohan Mehta (PM), Ramesh Solanki (Supervisor)", dimension: "5.0 km DI pipeline, 86 manholes", scopeOfWork: "Laying of DI rising main with manholes, valves, house connections and road restoration." },
    structure: [["Chainage 0–1 km", ["MH-01 to MH-18"]], ["Chainage 1–2 km", ["MH-19 to MH-35"]], ["Chainage 2–3 km", ["MH-36 to MH-52"]], ["Chainage 3–5 km", ["MH-53 to MH-86"]]],
    boqTitle: "Drainage line Phase 2 — schedule B",
    boq: PIPELINE_BOQ,
    done: 0.68,
    chainage: true,
  },
  {
    match: "Shreeji Commercial",
    lat: 22.3119,
    lng: 73.1723,
    state: "Gujarat",
    details: { keyPersonnel: "Rohan Mehta (PM)", dimension: "2B+G+6, 1.85 lakh sq ft", orientation: "North-east corner plot", scopeOfWork: "Two basements, retail podium and six office floors incl. facade, lifts and fire-fighting." },
    structure: [["Basement", ["Basement 2", "Basement 1"]], ["Podium", ["Ground Floor", "1st Floor"]], ["Office Tower", ["2nd Floor", "3rd Floor", "4th Floor", "5th Floor", "6th Floor"]]],
    boqTitle: "Commercial complex — civil, facade and services",
    boq: COMMERCIAL_BOQ,
    done: 0.18,
  },
  {
    match: "Factory Shed",
    lat: 22.9925,
    lng: 72.381,
    state: "Gujarat",
    details: { keyPersonnel: "Rohan Mehta (PM)", dimension: "60 m × 60 m PEB shed, 9 m eave", scopeOfWork: "PEB factory shed with trimix flooring, cladding and industrial electrification." },
    structure: [["Main Shed", ["Bay 1–4", "Bay 5–8", "Bay 9–12"]], ["Utility Block", ["Panel Room", "Office"]]],
    boqTitle: "PEB factory shed — complete works",
    boq: SHED_BOQ,
    done: 1,
  },
  {
    match: "Green Valley Villas",
    lat: 23.2156,
    lng: 72.6369,
    state: "Gujarat",
    details: { keyPersonnel: "Rohan Mehta (PM)", dimension: "24 villas on 4.2 acres", scopeOfWork: "Twenty-four G+1 villas with internal roads, compound wall, landscaping and club house." },
    structure: [["Row A", ["Villa 1–8"]], ["Row B", ["Villa 9–16"]], ["Row C", ["Villa 17–24"]], ["Common", ["Club House", "Entrance Gate"]]],
    boqTitle: "Villa township — civil and site development",
    boq: VILLA_BOQ,
    done: 0,
  },
  {
    match: "SH-41 Service Road",
    lat: 23.588,
    lng: 72.3693,
    state: "Gujarat",
    details: { keyPersonnel: "Rohan Mehta (PM)", dimension: "7.0 km, two-lane with paved shoulders", scopeOfWork: "Widening and strengthening of service road incl. culverts, drains and road furniture." },
    structure: [["Km 0–2", ["Culvert C1", "Culvert C2"]], ["Km 2–5", ["Culvert C3", "Culvert C4"]], ["Km 5–7", ["Culvert C5", "Culvert C6"]]],
    boqTitle: "Service road widening — schedule A to D",
    boq: ROAD_BOQ,
    done: 0.24,
    chainage: true,
  },
];

/** A square geofence ~`m` metres across, centred on the site. */
const square = (lat: number, lng: number, m = 260) => {
  const dLat = m / 2 / 111320;
  const dLng = m / 2 / (111320 * Math.cos((lat * Math.PI) / 180));
  return [
    { lat: lat + dLat, lng: lng - dLng },
    { lat: lat + dLat, lng: lng + dLng },
    { lat: lat - dLat, lng: lng + dLng },
    { lat: lat - dLat, lng: lng - dLng },
  ];
};

const round = (n: number, step = 1) => Math.max(step, Math.round(n / step) * step);

// ---- The load ----

export async function loadExtraSampleData(ctx: ExtraContext): Promise<string[]> {
  errors.length = 0;
  const { track, onStep, checkpoint } = ctx;
  const projects = [...ctx.projects];
  const parties = [...ctx.parties];
  const items = [...ctx.items];
  const staff = [ctx.pm, ctx.site, ctx.acc, ...ctx.crewIds].filter((x): x is number => !!x);

  // 1. Two more projects so every dashboard tile and status filter has something in it.
  onStep("Adding more projects");
  const moreProjects: (Partial<ProjectResponse> & { name: string })[] = [
    { name: "Green Valley Villas (24 units)", category: "Residential", customerName: "Green Valley Realty", city: "Gandhinagar", address: "Sargasan Cross Road, Gandhinagar", status: "NOT_STARTED", health: "HEALTHY", stage: "Mobilisation", progress: 0, projectValue: 72500000, startDate: day(20), endDate: day(560) },
    { name: "SH-41 Service Road Widening", category: "Roads", customerName: "Roads & Buildings Dept.", city: "Mehsana", address: "SH-41, Km 12 to Km 19, Mehsana", status: "ONHOLD", health: "AT_RISK", stage: "Earthwork", progress: 24, projectValue: 96000000, startDate: day(-190), endDate: day(300) },
  ];
  for (const spec of moreProjects) {
    const p = await attempt(`project ${spec.name}`, () => createProject({ name: spec.name, address: spec.address ?? undefined, city: spec.city ?? undefined }));
    if (!p) continue;
    track.projects.push(p.id);
    const { name: _n, ...rest } = spec;
    projects.push((await attempt(`project details ${spec.name}`, () => updateProject(p.id, rest))) ?? p);
  }
  await checkpoint();

  // 2. More parties and items — a real company has dozens.
  onStep("Adding more suppliers, contractors and materials");
  const partySpecs: Partial<Party>[] = [
    { name: "Green Valley Realty", partyType: "CUSTOMER", phone: "9824055110", gstin: "24AAGCG4410P1Z6", gstType: "Registered Business - Regular", state: "Gujarat", billingAddress: "Sargasan, Gandhinagar" },
    { name: "Roads & Buildings Dept.", partyType: "CUSTOMER", phone: "2762220045", state: "Gujarat", billingAddress: "R&B Division Office, Mehsana" },
    { name: "Apex Polymers Pvt Ltd", partyType: "CUSTOMER", phone: "9824077331", gstin: "24AAFCA9087L1Z3", gstType: "Registered Business - Regular", state: "Gujarat", billingAddress: "GIDC Phase 2, Sanand" },
    { name: "Jindal Pipes Agency", partyType: "SUPPLIER", phone: "9898120045", gstin: "24AADCJ2201H1Z8", gstType: "Registered Business - Regular", state: "Gujarat", billingAddress: "Narol, Ahmedabad" },
    { name: "UltraMix RMC Plant", partyType: "SUPPLIER", phone: "9898140078", gstin: "24AABCU7712Q1Z4", gstType: "Registered Business - Regular", state: "Gujarat", billingAddress: "Changodar, Ahmedabad" },
    { name: "Krishna Hardware & Sanitary", partyType: "SUPPLIER", phone: "9898160012", gstin: "24AAKFK3345D1Z7", gstType: "Registered Business - Regular", state: "Gujarat", billingAddress: "Kalupur, Ahmedabad" },
    { name: "Royal Tiles & Marble", partyType: "SUPPLIER", phone: "9898180034", gstin: "24AAHFR6621B1Z0", gstType: "Registered Business - Regular", state: "Gujarat", billingAddress: "Morbi Highway, Morbi" },
    { name: "Bharat Petroleum Pump – Sanand", partyType: "SUPPLIER", phone: "9898190056", state: "Gujarat" },
    { name: "Shakti Shuttering Works", partyType: "SUPPLIER", phone: "9712011223", state: "Gujarat", billingAddress: "Vatva, Ahmedabad" },
    { name: "Mahadev Labour Contractor", partyType: "SUPPLIER", phone: "9712033445", state: "Gujarat" },
    { name: "Perfect Plumbing Services", partyType: "SUPPLIER", phone: "9712055667", gstin: "24ABBPP1290R1Z5", gstType: "Registered Business - Regular", state: "Gujarat" },
    { name: "Sai Earthmovers", partyType: "SUPPLIER", phone: "9712077889", gstin: "24AAUFS5540C1Z2", gstType: "Registered Business - Regular", state: "Gujarat" },
    { name: "Bluestar Fabricators", partyType: "SUPPLIER", phone: "9712099001", gstin: "24AAGFB8876E1Z9", gstType: "Registered Business - Regular", state: "Gujarat", billingAddress: "Odhav, Ahmedabad" },
  ];
  for (const spec of partySpecs) {
    const p = await attempt(`party ${spec.name}`, () => createParty({ openingBalance: 0, isActive: true, ...spec }));
    if (p) {
      track.parties.push(p.id);
      parties.push(p);
    }
  }
  const party = (name: string) => parties.find((p) => p.name.startsWith(name));

  const itemSpecs = [
    { name: "PPC Cement", unit: "Bags", purchasePrice: 340, salePrice: 385, taxPercent: 28, hsn: "2523", category: "Cement" },
    { name: "TMT Bar Fe 500D 8mm", unit: "Kg", purchasePrice: 60, salePrice: 66, taxPercent: 18, hsn: "7214", category: "Steel" },
    { name: "TMT Bar Fe 500D 16mm", unit: "Kg", purchasePrice: 57.5, salePrice: 63, taxPercent: 18, hsn: "7214", category: "Steel" },
    { name: "Binding Wire", unit: "Kg", purchasePrice: 72, salePrice: 80, taxPercent: 18, hsn: "7217", category: "Steel" },
    { name: "Ready Mix Concrete M25", unit: "Cum", purchasePrice: 4850, salePrice: 5300, taxPercent: 18, hsn: "3824", category: "Concrete" },
    { name: "10mm Aggregate", unit: "Brass", purchasePrice: 4500, salePrice: 5000, taxPercent: 5, hsn: "2517", category: "Aggregates" },
    { name: "AAC Block 600×200×200", unit: "Nos", purchasePrice: 62, salePrice: 70, taxPercent: 12, hsn: "6810", category: "Masonry" },
    { name: "DI Pipe K7 400mm", unit: "Rmt", purchasePrice: 4650, salePrice: 5100, taxPercent: 18, hsn: "7303", category: "Pipes" },
    { name: "DI Pipe K7 300mm", unit: "Rmt", purchasePrice: 3250, salePrice: 3600, taxPercent: 18, hsn: "7303", category: "Pipes" },
    { name: "CPVC Pipe 1 inch", unit: "Rmt", purchasePrice: 118, salePrice: 135, taxPercent: 18, hsn: "3917", category: "Plumbing" },
    { name: "Vitrified Tile 600×600", unit: "Sqm", purchasePrice: 520, salePrice: 610, taxPercent: 18, hsn: "6907", category: "Finishing" },
    { name: "Wall Putty 40 kg", unit: "Bags", purchasePrice: 780, salePrice: 860, taxPercent: 18, hsn: "3214", category: "Finishing" },
    { name: "Acrylic Emulsion Paint 20 L", unit: "Nos", purchasePrice: 3450, salePrice: 3900, taxPercent: 18, hsn: "3209", category: "Finishing" },
    { name: "Shuttering Plywood 12mm", unit: "Sqm", purchasePrice: 640, salePrice: 720, taxPercent: 18, hsn: "4412", category: "Shuttering" },
    { name: "Electrical Wire 2.5 sqmm (90 m)", unit: "Nos", purchasePrice: 1850, salePrice: 2100, taxPercent: 18, hsn: "8544", category: "Electrical" },
    { name: "Diesel", unit: "Ltr", purchasePrice: 92, salePrice: 92, taxPercent: 0, hsn: "2710", category: "Fuel" },
    { name: "Safety Helmet", unit: "Nos", purchasePrice: 185, salePrice: 220, taxPercent: 18, hsn: "6506", category: "Safety" },
    { name: "Bitumen VG-30", unit: "MT", purchasePrice: 46500, salePrice: 49500, taxPercent: 18, hsn: "2713", category: "Road" },
  ];
  for (const spec of itemSpecs) {
    const it = await attempt(`item ${spec.name}`, () => createItem({ stockQty: 0, lowStockAlert: 0, ...spec }));
    if (it) {
      track.items.push(it.id);
      items.push(it);
    }
  }
  const item = (name: string) => items.find((i) => i.name.startsWith(name));
  await checkpoint();

  // 3. Firm profile — the letterhead on every PDF. Only filled when blank, never overwritten.
  await attempt("firm profile", async () => {
    const { getFirmProfile } = await import("./vyaparApi");
    const cur = await getFirmProfile().catch(() => null);
    if (cur?.businessName) return;
    await updateFirmProfile({
      businessName: BRAND_NAME,
      address: "4th Floor, Skyline Business Park, S.G. Highway, Ahmedabad – 380054",
      phone: "079 4000 1234",
      email: "accounts@demo.erp",
      gstin: "24AABCD1234E1Z5",
      state: "Gujarat",
      footerNote: "This is a computer-generated document.",
    });
  });

  await attempt("vyapar decimals", async () => {
    const { getVyaparSettings, updateVyaparSettings } = await import("./vyaparApi");
    const cur = (await getVyaparSettings()) as unknown as Record<string, unknown>;
    await updateVyaparSettings({ ...cur, amountDecimals: 2, quantityDecimals: 2 } as never);
  });

  // A second bank account and a loan, so Cash & Bank is not a single line.
  const bank2 = await attempt("bank 2", () => createBankAccount({ name: "SBI – Site Operations A/c", openingBalance: 850000, bankName: "State Bank of India", accountNumber: "38120045673456", ifsc: "SBIN0001234", accountHolder: BRAND_NAME } as Partial<Parameters<typeof createBankAccount>[0]>));
  if (bank2) track.bankAccounts.push(bank2.id);
  if (ctx.bankId) {
    await attempt("cash withdrawal", () => postCashBankEntry({ kind: "BANK_TO_CASH", fromAccountId: ctx.bankId, amount: 150000, date: day(-45), description: "Cash for site petty expenses" }));
    await attempt("cash withdrawal 2", () => postCashBankEntry({ kind: "BANK_TO_CASH", fromAccountId: ctx.bankId, amount: 100000, date: day(-12), description: "Cash for labour advance" }));
    if (bank2) await attempt("bank transfer", () => postCashBankEntry({ kind: "BANK_TO_BANK", fromAccountId: ctx.bankId, toAccountId: bank2.id, amount: 500000, date: day(-20), description: "Fund transfer to site operations" }));
  }
  await attempt("loan", () => createLoanAccount({ name: "Equipment Loan – JCB 3DX", lender: "HDFC Bank", accountNumber: "LN-8834120", loanAmount: 2800000, balance: 1960000, interestRate: 9.5, termMonths: 48, startDate: day(-420), emiAmount: 70350 }));
  await attempt("loan 2", () => createLoanAccount({ name: "Working Capital OD", lender: "State Bank of India", accountNumber: "OD-2291007", loanAmount: 5000000, balance: 2350000, interestRate: 10.25, termMonths: 12, startDate: day(-200), emiAmount: 0 }));

  // 4. Each project, in depth.
  const cust: Record<string, string> = {
    "Sunrise Residency": "Sunrise Developers",
    "Ring Road Drainage": "Municipal Corporation",
    "Shreeji Commercial": "Shreeji Infra LLP",
    "Factory Shed": "Apex Polymers",
    "Green Valley Villas": "Green Valley Realty",
    "SH-41 Service Road": "Roads & Buildings",
  };
  const raItem = item("RA Bill");
  const mk = (it: Item | undefined, quantity: number, rate?: number) =>
    it ? { itemId: it.id, itemName: it.name, unit: it.unit, quantity, rate: rate ?? it.purchasePrice ?? 0, taxPercent: it.taxPercent ?? 18 } : null;
  const lines = (...ls: (ReturnType<typeof mk> | null)[]) => ls.filter((l): l is NonNullable<ReturnType<typeof mk>> => !!l);
  const doc = async (label: string, body: InvoiceInput, opts?: { draft?: boolean }) => {
    if (!body.partyId || body.lines.length === 0) return null;
    const inv = await attempt(label, () => createInvoice(body, opts));
    if (inv) track.invoices.push(inv.id);
    return inv;
  };
  const pay = async (label: string, body: Parameters<typeof createPayment>[0]) => {
    if (!body.partyId) return;
    const p = await attempt(label, () => createPayment(body));
    if (p) track.payments.push(p.id);
  };

  for (const [pi, profile] of PROFILES.entries()) {
    const p = projects.find((x) => x.name.startsWith(profile.match));
    if (!p) continue;
    onStep(`Filling project ${pi + 1} of ${PROFILES.length}: ${p.name}`);
    const pid = p.id;
    const value = Number(p.projectValue) || 30000000;
    const members = [ctx.pm, pi % 2 === 0 ? ctx.site : undefined, ...ctx.crewIds.filter((_, j) => j % PROFILES.length === pi || j % 3 === pi % 3)].filter((x): x is number => !!x);

    // Address, branch, punch radius, scope.
    await attempt(`details ${p.name}`, () =>
      updateProject(pid, { state: profile.state, companyBranch: "Head Office", attendanceRadius: 200, ...profile.details }),
    );
    if (pi >= 3) await attempt(`members ${p.name}`, () => setProjectMembers(pid, members));

    // Geofence on the map + tower / floor structure.
    await attempt(`geofence ${p.name}`, () =>
      createLocation({ name: `${p.name.split("(")[0].trim()} – Site`, points: square(profile.lat, profile.lng), memberIds: members.length ? members : staff.slice(0, 4), projectId: pid, approvalRequired: false }),
    );
    for (const [parent, children] of profile.structure) {
      const node = await attempt(`structure ${parent}`, () => createProjectLocation(pid, { name: parent }));
      const parentId = (node as { id?: number } | null)?.id;
      for (const child of children) await attempt(`structure ${child}`, () => createProjectLocation(pid, { name: child, parentId }));
    }

    // BOQ scaled to the contract value, with a cost side so Budget and margin have numbers.
    const raw = profile.boq.reduce((s, [, , , q, r]) => s + q * r, 0);
    const k = value / raw;
    const groupKeys = [...new Set(profile.boq.map((l) => l[0]))];
    const boqItems = profile.boq.map(([group, description, unit, qty, rate], i) => {
      const q = unit === "LS" ? 1 : round(qty * k, qty * k > 100 ? 5 : 1);
      const sale = unit === "LS" ? Math.round((rate * k) / 1000) * 1000 : rate;
      const margin = 0.1 + ((i * 7) % 9) / 100; // 10–18 %, a couple of thin lines
      return {
        srNo: `${groupKeys.indexOf(group) + 1}.${profile.boq.slice(0, i + 1).filter((l) => l[0] === group).length}`,
        groupKey: `G${groupKeys.indexOf(group) + 1}`,
        groupLabel: group,
        description,
        qty: q,
        unit,
        saleRate: sale,
        costRate: Math.round(sale * (1 - margin) * 100) / 100,
        overheadRate: Math.round(sale * 0.04 * 100) / 100,
        sourceLineId: null,
        gstPercent: 18,
      };
    });
    const boq = await attempt(`BOQ ${p.name}`, () =>
      saveBoq(pid, {
        tenderRef: null,
        analysisId: null,
        title: profile.boqTitle,
        clientName: p.customerName ?? null,
        boqNo: `BOQ/${new Date().getFullYear()}/${String(pi + 1).padStart(3, "0")}`,
        boqDate: p.startDate ?? day(-100),
        bidPct: pi % 2 === 0 ? -2.5 : 1.75,
        items: boqItems,
        targets: [{ key: 1, name: "per line", unit: "each", targetQty: 1 }],
      }),
    );

    // Targets: dates along the programme, progress logged day by day up to `done`.
    if (boq) {
      const targets = ((await attempt(`targets ${p.name}`, () => getTargets(pid))) ?? []) as ApiTarget[];
      const n = targets.length || 1;
      const startOffset = p.startDate ? Math.round((Date.parse(p.startDate) - Date.now()) / 86400000) : -120;
      const endOffset = p.endDate ? Math.round((Date.parse(p.endDate) - Date.now()) / 86400000) : 200;
      const span = endOffset - startOffset;
      let builtValue = 0;
      for (const [ti, t] of targets.entries()) {
        const s = Math.round(startOffset + (span * ti) / (n + 2));
        const e = Math.round(startOffset + (span * (ti + 3)) / (n + 2));
        // Lines finish in order: early ones done, the one at the front in progress, the rest untouched.
        const frac = profile.done <= 0 ? 0 : Math.max(0, Math.min(1, profile.done * n * 1.15 - ti + 0.35));
        builtValue += frac * Number(boqItems[ti]?.qty ?? 0) * Number(boqItems[ti]?.saleRate ?? 0);
        const status = frac >= 1 ? "COMPLETED" : frac > 0 ? (p.status === "ONHOLD" ? "ON_HOLD" : "IN_PROGRESS") : "NOT_STARTED";
        await attempt(`target ${t.name}`, () =>
          updateTarget(pid, t.id, {
            startDate: day(s),
            dueDate: day(e),
            actualStart: frac > 0 ? day(s + (ti % 3)) : null,
            actualEnd: frac >= 1 ? day(Math.min(-1, e + ((ti % 4) - 1) * 3)) : null,
            tag: boqItems[ti]?.groupLabel ?? null,
            status,
            assigneeUserIds: [ti % 2 === 0 ? ctx.site : ctx.pm, ctx.crewIds[ti % Math.max(1, ctx.crewIds.length)]].filter((x): x is number => !!x),
          }),
        );
        if (frac > 0) {
          const total = Number(t.targetQty) * frac;
          const entries = Math.min(6, Math.max(2, Math.round(frac * 6)));
          const last = Math.min(-1, e);
          const first = Math.min(last - entries, s);
          for (let j = 0; j < entries; j++) {
            const share = [0.12, 0.18, 0.22, 0.2, 0.16, 0.12].slice(0, entries);
            const sum = share.reduce((a, b) => a + b, 0);
            const qty = Math.round(((total * share[j]) / sum) * 100) / 100;
            if (qty <= 0) continue;
            const when = Math.round(first + ((last - first) * j) / Math.max(1, entries - 1));
            await attempt(`progress ${t.name}`, () =>
              logProgress(pid, t.id, {
                qty,
                date: day(Math.min(-1, when)),
                note: ["Work as per drawing", "Checked by site engineer", "Measured jointly with client's engineer", "Night shift included"][j % 4],
                location: profile.chainage ? `Ch. ${j * 200}–${(j + 1) * 200} m` : (profile.structure[j % profile.structure.length]?.[0] ?? null),
              }),
            );
          }
        }
        if (ti < 4 && frac > 0) {
          await attempt("resource", () => addResource(pid, t.id, { kind: "WORKFORCE", name: ["Masons", "Helpers", "Bar benders", "Carpenters"][ti], unit: "Nos", quantity: 6 + ti * 2, rate: 650 + ti * 50 }));
          await attempt("resource", () => addResource(pid, t.id, { kind: "EQUIPMENT", name: ["JCB 3DX", "Transit mixer", "Needle vibrator", "Tower crane"][ti], unit: "Days", quantity: 4 + ti, rate: [8500, 6200, 900, 14500][ti] }));
        }
      }
      // Keep the site-reported percentage in step with what the targets measure, so the dashboard
      // does not flag a gap on a job nobody has touched.
      const boqValue = boqItems.reduce((sum, b) => sum + b.qty * b.saleRate, 0);
      if (p.status !== "COMPLETED" && boqValue > 0) await attempt("progress", () => updateProject(pid, { progress: Math.round((100 * builtValue) / boqValue) }));
      const slow = targets.find((_, ti) => ti === Math.floor(profile.done * n));
      if (slow && p.health === "AT_RISK") {
        await attempt("delay", () => addDelay(pid, slow.id, { reason: "Rain", days: 6, note: "Trench flooded, dewatering took a week", loggedOn: day(-32) }));
        await attempt("delay", () => addDelay(pid, slow.id, { reason: "Material shortage", days: 4, note: "Pipe delivery delayed by supplier", loggedOn: day(-15) }));
      }
    }

    // Money. RA bills in step with progress, most of them collected; suppliers billed and part-paid.
    const customer = party(cust[profile.match] ?? "");
    const billed = value * profile.done * 0.92;
    if (customer && raItem && billed > 0) {
      const nBills = profile.done >= 1 ? 6 : Math.max(2, Math.round(profile.done * 8));
      const startBack = Math.min(300, Math.max(60, nBills * 32));
      for (let b = 0; b < nBills; b++) {
        const amount = Math.round((billed / nBills) * (0.85 + ((b * 5) % 4) / 10) / 1000) * 1000;
        const when = -Math.round(startBack - ((startBack - 8) * b) / Math.max(1, nBills - 1));
        const inv = await doc(`RA bill ${b + 1} ${p.name}`, {
          docType: "SALE",
          partyId: customer.id,
          projectId: pid,
          invoiceDate: day(when),
          dueDate: day(when + 30),
          stateOfSupply: "Gujarat",
          lines: [{ itemId: raItem.id, itemName: raItem.name, unit: raItem.unit, quantity: 1, rate: amount, taxPercent: 18, description: `RA Bill ${b + 1} – work done up to ${day(when - 3)}` }],
        });
        // The newest bill or two stay outstanding — that is what "receivable" means on the dashboard.
        const outstanding = profile.done < 1 && b >= nBills - (p.health === "AT_RISK" ? 2 : 1);
        if (inv && !outstanding) {
          const gross = Math.round(amount * 1.18);
          const received = b % 3 === 2 ? Math.round(gross * 0.9) : gross; // retention held on some
          await pay(`receipt ${b + 1} ${p.name}`, { direction: "IN", partyId: customer.id, projectId: pid, paymentDate: day(Math.min(-1, when + 18 + (b % 3) * 4)), amount: received, mode: "Bank", bankAccountId: ctx.bankId, reference: `NEFT${480000 + pi * 1000 + b * 37}`, links: [{ invoiceId: inv.id, amount: received }] });
        }
      }
    }
    if (customer) await attempt("party on project", () => addPartyToProject(pid, customer.id));

    // Purchases, by the kind of job.
    const purchasePlans: [string, (ReturnType<typeof mk> | null)[]][] =
      profile.boq === PIPELINE_BOQ
        ? [
            ["Jindal Pipes", [mk(item("DI Pipe K7 400mm"), 900), mk(item("DI Pipe K7 300mm"), 450)]],
            ["Jindal Pipes", [mk(item("DI Pipe K7 400mm"), 1200)]],
            ["Ambuja Cement", [mk(item("OPC 53"), 600), mk(item("PPC Cement"), 400)]],
            ["Patel Sand", [mk(item("River Sand"), 60), mk(item("20mm Aggregate"), 45)]],
            ["Shree Steel", [mk(item("TMT Bar Fe 500D 12mm"), 8500), mk(item("Binding Wire"), 220)]],
            ["Bharat Petroleum", [mk(item("Diesel"), 2400)]],
          ]
        : profile.boq === ROAD_BOQ
          ? [
              ["Patel Sand", [mk(item("20mm Aggregate"), 180), mk(item("10mm Aggregate"), 120)]],
              ["Krishna Hardware", [mk(item("Bitumen VG-30"), 28)]],
              ["Bharat Petroleum", [mk(item("Diesel"), 5200)]],
              ["Ambuja Cement", [mk(item("OPC 53"), 900)]],
            ]
          : profile.boq === SHED_BOQ
            ? [
                ["Shree Steel", [mk(item("TMT Bar Fe 500D 16mm"), 14000), mk(item("TMT Bar Fe 500D 8mm"), 3200)]],
                ["UltraMix RMC", [mk(item("Ready Mix Concrete M25"), 420)]],
                ["Ambuja Cement", [mk(item("OPC 53"), 700)]],
                ["Patel Sand", [mk(item("River Sand"), 30), mk(item("Fly Ash Bricks"), 42000)]],
                ["Krishna Hardware", [mk(item("Electrical Wire"), 60), mk(item("Safety Helmet"), 40)]],
              ]
            : [
                ["Ambuja Cement", [mk(item("OPC 53"), 1400), mk(item("PPC Cement"), 600)]],
                ["Shree Steel", [mk(item("TMT Bar Fe 500D 12mm"), 16000), mk(item("TMT Bar Fe 500D 16mm"), 11000), mk(item("Binding Wire"), 380)]],
                ["UltraMix RMC", [mk(item("Ready Mix Concrete M25"), 360)]],
                ["Patel Sand", [mk(item("River Sand"), 48), mk(item("20mm Aggregate"), 36), mk(item("10mm Aggregate"), 22)]],
                ["Patel Sand", [mk(item("Fly Ash Bricks"), 65000), mk(item("AAC Block"), 4200)]],
                ["Krishna Hardware", [mk(item("CPVC Pipe"), 1800), mk(item("Electrical Wire"), 90), mk(item("Shuttering Plywood"), 420)]],
                ["Royal Tiles", [mk(item("Vitrified Tile"), 2400), mk(item("Wall Putty"), 180), mk(item("Acrylic Emulsion"), 45)]],
              ];
    const activity = profile.done >= 1 ? 1 : Math.max(0.15, profile.done);
    if (profile.done > 0) {
      for (const [bi, [vendorName, ls]] of purchasePlans.entries()) {
        const vendor = party(vendorName);
        if (!vendor) continue;
        const scaled = lines(...ls).map((l) => ({ ...l, quantity: round(l.quantity * activity * 1.4, l.quantity > 100 ? 10 : 1) }));
        const when = -Math.round(140 * activity - (bi * 120 * activity) / purchasePlans.length) - 6;
        const inv = await doc(`purchase ${vendorName} ${p.name}`, { docType: "PURCHASE", sourceModule: bi % 3 === 2 ? null : "PROCUREMENT", partyId: vendor.id, projectId: pid, invoiceDate: day(when), dueDate: day(when + 30), invoiceNo: `${vendorName.replace(/[^A-Z]/g, "").slice(0, 3) || "INV"}/${2600 + pi * 40 + bi}`, stateOfSupply: "Gujarat", lines: scaled });
        await attempt("party on project", () => addPartyToProject(pid, vendor.id));
        if (!inv) continue;
        const total = scaled.reduce((s, l) => s + l.quantity * l.rate * (1 + l.taxPercent / 100), 0);
        const paidShare = bi % 3 === 0 ? 1 : bi % 3 === 1 ? 0.6 : 0;
        if (paidShare > 0) {
          const amount = Math.round(total * paidShare);
          await pay(`supplier payment ${vendorName}`, { direction: "OUT", partyId: vendor.id, projectId: pid, paymentDate: day(Math.min(-1, when + 12)), amount, mode: bi % 2 === 0 ? "Bank" : "Cheque", bankAccountId: ctx.bankId, reference: bi % 2 === 0 ? `RTGS${771200 + pi * 100 + bi}` : `CHQ ${410020 + pi * 10 + bi}`, links: [{ invoiceId: inv.id, amount }] });
        }
      }
      // Site expenses — the small money that never reaches a purchase bill.
      const expenses: [string, string, number, number][] = [
        ["Site petty cash", "Tea, water and stationery for site office", 4800, -6],
        ["Transport", "Tractor trips for debris removal", 18500, -14],
        ["Machinery hire", "JCB hire – 6 days", 51000, -24],
        ["Labour camp", "Electricity and water for labour colony", 12600, -33],
        ["Testing charges", "Cube and steel testing at NABL lab", 9400, -41],
      ];
      for (const [category, description, amount, when] of expenses) {
        await doc(`expense ${category}`, { docType: "EXPENSE", partyId: party("Mahadev")?.id ?? null, projectId: pid, invoiceDate: day(when - pi), isCash: true, paymentType: "Cash", paidAmount: amount, paymentCategory: category, notes: category, description, lines: [{ itemId: null, itemName: category, quantity: 1, rate: amount, taxPercent: 0, category }] });
      }
    }

    // An estimate to the client and a purchase order to a supplier, on every live project.
    if (customer && raItem) {
      await doc(`estimate ${p.name}`, { docType: "ESTIMATE", partyId: customer.id, projectId: pid, invoiceDate: day(-28 - pi * 3), stateOfSupply: "Gujarat", notes: "Extra work as discussed in site meeting.", lines: [{ itemId: null, itemName: "Extra item – additional works beyond BOQ", unit: "LS", quantity: 1, rate: Math.round((value * 0.035) / 1000) * 1000, taxPercent: 18 }, { itemId: null, itemName: "Variation – upgraded specification", unit: "LS", quantity: 1, rate: Math.round((value * 0.012) / 1000) * 1000, taxPercent: 18 }] });
    }
    if (profile.done < 1) {
      const poVendor = party(profile.boq === PIPELINE_BOQ ? "Jindal Pipes" : profile.boq === ROAD_BOQ ? "Krishna Hardware" : "Shree Steel");
      const poLines = profile.boq === PIPELINE_BOQ ? lines(mk(item("DI Pipe K7 400mm"), 600), mk(item("DI Pipe K7 300mm"), 300)) : profile.boq === ROAD_BOQ ? lines(mk(item("Bitumen VG-30"), 40)) : lines(mk(item("TMT Bar Fe 500D 12mm"), 12000), mk(item("TMT Bar Fe 500D 16mm"), 8000));
      if (poVendor) await doc(`PO ${p.name}`, { docType: "PURCHASE_ORDER", sourceModule: "PROCUREMENT", partyId: poVendor.id, projectId: pid, invoiceDate: day(-5 - pi), dueDate: day(10), stateOfSupply: "Gujarat", terms: "Delivery at site within 7 days. Payment 30 days from receipt.", lines: poLines });
      const po2 = party("Ambuja Cement");
      if (po2) await doc(`PO cement ${p.name}`, { docType: "PURCHASE_ORDER", sourceModule: "PROCUREMENT", partyId: po2.id, projectId: pid, invoiceDate: day(-2), dueDate: day(6), stateOfSupply: "Gujarat", lines: lines(mk(item("OPC 53"), 800)) });
    }

    // Site store: material received, used and wasted, with an estimate to compare against.
    if (profile.done > 0) {
      const store = await attempt(`site store ${p.name}`, () => getSiteStore(pid, true));
      const sid = (store as { id?: number } | null)?.id;
      if (sid) {
        const stock: [string, number, number, string][] =
          profile.boq === PIPELINE_BOQ
            ? [["DI Pipe K7 400mm", 2100, 0.86, "Jindal Pipes"], ["DI Pipe K7 300mm", 900, 0.8, "Jindal Pipes"], ["OPC 53", 1000, 0.9, "Ambuja Cement"], ["River Sand", 60, 0.85, "Patel Sand"], ["20mm Aggregate", 45, 0.8, "Patel Sand"], ["Diesel", 2400, 0.95, "Bharat Petroleum"]]
            : profile.boq === ROAD_BOQ
              ? [["20mm Aggregate", 180, 0.9, "Patel Sand"], ["10mm Aggregate", 120, 0.85, "Patel Sand"], ["Bitumen VG-30", 28, 0.7, "Krishna Hardware"], ["Diesel", 5200, 0.96, "Bharat Petroleum"], ["OPC 53", 900, 0.75, "Ambuja Cement"]]
              : [["OPC 53", 1400, 0.88, "Ambuja Cement"], ["PPC Cement", 600, 0.7, "Ambuja Cement"], ["TMT Bar Fe 500D 12mm", 16000, 0.82, "Shree Steel"], ["TMT Bar Fe 500D 16mm", 11000, 0.78, "Shree Steel"], ["River Sand", 48, 0.9, "Patel Sand"], ["20mm Aggregate", 36, 0.85, "Patel Sand"], ["Fly Ash Bricks", 65000, 0.8, "Patel Sand"], ["Shuttering Plywood", 420, 0.5, "Krishna Hardware"], ["Safety Helmet", 40, 1, "Krishna Hardware"]];
        for (const [si, [name, qty, usedShare, vendorName]] of stock.entries()) {
          const it = item(name);
          if (!it) continue;
          const q = round(qty * activity * 1.4, qty > 100 ? 10 : 1);
          const half = round(q / 2, q > 100 ? 10 : 1);
          const vendor = party(vendorName);
          await attempt(`estimate ${name}`, () => saveStockSetting({ warehouseId: sid, itemId: it.id, reorderLevel: round(q * 0.08), binLocation: ["Yard A", "Yard B", "Cement godown", "Steel yard", "Store room"][si % 5], estimatedQuantity: round(q * (profile.done >= 1 ? 1 : 1 / Math.max(0.2, profile.done)) * 0.95, q > 100 ? 10 : 1), budgetRate: it.purchasePrice ?? 0 }));
          for (const [gi, part] of [half, q - half].entries()) {
            if (part <= 0) continue;
            await attempt(`received ${name}`, () => recordSiteEntry({ warehouseId: sid, type: "RECEIVED", movedOn: day(-Math.round(110 * activity) + gi * 30 - si), partyId: vendor?.id ?? null, sourceDocNo: `CH-${3100 + pi * 100 + si * 2 + gi}`, vehicleNo: `GJ-01-${["AB", "CT", "DX", "HK"][si % 4]}-${4100 + si * 111 + gi}`, note: "Checked and stacked", lines: [{ itemId: it.id, quantity: part, rate: it.purchasePrice ?? 0 }] }));
          }
          const used = round(q * usedShare, q > 100 ? 10 : 1);
          const u1 = round(used * 0.6, used > 100 ? 10 : 1);
          for (const [ui, part] of [u1, used - u1].entries()) {
            if (part <= 0) continue;
            await attempt(`used ${name}`, () => recordSiteEntry({ warehouseId: sid, type: "USED", movedOn: day(-Math.round(90 * activity) + ui * 35 - si), note: profile.chainage ? `Ch. ${ui * 600}–${(ui + 1) * 600} m` : (profile.structure[ui % profile.structure.length]?.[0] ?? null), lines: [{ itemId: it.id, quantity: Math.min(part, q), rate: it.purchasePrice ?? 0 }] }));
          }
          if (si < 2) await attempt(`wastage ${name}`, () => recordSiteEntry({ warehouseId: sid, type: "WASTAGE", movedOn: day(-9 - si), wastageType: "Damaged", note: si === 0 ? "Damaged in unloading" : "Rain damage", lines: [{ itemId: it.id, quantity: Math.max(1, round(q * 0.01)), rate: it.purchasePrice ?? 0 }] }));
        }
        if (profile.done < 1) {
          const need = [item("OPC 53"), item("TMT Bar Fe 500D 8mm"), item("Binding Wire")].filter((x): x is Item => !!x);
          await attempt(`material request ${p.name}`, () => raiseMaterialRequest({ projectId: pid, neededBy: day(5), note: "For next slab / next stretch", lines: need.map((it, i) => ({ itemId: it.id, quantity: [400, 2500, 120][i] })) }));
        }
      }
    }

    // Billing milestones and the invoices raised against them (kept in the browser by this screen).
    {
      const plan: [string, number][] = [["Mobilisation advance", 10], ["Foundation / earthwork complete", 15], ["Structure complete", 30], ["Masonry and services", 20], ["Finishing complete", 15], ["Handover and final bill", 10]];
      const startOff = p.startDate ? Math.round((Date.parse(p.startDate) - Date.now()) / 86400000) : -120;
      const endOff = p.endDate ? Math.round((Date.parse(p.endDate) - Date.now()) / 86400000) : 200;
      let cum = 0;
      const milestones: Record<string, unknown>[] = [];
      const invoices: Record<string, unknown>[] = [];
      for (const [mi, [name, pct]] of plan.entries()) {
        const before = cum;
        cum += pct;
        const status = profile.done * 100 >= cum ? "COMPLETED" : profile.done * 100 > before ? "IN_PROGRESS" : "PENDING";
        const id = `demo-ms-${pid}-${mi + 1}`;
        const due = Math.round(startOff + ((endOff - startOff) * cum) / 100);
        let invoiceId: string | null = null;
        if (status === "COMPLETED") {
          invoiceId = `demo-inv-${pid}-${mi + 1}`;
          invoices.push({ id: invoiceId, invoiceNo: `RA/${String(pi + 1).padStart(2, "0")}/${String(mi + 1).padStart(3, "0")}`, clientName: p.customerName ?? "Client", invoiceDate: day(Math.min(-2, due + 4)), amount: Math.round((value * pct) / 100) });
        }
        milestones.push({ id, name, valueMode: "percent", value: pct, dueDate: day(due), dependencies: mi > 0 ? [`demo-ms-${pid}-${mi}`] : [], status, invoiceId });
      }
      ctx.local[`hitech.boq.${pid}.milestones`] = milestones;
      ctx.local[`hitech.boq.${pid}.invoices`] = invoices;
    }

    // A linked tender (where the job came from) and a few more tasks.
    if (pi !== 3) {
      const t = await attempt(`tender ${p.name}`, () =>
        createTenderApi({ source: "PORTAL", stage: "WON", status: "WON", tenderId: `${new Date().getFullYear() - 1}_${["AUDA", "SMC", "VMC", "GIDC", "GUDA", "RB"][pi]}_${27110 + pi * 913}_1`, department: p.customerName ?? "Client", nameOfWork: p.name, location: p.city ?? "", estimatedCost: Math.round(value * 1.04), contractValue: value, projectId: pid } as Parameters<typeof createTenderApi>[0]),
      );
      if (t) track.tenders.push((t as { id: string }).id);
    }
    const taskSpecs: [string, number | undefined, TaskStatusApi, TaskPriorityApi, number][] = [
      [`Weekly progress report – ${p.name.split("(")[0].trim()}`, ctx.site, "PENDING", "MEDIUM", 2 + pi],
      ["Joint measurement with client's engineer", ctx.pm, pi % 2 ? "IN_PROGRESS" : "PENDING", "HIGH", 4 + pi],
      ["Reconcile material at site with store register", ctx.crewIds[7] ?? ctx.site, "PENDING", "LOW", 6],
      ["Safety audit and toolbox talk", ctx.site, "COMPLETED", "MEDIUM", -3 - pi],
      ["Follow up client payment against last RA bill", ctx.acc, p.health === "AT_RISK" ? "STUCK" : "IN_PROGRESS", "HIGH", 1],
    ];
    if (p.status !== "COMPLETED") {
      for (const [title, assignee, status, priority, due] of taskSpecs) {
        if (!assignee) continue;
        const t = await attempt(`task ${title}`, () => createTask({ title, projectId: pid, assigneeId: assignee, status, priority, dueDate: day(due) }));
        if (t) track.tasks.push((t as { id: number }).id);
      }
    }

    // Files: the folders every site keeps, with a document in each of the first two.
    const folders = ["Drawings", "Work Orders & Agreements", "RA Bills", "Site Photos", "Test Reports"];
    for (const [fi, name] of folders.entries()) {
      const folder = await attempt(`folder ${name}`, () => createFolder(pid, name, null));
      const folderId = (folder as { id?: number } | null)?.id;
      if (folderId && fi < 3) {
        const text = `${name} — ${p.name}\n\nSample document for the demo.\nClient: ${p.customerName ?? ""}\nGenerated: ${day(0)}\n`;
        const fileName = ["Architectural layout – Rev 2.txt", "Work order – signed copy.txt", "RA Bill 1 – abstract.txt"][fi];
        await attempt(`file ${fileName}`, () => uploadFile(new File([text], fileName, { type: "text/plain" }), { projectId: pid, parentId: folderId }));
      }
    }
    await checkpoint();
  }

  await loadCompanyWide(ctx, projects, parties, items, staff);
  await checkpoint();
  await loadTopUps(ctx, projects, parties, items, staff);
  await checkpoint();
  return [...errors];
}

// ---- Company-wide screens ----

async function loadCompanyWide(ctx: ExtraContext, projects: ProjectResponse[], parties: Party[], items: Item[], staff: number[]) {
  const { onStep } = ctx;
  const party = (name: string) => parties.find((p) => p.name.startsWith(name));
  const item = (name: string) => items.find((i) => i.name.startsWith(name));
  const live = projects.filter((p) => p.status === "ONGOING");

  // Central store with stock, issues and a low-stock line.
  onStep("Stocking the central store");
  const existing = (await attempt("warehouses", () => getWarehouses())) ?? [];
  let central = existing.find((w) => w.kind === ("CENTRAL" as typeof w.kind) || /central/i.test(w.name));
  if (!central) {
    central = (await attempt("central store", () => createWarehouse({ code: "CEN", name: "Central Store – Head Office", kind: "CENTRAL" as Parameters<typeof createWarehouse>[0]["kind"], projectId: null, address: "Plot 14, Changodar Industrial Estate, Ahmedabad", inChargeUserId: ctx.crewIds[7] ?? null, isActive: true }))) ?? undefined;
  }
  if (central) {
    const wid = central.id;
    const stock: [string, number, number, number, string][] = [
      ["OPC 53", 900, 620, 200, "Ambuja Cement"],
      ["PPC Cement", 500, 180, 150, "Ambuja Cement"],
      ["TMT Bar Fe 500D 8mm", 9000, 5200, 2000, "Shree Steel"],
      ["TMT Bar Fe 500D 12mm", 14000, 12600, 3000, "Shree Steel"],
      ["Binding Wire", 600, 310, 100, "Shree Steel"],
      ["CPVC Pipe", 2400, 900, 400, "Krishna Hardware"],
      ["Electrical Wire", 160, 70, 30, "Krishna Hardware"],
      ["Vitrified Tile", 1800, 400, 300, "Royal Tiles"],
      ["Wall Putty", 260, 90, 60, "Royal Tiles"],
      ["Acrylic Emulsion", 80, 22, 15, "Royal Tiles"],
      ["Shuttering Plywood", 700, 180, 120, "Krishna Hardware"],
      ["Safety Helmet", 150, 96, 40, "Krishna Hardware"],
      ["Diesel", 3000, 2850, 500, "Bharat Petroleum"],
    ];
    for (const [si, [name, inQty, outQty, reorder, vendorName]] of stock.entries()) {
      const it = item(name);
      if (!it) continue;
      const base = { warehouseId: wid, itemId: it.id, rate: it.purchasePrice ?? 0, target: null, projectId: null, partyId: null, issuedToUserId: null, sourceDocNo: null, requestId: null, note: null };
      await attempt(`store in ${name}`, () => recordMovement({ ...base, kind: "RECEIPT" as Parameters<typeof recordMovement>[0]["kind"], quantity: inQty, movedOn: day(-60 + si), partyId: party(vendorName)?.id ?? null, sourceDocNo: `GRN/${1200 + si}`, note: "Opening purchase for the season" }));
      const to = live[si % Math.max(1, live.length)];
      await attempt(`store out ${name}`, () => recordMovement({ ...base, kind: "ISSUE" as Parameters<typeof recordMovement>[0]["kind"], quantity: outQty, movedOn: day(-30 + si), target: "PROJECT" as never, projectId: to?.id ?? null, note: `Issued to ${to?.name ?? "site"}` }));
      await attempt(`reorder ${name}`, () => saveStockSetting({ warehouseId: wid, itemId: it.id, reorderLevel: reorder, binLocation: `Rack ${String.fromCharCode(65 + (si % 5))}-${(si % 4) + 1}` }));
    }
  }

  // Work orders to subcontractors, with measured progress and a running bill.
  onStep("Raising work orders");
  const woSpecs: [string, string, number, [string, string, number, number, number][]][] = [
    ["Shuttering and centering – slabs", "Shakti Shuttering", 0, [["Slab shuttering incl. props", "Sqm", 4200, 185, 60], ["Column and beam shuttering", "Sqm", 2600, 210, 75]]],
    ["Labour for brickwork and plaster", "Mahadev Labour", 0, [["Brick masonry labour", "Cum", 900, 1150, 40], ["Internal plaster labour", "Sqm", 14000, 95, 15]]],
    ["Plumbing and sanitary – labour with material", "Perfect Plumbing", 0, [["Plumbing per flat", "Nos", 56, 38500, 10]]],
    ["Trench excavation by machine", "Sai Earthmovers", 1, [["Excavation by excavator", "Cum", 12000, 145, 80], ["Carting surplus earth", "Cum", 5200, 110, 70]]],
    ["MS railing and staircase fabrication", "Bluestar Fabricators", 2, [["MS staircase railing", "Rmt", 420, 1850, 0], ["Basement ramp grating", "Sqm", 160, 3200, 0]]],
    ["Basement excavation and shoring", "Sai Earthmovers", 2, [["Mass excavation", "Cum", 14500, 165, 90], ["Shoring with soldier piles", "Rmt", 240, 6800, 100]]],
  ];
  for (const [wi, [title, vendorName, projIdx, woItems]] of woSpecs.entries()) {
    const vendor = party(vendorName);
    const proj = projects[projIdx];
    if (!vendor || !proj) continue;
    const wo = await attempt(`work order ${title}`, () =>
      createWorkOrder({
        title,
        projectId: proj.id,
        vendorPartyId: vendor.id,
        status: ["In Progress", "In Progress", "Approved", "In Progress", "Draft", "Completed"][wi] as never,
        woDate: day(-70 + wi * 9),
        startDate: day(-65 + wi * 9),
        endDate: day(40 + wi * 12),
        taxPercent: 18,
        terms: "Running bills fortnightly on joint measurement. 5% retention, released after defect liability.",
        notes: "Rates firm for the duration of the work.",
        items: woItems.map(([itemName, unit, quantity, rate, progressPercent]) => ({ itemName, unit, quantity, rate, progressPercent })),
      }),
    );
    if (!wo) continue;
    for (const [ii, it] of (wo.items ?? []).entries()) {
      const pct = woItems[ii]?.[4] ?? 0;
      if (pct > 0) await attempt("wo progress", () => setItemProgress(wo.id, it.id, pct));
    }
    const done = woItems.reduce((s, [, , q, r, pct]) => s + (q * r * pct) / 100, 0);
    if (done > 0) {
      await attempt("subcon bill", () => saveSubconBill(wo.id, { billNo: `RB-1/${wi + 1}`, billDate: day(-25 + wi), amount: Math.round(done * 0.55), retention: Math.round(done * 0.55 * 0.05), note: "First running bill" }));
      await attempt("subcon bill", () => saveSubconBill(wo.id, { billNo: `RB-2/${wi + 1}`, billDate: day(-8 + wi), amount: Math.round(done * 0.35), retention: Math.round(done * 0.35 * 0.05), note: "Second running bill" }));
    }
  }

  // Tools out with workers (Checkouts), and store requests in every state.
  if (central) {
    const wid = central.id;
    const out: [string, number, number][] = [["Safety Helmet", 12, 3], ["Shuttering Plywood", 40, 4], ["Electrical Wire", 6, 6], ["Safety Helmet", 8, 5]];
    for (const [oi, [name, qty, who]] of out.entries()) {
      const it = item(name);
      const uid = staff[who];
      if (!it || !uid) continue;
      await attempt(`checkout ${name}`, () => recordMovement({ warehouseId: wid, itemId: it.id, kind: "ISSUE" as never, quantity: qty, rate: it.purchasePrice ?? 0, movedOn: day(-14 + oi * 2), target: "WORKER" as never, projectId: live[oi % Math.max(1, live.length)]?.id ?? null, partyId: null, issuedToUserId: uid, sourceDocNo: null, requestId: null, note: "Returnable – issued against signature" }));
    }
    const reqs: [string[], number[], "APPROVE" | "REJECT" | null, string][] = [
      [["OPC 53", "Binding Wire"], [200, 60], "APPROVE", "For 6th floor slab"],
      [["CPVC Pipe", "Electrical Wire"], [300, 12], null, "Plumbing and wiring for flats 501–508"],
      [["Vitrified Tile"], [450], null, "Sample flat flooring"],
      [["Acrylic Emulsion", "Wall Putty"], [10, 40], "REJECT", "Painting – not yet due as per programme"],
      [["Diesel"], [600], "APPROVE", "Excavator and DG set for the week"],
    ];
    for (const [ri, [names, qtys, decision, note]] of reqs.entries()) {
      const ls = names.map((n, i) => ({ it: item(n), q: qtys[i] })).filter((x) => x.it).map((x) => ({ itemId: x.it!.id, quantity: x.q }));
      if (!ls.length) continue;
      const r = await attempt(`store request ${ri + 1}`, () => createRequest({ warehouseId: wid, projectId: live[ri % Math.max(1, live.length)]?.id ?? null, neededBy: day(2 + ri), note, lines: ls }));
      if (r && decision) await attempt("decide request", () => decideRequest(r.id, decision, decision === "REJECT" ? "Raise again next month" : "Approved"));
    }
  }

  // Assets — the returnable kit a contractor loses track of.
  onStep("Adding assets and equipment");
  const typeIds: Record<string, number | undefined> = {};
  for (const name of ["Scaffolding", "Shuttering Material", "Power Tools", "Survey Instruments", "Site Office"]) {
    const t = await attempt(`asset type ${name}`, () => createAssetType(name));
    typeIds[name] = (t as { id?: number } | null)?.id;
  }
  const assetSpecs: [string, string, number, number, number][] = [
    ["Cuplock Scaffolding Set (2.5 m)", "Scaffolding", 1850, 600, 380],
    ["MS Props Adjustable 3 m", "Shuttering Material", 780, 1400, 900],
    ["Steel Shuttering Plate 600×1200", "Shuttering Material", 1450, 900, 520],
    ["Concrete Needle Vibrator", "Power Tools", 14500, 12, 7],
    ["Bar Bending Machine", "Power Tools", 96000, 4, 3],
    ["Bar Cutting Machine", "Power Tools", 82000, 4, 3],
    ["Hilti Rotary Hammer Drill", "Power Tools", 28500, 10, 6],
    ["Total Station – Leica", "Survey Instruments", 485000, 2, 2],
    ["Auto Level with Staff", "Survey Instruments", 18500, 6, 4],
    ["Portable Site Cabin 20 ft", "Site Office", 165000, 5, 4],
    ["Water Tank 5000 L", "Site Office", 28000, 8, 5],
  ];
  for (const [ai, [name, type, unitRate, totalQty, outQty]] of assetSpecs.entries()) {
    const a = await attempt(`asset ${name}`, () => createAsset({ codePrefix: "AST", codeNumber: 101 + ai, name, typeId: typeIds[type], unitRate, totalQty, description: `${type} – company owned`, active: true } as never));
    const aid = (a as { id?: number } | null)?.id;
    if (!aid) continue;
    const half = Math.ceil(outQty * 0.6);
    for (const [k, qty] of [half, outQty - half].entries()) {
      const proj = live[(ai + k) % Math.max(1, live.length)];
      const holder = staff[(ai + k) % Math.max(1, staff.length)];
      if (!proj || !holder || qty <= 0) continue;
      await attempt(`assign ${name}`, () => assignAsset(aid, { projectId: proj.id, holderKind: "USER", holderUserId: holder, qty, at: day(-50 + ai * 3 + k * 9), note: "Issued for site use" } as never));
    }
  }

  // Equipment — owned and hired, deployed to sites with daily usage and diesel.
  const eqSpecs: [string, string, "OWNED" | "RENTED", "hours" | "km", string | null, number][] = [
    ["JCB 3DX Backhoe Loader", "EQ-JCB-01", "OWNED", "hours", null, 0],
    ["Tata Hitachi EX-200 Excavator", "EQ-EXC-02", "RENTED", "hours", "Sai Earthmovers", 1850],
    ["Transit Mixer 6 Cum", "EQ-TM-03", "RENTED", "km", "UltraMix RMC", 3200],
    ["Tower Crane 5 T", "EQ-TC-04", "RENTED", "hours", "Bluestar Fabricators", 185000],
    ["Tipper Truck 10-wheeler", "EQ-TIP-05", "OWNED", "km", null, 0],
    ["Vibratory Road Roller 10 T", "EQ-RR-06", "RENTED", "hours", "Sai Earthmovers", 1400],
    ["DG Set 125 kVA", "EQ-DG-07", "OWNED", "hours", null, 0],
    ["Concrete Pump – Schwing", "EQ-CP-08", "RENTED", "hours", "UltraMix RMC", 2600],
  ];
  for (const [ei, [name, code, ownership, unit, vendorName, rent]] of eqSpecs.entries()) {
    const vendor = vendorName ? party(vendorName) : undefined;
    const eq = await attempt(`equipment ${name}`, () => createEquipment({ name, code, ownership, unit, fuel: "Diesel", vendorPartyId: vendor?.id ?? null, notes: ownership === "OWNED" ? "Company owned" : "On hire", active: true } as never));
    const eid = (eq as { id?: number } | null)?.id;
    const proj = live[ei % Math.max(1, live.length)];
    if (!eid || !proj) continue;
    await attempt(`deploy ${name}`, () => deployEquipment(eid, { projectId: proj.id, vendorPartyId: vendor?.id ?? null, rentAmount: rent || null, rentType: RENT_TYPE(rent, unit), startedOn: day(-40 + ei * 2), active: true } as never));
    for (let d = 12; d >= 1; d--) {
      const date = new Date();
      date.setDate(date.getDate() - d);
      if (date.getDay() === 0) continue;
      const hours = 5 + ((d * 3 + ei) % 5);
      await attempt(`usage ${name}`, () =>
        logUsage(eid, { projectId: proj.id, usedOn: iso(date), startAt: `${iso(date)}T08:30`, stopAt: `${iso(date)}T${String(8 + hours).padStart(2, "0")}:30`, usedHours: unit === "hours" ? hours : null, distance: unit === "km" ? 40 + ((d * 17 + ei * 5) % 60) : null, trips: unit === "km" ? 3 + (d % 4) : null, fuelQty: Math.round(hours * (6 + (ei % 4))), note: d % 5 === 0 ? "Breakdown for 1 hour – hose replaced" : null } as never),
      );
    }
  }

  // Payroll: staff loans, expense claims, a notice to everyone.
  onStep("Adding loans, claims and notices");
  const thisMonth = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;
  const loanSpecs: [number, string, number, number][] = [[3, "Salary advance – family function", 40000, 8], [5, "Medical advance", 25000, 5], [8, "Festival advance", 15000, 3], [1, "Two-wheeler loan", 90000, 18]];
  for (const [who, name, principal, tenure] of loanSpecs) {
    const uid = staff[who];
    if (!uid) continue;
    const emi = Math.round(principal / tenure);
    await attempt(`staff loan ${name}`, () => createLoanApi({ userId: uid, name, description: "Recovered from salary every month", principal, tenureMonths: tenure, annualRate: 0, interestType: "FLAT", disbursementDate: day(-35), startMonth: thisMonth, emi, outstanding: principal } as never));
  }
  const claims: [number, string, number, number, "APPROVE" | "PAY" | "REJECT" | null][] = [
    [1, "Travel – site visit", 2850, -4, "APPROVE"],
    [1, "Fuel", 1900, -9, "PAY"],
    [0, "Client meeting – lunch", 3400, -6, null],
    [3, "Local purchase – nails and binding wire", 1250, -3, null],
    [2, "Courier and stationery", 680, -11, "PAY"],
    [7, "Mobile recharge", 599, -15, "REJECT"],
  ];
  for (const [who, expenseType, amount, when, action] of claims) {
    const uid = staff[who];
    if (!uid) continue;
    const r = await attempt(`claim ${expenseType}`, () => createReimbursementApi({ userId: uid, expenseType, expenseDate: day(when), requestedAmount: amount } as never));
    const rid = (r as { id?: number } | null)?.id;
    if (rid && action) {
      if (action === "PAY") await attempt("approve claim", () => decideReimbursementApi(rid, { action: "APPROVE", approvedAmount: amount } as never));
      await attempt("decide claim", () => decideReimbursementApi(rid, { action, approvedAmount: amount } as never));
    }
  }
  await attempt("broadcast", () => sendBroadcast({ title: "Safety week from Monday", message: "Helmets and safety shoes are compulsory at every site from Monday. Site engineers to hold a toolbox talk each morning.", all: true } as never));
  await attempt("broadcast", () => sendBroadcast({ title: "Salary credited", message: "Last month's salary has been credited. Payslips are available in the app under My Payslips.", all: true } as never));

  // Leave requests — a request is always filed by the person asking, so sign in as each demo
  // login for one call (their token never touches this browser's session).
  await attempt("leave requests", async () => {
    const { API_BASE_URL, login, allLeave, decideLeave, getLeavePolicies } = await import("./api");
    const { DEMO_LOGINS, DEMO_PASSWORD } = await import("./demoSeed");
    const policies = (await getLeavePolicies()) as unknown as { leaveTypes?: { name: string }[]; types?: { name: string }[] }[];
    const names = policies.flatMap((p) => (p.leaveTypes ?? p.types ?? []).map((t) => t.name));
    const typeName = (i: number) => names[i % Math.max(1, names.length)] ?? "Casual Leave";
    const asks: [number, number, number, string, boolean][] = [
      [0, 6, 7, "Family function out of station", false],
      [1, 3, 3, "Personal work at bank", true],
      [2, 10, 12, "Sister's wedding", false],
      [1, -9, -8, "Fever – doctor advised rest", false],
      [2, -15, -15, "Child's school admission", true],
    ];
    for (const [who, from, to, reason, half] of asks) {
      const l = DEMO_LOGINS[who];
      const auth = await login(l.email, DEMO_PASSWORD);
      const res = await fetch(`${API_BASE_URL}/api/v1/payroll/leave/apply`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.accessToken}`, "X-Company-Id": "1" },
        body: JSON.stringify({ leaveTypeName: typeName(who + (from < 0 ? 1 : 0)), fromDate: day(from), toDate: day(to), reason, halfDay: half && from === to, halfSession: 1 }),
      });
      if (!res.ok) throw new Error(`apply leave ${res.status}: ${(await res.text()).slice(0, 160)}`);
    }
    const all = await allLeave();
    for (const [i, r] of all.entries()) {
      if (i % 3 === 0) continue; // leave some waiting, for the approvals screen
      await decideLeave((r as { id: number }).id, { action: i % 3 === 1 ? "APPROVE" : "REJECT", note: i % 3 === 1 ? "Approved" : "Site handover that week – please reschedule" }).catch(() => undefined);
    }
  });

  // Checklists and recurring tasks.
  const routines: ["DAILY" | "WEEKLY" | "MONTHLY", string, number | undefined][] = [
    ["DAILY", "Upload site progress photos", ctx.site],
    ["DAILY", "Update labour attendance by 10 am", ctx.site],
    ["DAILY", "Check cement and steel stock at site", ctx.crewIds[7] ?? ctx.site],
    ["WEEKLY", "Review receivables and send payment reminders", ctx.acc],
    ["WEEKLY", "Site coordination meeting with client", ctx.pm],
    ["MONTHLY", "File GST returns (GSTR-1 and 3B)", ctx.acc],
    ["MONTHLY", "PF and ESIC payment", ctx.acc],
    ["MONTHLY", "Equipment servicing check", ctx.pm],
  ];
  for (const [period, name, assigneeId] of routines) {
    if (!assigneeId) continue;
    const r = await attempt(`routine ${name}`, () => createRoutine({ period, name, assigneeId, note: null } as never));
    const rid = (r as { id?: number } | null)?.id;
    if (rid && period === "DAILY") for (const back of [1, 2, 3]) await attempt("tick", () => toggleRoutineTick(rid as never, day(-back)));
  }
  const recurring: [string, number | undefined, "WEEKLY" | "MONTHLY"][] = [["Submit weekly progress report to client", ctx.pm, "WEEKLY"], ["Monthly stock audit at central store", ctx.crewIds[7] ?? ctx.pm, "MONTHLY"], ["Vendor ledger reconciliation", ctx.acc, "MONTHLY"]];
  for (const [title, assignee, rule] of recurring) {
    if (!assignee) continue;
    const t = await attempt(`recurring ${title}`, () => createTask({ title, assigneeId: assignee, status: "PENDING", priority: "MEDIUM", dueDate: day(rule === "WEEKLY" ? 3 : 12), recurrenceRule: rule } as never));
    if (t) ctx.track.tasks.push((t as { id: number }).id);
  }

  // Tender letters, and a personal to-do list for whoever is presenting.
  const letters: [number, string, string, string, "RECEIVED" | "SENT"][] = [
    [-12, "RB/TND/2291", "Pre-bid clarification – revised BOQ quantities for SH-17 widening", "Email", "RECEIVED"],
    [-9, "OUT/2026/118", "Request for extension of bid submission date by 7 days", "Email", "SENT"],
    [-6, "WSB/EE/4471", "Corrigendum No. 2 – change in EMD and eligibility criteria", "WhatsApp", "RECEIVED"],
    [-3, "OUT/2026/124", "Submission of hard copy and original EMD instrument", "By Hand", "SENT"],
    [-1, "UDA/WO/0932", "Letter of Acceptance – storm water drainage Zone 4", "Email", "RECEIVED"],
  ];
  for (const [when, referenceNo, description, receivedThrough, direction] of letters) {
    await attempt(`letter ${referenceNo}`, () => createLetter({ letterDate: day(when), referenceNo, description, receivedThrough, notes: null, tenderRef: null, direction } as never));
  }
  const todos: [string, "TODO" | "DOING" | "DONE", "HIGH" | "MEDIUM" | "LOW", number][] = [
    ["Call Municipal Corporation about pending RA bill", "TODO", "HIGH", 0],
    ["Approve cement and steel purchase order", "DOING", "HIGH", 1],
    ["Review tender documents for SH-17 widening", "TODO", "MEDIUM", 3],
    ["Sign subcontractor running bills", "TODO", "MEDIUM", 2],
    ["Renew labour licence – Sunrise site", "DONE", "LOW", -2],
  ];
  for (const [title, status, priority, due] of todos) await attempt(`todo ${title}`, () => createTodo({ title, status, priority, dueDate: day(due) } as never));

  // The other document types Vyapar prints.
  const sunrise = projects.find((p) => p.name.startsWith("Sunrise"));
  const cSunrise = party("Sunrise Developers");
  const cShreeji = party("Shreeji Infra");
  const mkLine = (name: string, quantity: number, useSale = true) => {
    const it = item(name);
    return it ? { itemId: it.id, itemName: it.name, unit: it.unit, quantity, rate: (useSale ? it.salePrice : it.purchasePrice) ?? 0, taxPercent: it.taxPercent ?? 18 } : null;
  };
  const docs: [InvoiceInput["docType"], Party | undefined, number, ReturnType<typeof mkLine>[]][] = [
    ["PROFORMA", cSunrise, -16, [mkLine("Vitrified Tile", 320), mkLine("Wall Putty", 60)]],
    ["PROFORMA", cShreeji, -7, [mkLine("AAC Block", 3000)]],
    ["SALE_ORDER", cSunrise, -11, [mkLine("Ready Mix Concrete M25", 120)]],
    ["SALE_ORDER", cShreeji, -4, [mkLine("TMT Bar Fe 500D 16mm", 4500)]],
    ["DELIVERY_CHALLAN", cSunrise, -8, [mkLine("Shuttering Plywood", 120), mkLine("Safety Helmet", 25)]],
    ["DELIVERY_CHALLAN", cShreeji, -2, [mkLine("OPC 53", 300)]],
    ["SALE_RETURN", cSunrise, -5, [mkLine("Vitrified Tile", 18)]],
    ["PURCHASE_RETURN", party("Royal Tiles"), -6, [mkLine("Vitrified Tile", 40, false)]],
  ];
  for (const [docType, pty, when, ls] of docs) {
    const clean = ls.filter((l): l is NonNullable<typeof l> => !!l);
    if (!pty || !clean.length) continue;
    const inv = await attempt(`${docType}`, () => createInvoice({ docType, partyId: pty.id, projectId: sunrise?.id ?? null, invoiceDate: day(when), stateOfSupply: "Gujarat", lines: clean }));
    if (inv) ctx.track.invoices.push(inv.id);
  }
}

const RENT_TYPE = (rent: number, unit: string) => (rent > 50000 ? "MONTHLY" : unit === "km" ? "PER_KM" : "HOURLY");

// ---- Top-ups: the screens that only fill when someone else raised the record ----

async function loadTopUps(ctx: ExtraContext, projects: ProjectResponse[], parties: Party[], items: Item[], staff: number[]) {
  const { onStep } = ctx;
  const party = (name: string) => parties.find((p) => p.name.startsWith(name));
  const item = (name: string) => items.find((i) => i.name.startsWith(name));
  const proj = (name: string) => projects.find((p) => p.name.startsWith(name));
  const api = await import("./api");
  const { DEMO_LOGINS, DEMO_PASSWORD } = await import("./demoSeed");
  /** One call made as a demo login, without touching this browser's own session. */
  const as = async (who: number, path: string, body: unknown) => {
    const auth = await api.login(DEMO_LOGINS[who].email, DEMO_PASSWORD);
    const res = await fetch(`${api.API_BASE_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.accessToken}`, "X-Company-Id": "1" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${path} ${res.status}: ${(await res.text()).slice(0, 160)}`);
    return res.json().catch(() => null);
  };

  onStep("Filling approvals, tender trackers and salary payments");
  const me = await attempt("me", () => api.getCurrentUser());
  const myId = (me as { id?: number } | null)?.id;
  const roles = (await attempt("roles", () => api.getRoles())) ?? [];
  const superRole = roles.find((r) => r.isSystem) ?? roles[0];

  // The presenter's own task list.
  if (myId) {
    const mine: [string, string, TaskStatusApi, TaskPriorityApi, number][] = [
      ["Review and approve RA Bill 6 before submission", "Ring Road", "PENDING", "HIGH", 1],
      ["Finalise steel vendor from quotation comparison", "Sunrise", "IN_PROGRESS", "HIGH", 2],
      ["Site visit – Shreeji Commercial basement", "Shreeji", "PENDING", "MEDIUM", 4],
      ["Meeting with client on extra items", "Sunrise", "PENDING", "MEDIUM", 3],
      ["Decide on restart plan for SH-41", "SH-41", "STUCK", "HIGH", -1],
      ["Sign-off on last month's payroll", "Sunrise", "COMPLETED", "MEDIUM", -4],
    ];
    for (const [title, pn, status, priority, due] of mine) {
      const t = await attempt(`my task ${title}`, () => createTask({ title, projectId: proj(pn)?.id, assigneeId: myId, status, priority, dueDate: day(due) }));
      if (t) ctx.track.tasks.push((t as { id: number }).id);
    }
  }

  // Approvals: publish simple one-step chains, then have the accountant raise things for the owner.
  if (superRole) {
    for (const et of ["PURCHASE_ORDER", "SITE_EXPENSE", "LEAVE_APPLICATION"]) {
      await attempt(`chain ${et}`, () => api.saveApprovalChain(et, { mode: "EXPLICIT", published: true, skipEmpty: true, levels: [{ roleIds: [superRole.id], scope: "ANY" }] } as never));
    }
    const pl = (name: string, quantity: number) => {
      const it = item(name);
      return it ? [{ itemId: it.id, itemName: it.name, unit: it.unit, quantity, rate: it.purchasePrice ?? 0, taxPercent: it.taxPercent ?? 18 }] : [];
    };
    const raised: Record<string, unknown>[] = [
      { docType: "PURCHASE_ORDER", sourceModule: "PROCUREMENT", partyId: party("UltraMix")?.id, projectId: proj("Sunrise")?.id, invoiceDate: day(0), dueDate: day(5), stateOfSupply: "Gujarat", notes: "RMC for 6th floor slab", lines: pl("Ready Mix Concrete M25", 180) },
      { docType: "PURCHASE_ORDER", sourceModule: "PROCUREMENT", partyId: party("Jindal Pipes")?.id, projectId: proj("Ring Road")?.id, invoiceDate: day(0), dueDate: day(7), stateOfSupply: "Gujarat", notes: "Balance pipes for chainage 3–5 km", lines: [...pl("DI Pipe K7 400mm", 700), ...pl("DI Pipe K7 300mm", 350)] },
      { docType: "PURCHASE_ORDER", sourceModule: "PROCUREMENT", partyId: party("Royal Tiles")?.id, projectId: proj("Sunrise")?.id, invoiceDate: day(-1), dueDate: day(10), stateOfSupply: "Gujarat", notes: "Flooring for sample flat and 1st floor", lines: pl("Vitrified Tile", 900) },
      { docType: "EXPENSE", partyId: null, projectId: proj("Shreeji")?.id, invoiceDate: day(0), notes: "Machinery hire", description: "Dewatering pump hire – 10 days", lines: [{ itemId: null, itemName: "Machinery hire", quantity: 1, rate: 38000, taxPercent: 0 }] },
      { docType: "EXPENSE", partyId: null, projectId: proj("Ring Road")?.id, invoiceDate: day(-1), notes: "Transport", description: "Trailer for pipe shifting", lines: [{ itemId: null, itemName: "Transport", quantity: 1, rate: 22500, taxPercent: 0 }] },
    ];
    for (const body of raised) {
      const inv = await attempt(`raised ${body.docType}`, () => as(2, "/api/v1/vyapar/invoices", body));
      const id = (inv as { id?: number } | null)?.id;
      if (id) ctx.track.invoices.push(id);
    }
    // Orders raised before the chain existed are drafts: send them up, then decide most of them so
    // the list shows approved (PDF available), rejected and still-waiting orders.
    await attempt("publish purchase orders", async () => {
      const { getInvoices } = await import("./vyaparApi");
      const pos = (await getInvoices("PURCHASE_ORDER")).sort((a, b) => a.id - b.id);
      let n = 0;
      for (const po of pos) {
        const st = await api.resubmitApproval("PURCHASE_ORDER", po.id).catch(() => null);
        if (!st) continue;
        if (n < 8) await api.decideApproval("PURCHASE_ORDER", po.id, n === 6 ? "REJECT" : "APPROVE", n === 6 ? "Rate higher than last purchase – renegotiate" : "Approved").catch(() => undefined);
        n++;
      }
    });

    // Two fresh leave requests that now land in "Needs my approval".
    await attempt("leave for approval", () => as(1, "/api/v1/payroll/leave/apply", { leaveTypeName: "Casual Leave", fromDate: day(8), toDate: day(9), reason: "Village visit for festival" }));
    await attempt("leave for approval", () => as(2, "/api/v1/payroll/leave/apply", { leaveTypeName: "Sick Leave", fromDate: day(1), toDate: day(1), reason: "Dental appointment" }));
  }

  // Tender trackers: status, documents, hard copies, and the make list.
  const { listTenders, createMilestoneApi, createDocumentApi, createHardcopyApi, createMaterialApi } = await import("./tenderApi");
  const tenders = (await attempt("tenders", () => listTenders() as Promise<unknown>)) as { content?: { tenderId?: string; nameOfWork?: string; stage?: string }[] } | { tenderId?: string; nameOfWork?: string; stage?: string }[] | null;
  const tlist = (Array.isArray(tenders) ? tenders : (tenders?.content ?? [])) as { tenderId?: string; nameOfWork?: string; stage?: string }[];
  const stepKeys = ["analysis", "fee", "emd", "applied", "techBid", "priceBid", "loa", "security", "additionalSecurity", "agreement", "workOrder"];
  const docKeys = ["competitiveReport", "letterOfAcceptance", "securityDeposit", "stampDutyAgreement", "workOrder", "generalCorrespondence", "finalBill", "form3a"];
  for (const [ti, t] of tlist.filter((x) => x.stage === "APPLIED" || x.stage === "WON").entries()) {
    const reached = t.stage === "WON" ? 7 + (ti % 5) : 4 + (ti % 2);
    const steps = Object.fromEntries(stepKeys.map((k, i) => [k, i < reached]));
    await attempt("tracker row", () => createMilestoneApi({ tenderId: t.tenderId ?? "", nameOfWork: t.nameOfWork ?? null, workStartDate: t.stage === "WON" ? day(-90 + ti * 11) : null, progress: t.stage === "WON" ? "Work in progress" : "Awaiting price bid", ...steps }));
    if (t.stage === "WON") {
      const pairs = Object.fromEntries(docKeys.map((k, i) => [k, { soft: i < 5 + (ti % 3), hard: i < 3 + (ti % 3) }]));
      await attempt("document row", () => createDocumentApi({ tenderId: t.tenderId ?? "", nameOfWork: t.nameOfWork ?? null, progress: "Running", raBills: [{ soft: true, hard: true }, { soft: true, hard: ti % 2 === 0 }, { soft: ti % 2 === 0, hard: false }], ...pairs }));
    }
    await attempt("hardcopy row", () => createHardcopyApi({ tenderId: t.tenderId ?? null, date: day(-30 + ti * 3), nameOfWork: t.nameOfWork ?? null, documentList: "Technical bid, EMD instrument, affidavit, experience certificates", packedBy: "Neha Shah", dispatchBy: ti % 2 ? "Speed Post" : "By hand", trackingNo: ti % 2 ? `EG${48211000 + ti * 731}IN` : null, arrived: ti % 4 === 3 ? "NOT ARRIVED" : "ARRIVED", arrivedDate: ti % 4 === 3 ? null : day(-27 + ti * 3), remarks: ti % 4 === 3 ? "Follow up with post office" : null }));
  }
  const makes: [string, string, string, string, string][] = [
    ["Jindal Saw Ltd", "DI Pipes", "Jindal", "Mundra", "9898120045"],
    ["Electrosteel Castings", "DI Pipes and Specials", "Electrosteel", "Kolkata", "9830011223"],
    ["Kirloskar Brothers", "Pumps and Valves", "Kirloskar", "Pune", "9822044556"],
    ["Ambuja Cements", "Cement", "Ambuja", "Ahmedabad", "9898011122"],
    ["Tata Steel", "TMT Bars", "Tata Tiscon", "Ahmedabad", "9898033344"],
    ["Finolex Industries", "PVC / CPVC Pipes", "Finolex", "Pune", "9822077889"],
    ["Polycab India", "Cables and Wires", "Polycab", "Halol", "9898066778"],
    ["Asian Paints", "Paints and Waterproofing", "Asian Paints", "Ankleshwar", "9898099001"],
  ];
  for (const [p, manufacturerType, make, location, contact] of makes) {
    await attempt(`make ${p}`, () => createMaterialApi({ party: p, manufacturerType, make, location, contact, email: `sales@${make.toLowerCase().replace(/[^a-z]/g, "")}.example` }));
  }

  // Salary payments for last month, plus a few advances and a bonus this month.
  const prev = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1);
  const prevMonth = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`;
  const curMonth = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;
  const ctcs = [65000, 42000, 38000, 28000, 18000, 18000, 17000, 20000, 13000, 13000, 22000];
  for (const [i, uid] of staff.entries()) {
    await attempt("salary payment", () => api.addPaymentApi({ userId: uid, month: prevMonth, category: "SALARY", mode: i < 4 ? "BANK" : i % 2 ? "UPI" : "CASH", amount: Math.round((ctcs[i] ?? 15000) * 0.9), recordDate: day(-Math.min(20, new Date().getDate() + 1)), description: `Salary for ${prevMonth}`, bankAccountId: i < 4 ? ctx.bankId : null }));
    await attempt("salary payment", () => api.addPaymentApi({ userId: uid, month: curMonth, category: "SALARY", mode: i < 4 ? "BANK" : "CASH", amount: Math.round((ctcs[i] ?? 15000) * 0.88), recordDate: day(-Math.min(3, Math.max(0, new Date().getDate() - 1))), description: `Salary for ${prevMonth}, paid this month`, bankAccountId: i < 4 ? ctx.bankId : null }));
  }
  const extras: [number, "ADVANCE" | "BONUS" | "GENERAL" | "ADJUSTMENT", number, string][] = [[4, "ADVANCE", 5000, "Advance against salary"], [8, "ADVANCE", 3000, "Advance – medical"], [3, "BONUS", 7500, "Festival bonus"], [1, "BONUS", 10000, "Performance bonus – slab cycle achieved"], [6, "GENERAL", 1200, "Travel allowance"], [9, "ADJUSTMENT", 800, "Overtime correction"]];
  for (const [who, category, amount, description] of extras) {
    const uid = staff[who];
    if (uid) await attempt(`payment ${category}`, () => api.addPaymentApi({ userId: uid, month: curMonth, category, mode: "CASH", amount, recordDate: day(-Math.min(2, Math.max(0, new Date().getDate() - 1))), description }));
  }
}
