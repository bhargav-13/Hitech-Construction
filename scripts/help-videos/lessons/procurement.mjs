/** Procurement — buying material and hiring contractors. Labels from work/pagemap.json. */
const moduleLabel = "Procurement";
const topicKey = "procurement";

export default [
  {
    slug: "rfq-compare",
    topicKey, moduleLabel, kicker: "Procurement · Sourcing",
    title: "Ask suppliers for quotes and pick the best",
    subtitle: "Build an RFQ, enter quotes, and compare them side by side",
    covers: ["/procurement", "/procurement/rfq", "/procurement/rfq/build", "/procurement/compare"],
    scenes: [
      { url: "/procurement", chapter: "Procurement dashboard", say: "Procurement is where material is bought and contractors are hired, from asking for prices to paying the bill. The dashboard shows what is open at each step.", do: [{ scroll: 300 }] },
      { url: "/procurement/rfq", chapter: "RFQ list", say: "An RFQ, a request for quotation, asks several suppliers for their price on the same list of material. The RFQ list shows each one's status: sent, responses in, or awarded.", do: [{ show: "Search RFQ no., title, item" }, { show: "Enter quote" }] },
      { url: "/procurement/rfq/build", chapter: "Build an RFQ", say: "A new RFQ needs a title, the project, the material list and the suppliers to ask. Scan indent with AI reads a handwritten or printed indent into the material list. Save and Send Email sends it to every supplier.", do: [{ show: "Select project" }, { show: "Scan indent with AI" }, { show: "Select supplier" }, { show: "Save and Send Email" }] },
      { url: "/procurement/compare", chapter: "Compare quotes", say: "As quotes come in, Comparison puts them side by side, item by item, with the cheapest highlighted. Run AI analysis for a written summary, then award each item, or award all to the cheapest supplier.", do: [{ show: "Run AI analysis" }, { show: "Award all to cheapest" }] },
    ],
  },
  {
    slug: "purchase-orders-bills",
    topicKey, moduleLabel, kicker: "Procurement · Buying",
    title: "Purchase orders, receipts, bills and vendors",
    subtitle: "From a PO to the supplier's bill",
    covers: ["/procurement/purchase-order", "/procurement/purchase-bill", "/procurement/vendors"],
    scenes: [
      { url: "/procurement/purchase-order", chapter: "Purchase orders", say: "Purchase Orders lists every PO with its vendor, total and balance. Create PO raises one, from an awarded RFQ or from a material request sent by a site. A PO can need approval before it goes to the supplier.", do: [{ show: "Create PO" }, { show: "Material requests 1" }] },
      { chapter: "Pending to receive", say: "Pending to receive shows material ordered but not yet arrived. When it reaches the store, the receipt is booked against the PO in Warehouse.", do: [{ click: "Pending to receive 14" }, { wait: 1500 }] },
      { url: "/procurement/purchase-bill", chapter: "Purchase bills", say: "When the supplier's bill arrives, it is matched to what was ordered and received. Unbilled material shows deliveries that have no bill yet.", do: [{ show: "Unbilled material 11" }] },
      { url: "/procurement/vendors", chapter: "Vendors", say: "Vendors lists your suppliers with their GSTIN and history: what you have ordered from each and what is still due.", do: [{ show: "Search name, phone, GSTIN" }] },
    ],
  },
  {
    slug: "work-orders",
    topicKey, moduleLabel, kicker: "Procurement · Subcontract",
    title: "Work orders for contractors",
    subtitle: "Scope, rates, bills and material for subcontracted work",
    covers: ["/procurement/work-order", "/procurement/work-order/build", "/procurement/work-order/[id]"],
    scenes: [
      { url: "/procurement/work-order", chapter: "Work orders", say: "A work order hires a contractor for a job, such as plaster or pipe laying, at agreed rates. The list shows each order with its contractor, project and status.", do: [{ show: "All contractors" }] },
      { url: "/procurement/work-order/build", chapter: "New work order", say: "A new work order needs the contractor, project and the scope of work: each item with its measurements, quantity and rate. Scan quotation with AI fills the scope from the contractor's quotation. Save and Approve, or save a draft.", do: [{ show: "Search contractor by name" }, { show: "Scan quotation with AI" }, { show: "Add Row" }, { show: "Save & Approve" }] },
      { url: "/procurement/work-order/1", chapter: "One work order", say: "Open a work order to follow it: its items, the contractor's bills against it, and material issued to them. The order value and payment details are on the side.", do: [{ click: "Bills (2)" }, { wait: 1200 }, { click: "Materials (2)" }] },
    ],
  },
];
