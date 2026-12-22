/** Asset, Equipment, Approvals, Audit, Library and Templates. Labels from work/pagemap.json. */

export default [
  {
    slug: "asset",
    topicKey: "asset", moduleLabel: "Asset", kicker: "Asset",
    title: "Assets: lend tools and get them back",
    subtitle: "The asset register, assigning, returning and transferring",
    covers: ["/asset", "/asset/[id]"],
    scenes: [
      { url: "/asset", chapter: "Asset register", say: "Asset is the register of tools and equipment the firm owns, such as levels and total stations. Each row shows the total, how many are assigned, and how many are free. New Asset adds one.", do: [{ show: "New Asset" }, { show: "Assign" }] },
      { url: "/asset/1", chapter: "One asset", say: "Open an asset to see who has it now and its timeline. Assign gives some to a person or site; Return brings them back with their condition; Transfer moves them from one holder to another.", do: [{ show: "Assign" }, { show: "Return" }, { show: "Transfer" }] },
    ],
  },
  {
    slug: "equipment",
    topicKey: "equipment", moduleLabel: "Equipment", kicker: "Equipment",
    title: "Equipment: machines on site and their running",
    subtitle: "Owned or hired machines, deployments and usage",
    covers: ["/equipment", "/equipment/[id]"],
    scenes: [
      { url: "/equipment", chapter: "Equipment list", say: "Equipment lists the machines working on your sites, owned or hired, with the vendor, where each one is, and its hours and kilometres. New Equipment adds a machine; plus Usage logs a reading.", do: [{ show: "New Equipment" }, { show: "+ Usage" }] },
      { url: "/equipment/2", chapter: "One machine", say: "Open a machine to see its deployments to sites and every usage entry. Deploy sends it to a site; Usage records hours or kilometres run, so the running cost can be worked out.", do: [{ show: "Deploy" }, { show: "Usage" }] },
    ],
  },
  {
    slug: "approvals",
    topicKey: "approvals", moduleLabel: "Approvals", kicker: "Approvals",
    title: "Your approvals inbox",
    subtitle: "Everything waiting on you, from every module, in one place",
    covers: ["/approvals"],
    scenes: [
      { url: "/approvals", chapter: "Waiting on me", say: "Approvals collects every request waiting on you from all modules: tender submissions, purchase orders, payments, leave and more. Open one to see its details and approval chain, then approve, reject, or send it back.", do: [{ show: "Waiting on me" }, { show: "Search record, party or requester" }] },
      { chapter: "Raised by me", say: "Raised by me shows the requests you sent and where each one has reached. All pending shows every open request you are allowed to see.", do: [{ click: "Raised by me" }, { wait: 1200 }, { click: "All pending" }] },
    ],
  },
  {
    slug: "audit",
    topicKey: "audit", moduleLabel: "Audit", kicker: "Audit",
    title: "Audit log: who changed what",
    subtitle: "Every create, update, delete and sign-in, recorded",
    covers: ["/audit"],
    scenes: [
      { url: "/audit", chapter: "Audit log", say: "The audit log records every change made in the ERP: who did it, when, what changed, and from which IP address. The counts at the top show creates, updates, deletes and logins.", do: [{ show: "Update 260" }, { show: "Delete 54" }] },
      { chapter: "Finding a change", say: "Filter by project, person, action, record type and date to find one change, then open the row to see the old and new values side by side. Export or PDF saves the list.", do: [{ show: "All actors" }, { show: "All entities" }, { show: "Export" }] },
    ],
  },
  {
    slug: "library",
    topicKey: "library", moduleLabel: "Library", kicker: "Library",
    title: "Library: parties, past tenders and materials",
    subtitle: "Shared reference data in one place",
    covers: ["/library"],
    scenes: [
      { url: "/library", chapter: "Party library", say: "Library is one place to look up shared reference data. The party library lists staff, workers, clients and vendors with their contacts and ratings, as a table or a grid.", do: [{ show: "+ Add Party" }, { show: "Grid" }] },
      { chapter: "Other libraries", say: "Pick another library from the menu at the top: past tenders, materials, and material categories. Nothing is copied; each library reads the records from the module that owns them.", do: [{ show: "Party Library" }] },
    ],
  },
  {
    slug: "templates",
    topicKey: "templates", moduleLabel: "Templates", kicker: "Templates",
    title: "Templates: design every PDF you print",
    subtitle: "Invoices, orders, letters and reports, with a live preview",
    covers: ["/templates"],
    scenes: [
      { url: "/templates", chapter: "Pick a document", say: "Templates sets how every PDF looks. Pick a document on the left: sale invoice, purchase order, work order, RFQ, or an HR letter such as an offer or appointment letter.", do: [{ show: "Sale Invoice" }, { show: "Purchase Order" }, { show: "Offer Letter" }] },
      { chapter: "Change and preview", say: "Change the header, what prints, the wording, terms and conditions, signature and footer. The preview on the right is the real PDF, redrawn as you type. Save when it looks right.", do: [{ scroll: 500 }, { show: "Authorised Signatory" }] },
    ],
  },
];
