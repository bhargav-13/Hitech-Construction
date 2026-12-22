/** Tender — from finding a tender to winning it. Labels from work/pagemap.json. */
const moduleLabel = "Tender";
const topicKey = "tender";
const ANALYSIS_ID = 31; // a sample health analysis in the demo data

export default [
  {
    slug: "pipeline",
    topicKey, moduleLabel, kicker: "Tender",
    title: "The tender pipeline: add a tender and move it to Won",
    subtitle: "Dashboard, pipeline board, and the Sorting, Research and Applied lists",
    covers: ["/tender", "/tender/pipeline", "#tender-add", "/tender/sorting", "/tender/research", "/tender/applied"],
    scenes: [
      { url: "/tender", chapter: "Tender dashboard", say: "The Tender dashboard shows how your bidding is going: success rate, contract value won, money blocked in EMDs, and tenders due in the next fourteen days.", do: [{ scroll: 350 }, { scroll: -350 }] },
      { url: "/tender/pipeline", chapter: "Pipeline board", say: "The pipeline is one board with a column for each stage: Sorting, Research, Applied, Won, Completed, Lost and Cancelled. Every tender is a card that moves from left to right.", do: [{ show: "Sorting" }, { show: "Applied" }, { show: "Won" }] },
      { chapter: "Add a tender", say: "New tender adds one: the department, tender ID, name of work, estimated cost and the bid deadline. You can also import a list from Excel. Filter by source, department or due date to find a card.", do: [{ show: "New tender" }, { show: "All departments" }] },
      { url: "/tender/sorting", chapter: "Sorting", say: "Sorting is where new tenders land. Decide which are worth bidding for and move them to Research. Live and Lapsed show which are still open.", do: [{ show: "Live" }, { show: "Import from Excel" }] },
      { url: "/tender/research", chapter: "Research", say: "In Research you study the documents and cost the work with a health analysis. When you decide to bid, move the tender to Applied.", do: [{ show: "New Tender" }] },
      { url: "/tender/applied", chapter: "Applied", say: "Applied lists tenders you have submitted, with your contract value and how far it is from the estimate. When results come, mark each one Won, Lost or Cancelled. A won tender becomes a project in the Project module.", do: [{ show: "Won" }, { show: "Lost" }] },
    ],
  },
  {
    slug: "health-analysis",
    topicKey, moduleLabel, kicker: "Tender · Costing",
    title: "Health analysis: is this tender worth bidding?",
    subtitle: "Cost every BOQ item, add overheads and pick your bid percentage",
    covers: ["/tender/analysis", "/tender/analysis/[id]"],
    scenes: [
      { url: "/tender/analysis", chapter: "Analyses list", say: "Health Analysis lists every tender you have costed: the tender value, your cost, the bid, the profit and a health score. New analysis starts one, and you can attach it to a tender in the pipeline.", do: [{ show: "New analysis" }] },
      { url: `/tender/analysis/${ANALYSIS_ID}`, chapter: "Items", say: "Inside an analysis, every BOQ item is listed with its tender rate. You enter the material, labour and other cost per unit, and the page shows any item below cost or not yet costed.", do: [{ show: "1 below cost" }, { show: "3 not costed" }] },
      { chapter: "Import the BOQ", say: "You don't have to type the BOQ: Import BOQ reads it from a PDF or a photo. The rate library fills in rates you have used before.", do: [{ show: "Import BOQ (PDF / photo · OCR)" }, { show: "Rate library" }] },
      { chapter: "Overheads and bid", say: "Below the items, add site overheads such as supervision and traffic diversion, and a profit reserve. The header shows what the job costs, and your bid percentage, as you scroll.", do: [{ scroll: 900 }, { scroll: -900 }] },
      { chapter: "Scenarios", say: "Scenarios compares bids side by side, for example two different bid percentages, so you can see the profit of each before deciding.", do: [{ click: "Scenarios" }, { wait: 1200 }] },
    ],
  },
  {
    slug: "approvals-calendar-emd",
    topicKey, moduleLabel, kicker: "Tender · Planning",
    title: "Tender approvals, calendar and EMD register",
    subtitle: "Who approves a bid, what is due when, and money held as EMD",
    covers: ["/tender/approvals", "/tender/calendar", "/tender/emd"],
    scenes: [
      { url: "/tender/approvals", chapter: "Approvals", say: "Some stage moves, such as submitting a bid, need approval. Tender Approvals lists the ones waiting on you; add a note and approve or reject.", do: [{ show: "Awaiting me (5)" }, { show: "Approve" }] },
      { url: "/tender/calendar", chapter: "Calendar", say: "The tender calendar puts every date in one place: bid deadlines, hardcopy due dates, pre-bid meetings and bid openings. The agenda on the side lists this month's dates.", do: [{ show: "Bid deadline" }, { show: "Next month" }] },
      { url: "/tender/emd", chapter: "EMD register", say: "The EMD register tracks every earnest money deposit: the instrument, the amount, when it expires, and whether it is still blocked or released. Mark released when the department returns it.", do: [{ show: "Blocked" }, { show: "To recover" }, { show: "Add EMD" }] },
    ],
  },
  {
    slug: "tracker-documents",
    topicKey, moduleLabel, kicker: "Tender · Trackers",
    title: "Status tracker, documents, hardcopy and letters",
    subtitle: "Following a submitted tender to the end",
    covers: ["/tender/tracker", "/tender/documents", "/tender/hardcopy", "/tender/letters"],
    scenes: [
      { url: "/tender/tracker", chapter: "Status tracker", say: "The status tracker follows each applied tender through its steps, with a percentage complete. Edit steps sets the checklist every tender goes through.", do: [{ show: "Edit steps" }, { show: "In progress 7" }] },
      { url: "/tender/documents", chapter: "Documents", say: "The documentation tracker records which documents each tender needs and which are ready, such as registrations and certificates.", do: [{ show: "Add record" }] },
      { url: "/tender/hardcopy", chapter: "Hardcopy dispatch", say: "When a tender needs a physical copy, the hardcopy tracker records how it was sent, the tracking number and who took it.", do: [{ show: "Add dispatch" }] },
      { url: "/tender/letters", chapter: "Letters", say: "Letters keeps the correspondence with departments, both received and sent, next to the tender it belongs to.", do: [{ show: "Add letter" }, { show: "Send Letter" }] },
    ],
  },
  {
    slug: "materials-settings",
    topicKey, moduleLabel, kicker: "Tender · Reference",
    title: "Material parties and tender settings",
    subtitle: "Your supplier directory and your company profile for bids",
    covers: ["/tender/materials", "/tender/settings"],
    scenes: [
      { url: "/tender/materials", chapter: "Material party directory", say: "The material party directory lists suppliers by material type and make, so you can get rates quickly while costing a tender.", do: [{ show: "Search party, material type, make" }] },
      { url: "/tender/settings", chapter: "Settings", say: "Tender settings hold your company profile used in bids, and let you export the full tender workbook.", do: [{ show: "Save profile" }, { show: "Export full workbook" }] },
    ],
  },
];
