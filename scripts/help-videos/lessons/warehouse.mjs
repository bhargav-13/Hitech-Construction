/** Warehouse — stores, stock and material requests. Labels from work/pagemap.json. */
const moduleLabel = "Warehouse";
const topicKey = "warehouse";

export default [
  {
    slug: "stock",
    topicKey, moduleLabel, kicker: "Warehouse",
    title: "Stock: receive, issue and transfer material",
    subtitle: "What is in each store, and every movement in and out",
    covers: ["/warehouse", "/warehouse/stock", "/warehouse/movements"],
    scenes: [
      { url: "/warehouse", chapter: "Warehouse dashboard", say: "Warehouse keeps track of material in your stores and site stores. The dashboard shows items running low, material ordered but not yet received, and the latest movements. Pick a store at the top, or see all stores.", do: [{ show: "All stores" }, { show: "Pending to receive 14" }] },
      { url: "/warehouse/stock", chapter: "Stock on hand", say: "Stock on hand lists every item in every store: on hand, reserved and available, with its value.", do: [{ show: "Search item, code or bin" }] },
      { chapter: "Receive, issue, transfer", say: "Receive books material into a store, often against a purchase order. Issue gives it out to a site or a person. Transfer moves it from one store to another.", do: [{ show: "Receive" }, { show: "Issue" }, { show: "Transfer" }] },
      { url: "/warehouse/movements", chapter: "Movements", say: "Movements is the full history: every receipt, issue, transfer and adjustment, with its number and value. Adjust stock corrects a count after a physical check.", do: [{ show: "Adjust stock" }, { show: "Export" }] },
    ],
  },
  {
    slug: "requests-setup",
    topicKey, moduleLabel, kicker: "Warehouse",
    title: "Material requests, checkouts and store access",
    subtitle: "Sites asking for material, returnables, and who works in which store",
    covers: ["/warehouse/requests", "/warehouse/checkouts", "/warehouse/locations", "/warehouse/access"],
    scenes: [
      { url: "/warehouse/requests", chapter: "Material requests", say: "A material request is a site asking for material. It is approved, then issued from a store, or turned into a purchase order if the stock isn't there.", do: [{ show: "Pending approval (2)" }, { show: "Approve" }, { show: "New Request" }] },
      { url: "/warehouse/checkouts", chapter: "Checkouts", say: "Checkouts lists returnable items, such as tools, that are out with someone and still to come back.", do: [{ show: "Search item or person" }] },
      { url: "/warehouse/locations", chapter: "Warehouses", say: "Warehouses lists your stores. New Warehouse adds a main store or a site store.", do: [{ show: "New Warehouse" }] },
      { url: "/warehouse/access", chapter: "Access", say: "Access decides who can work in which store, and as what, for example supervisor or no access.", do: [{ show: "Supervisor" }] },
    ],
  },
];
