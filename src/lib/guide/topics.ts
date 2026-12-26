import type { Lang } from "@/lib/i18n/language";

/**
 * The guide: one topic per part of the app, in English and Hindi, in the order work happens on a
 * project. Every step names a button or menu exactly as the screen shows it.
 *
 * Screenshots live in public/guide as `<key>-en.webp` and `<key>-hi.webp`. The numbered marks on
 * them come from shots.json, in the same order as `marks` here.
 */
export type Both = Record<Lang, string>;

export interface GuideTopic {
  key: string;
  group: "start" | "project" | "cash" | "store" | "people" | "accounts" | "office";
  title: Both;
  summary: Both;
  /** Who usually does this. */
  who: Both;
  /** The screen "Open this screen" goes to. */
  href: string;
  /** Pages on which the header's Guide button opens this topic. Longest match wins. */
  routes: string[];
  steps: Both[];
  tips?: Both[];
  /** Work passing from one person to the next, drawn as a flow. */
  flow?: { who: Both; does: Both }[];
  /** What the numbered marks on the screenshot point at. Empty = no screenshot. */
  marks: Both[];
}

const b = (en: string, hi: string): Both => ({ en, hi });

export const GUIDE_GROUPS: Record<GuideTopic["group"], Both> = {
  start: b("Start here", "यहाँ से शुरू करें"),
  project: b("Project Management", "प्रोजेक्ट मैनेजमेंट"),
  cash: b("Cash Management", "कैश मैनेजमेंट"),
  store: b("Inventory & Equipment", "स्टॉक और मशीनरी"),
  people: b("Attendance & Payroll", "हाज़िरी और सैलरी"),
  accounts: b("Accounting & Finance", "अकाउंटिंग और फाइनेंस"),
  office: b("Company setup", "कंपनी सेटअप"),
};

const SITE = b("Site team", "साइट टीम");
const PM = b("Project Manager", "प्रोजेक्ट मैनेजर");
const ADMIN = b("HO Admin", "HO एडमिन");
const ACCOUNTS = b("HO Accounts", "HO अकाउंट्स");
const STORE = b("Site store", "साइट स्टोर");

export const GUIDE_TOPICS: GuideTopic[] = [
  {
    key: "start",
    group: "start",
    title: b("How work moves in the app", "ऐप में काम कैसे चलता है"),
    summary: b(
      "The site asks, the office approves, accounts pays, and the store keeps count. Everyone works on the same record, so nothing is typed twice.",
      "साइट मांगती है, ऑफिस मंज़ूर करता है, अकाउंट्स पेमेंट करता है और स्टोर हिसाब रखता है। सब एक ही रिकॉर्ड पर काम करते हैं, इसलिए कुछ भी दो बार नहीं भरना पड़ता।",
    ),
    who: b("Everyone", "सभी लोग"),
    href: "/",
    routes: ["/"],
    flow: [
      { who: SITE, does: b("Makes the PO or Work Order and attaches the quotation", "PO या वर्क ऑर्डर बनाती है और कोटेशन लगाती है") },
      { who: PM, does: b("Checks and approves: level 1", "जांच कर मंज़ूर करता है: लेवल 1") },
      { who: ADMIN, does: b("Approves: level 2", "मंज़ूर करता है: लेवल 2") },
      { who: ACCOUNTS, does: b("Pays against the approved payment request", "मंज़ूर पेमेंट रिक्वेस्ट पर पेमेंट करता है") },
      { who: STORE, does: b("Receives the material and marks it used, wasted or transferred", "सामान लेता है और इस्तेमाल, बर्बाद या ट्रांसफर दर्ज करता है") },
    ],
    steps: [
      b("Rest the mouse on the left strip. The full menu slides open, with each part's screens under it.", "माउस को बाईं पट्टी पर रखें। पूरा मेनू खुल जाएगा, हर हिस्से की स्क्रीन उसके नीचे दिखेगी।"),
      b("Pick a project in the box beside the page title to see only that project's figures.", "पेज के नाम के पास वाले बॉक्स में प्रोजेक्ट चुनें, फिर सिर्फ उसी प्रोजेक्ट के आंकड़े दिखेंगे।"),
      b("Use EN | हिं at the top to change the language of the whole app.", "ऊपर EN | हिं से पूरे ऐप की भाषा बदलें।"),
      b("Press Guide on any screen to open the help for that screen.", "किसी भी स्क्रीन पर गाइड दबाएँ, उसी स्क्रीन की मदद खुलेगी।"),
    ],
    tips: [b("The bell shows what needs you: approvals, tasks and reminders.", "घंटी बताती है कि आपका क्या काम बाकी है: मंज़ूरी, टास्क और रिमाइंडर।")],
    marks: [
      b("Pick one project or all", "एक प्रोजेक्ट या सभी चुनें"),
      b("Search anything", "कुछ भी खोजें"),
      b("Guide for this screen", "इस स्क्रीन की गाइड"),
      b("English or Hindi", "अंग्रेज़ी या हिंदी"),
    ],
  },
  {
    key: "projects",
    group: "project",
    title: b("Projects, BOQ and drawings", "प्रोजेक्ट, BOQ और ड्रॉइंग"),
    summary: b(
      "One page per site: scope of work, progress, cash and bills, vendors, material, staff and all the papers.",
      "हर साइट का एक पेज: काम का दायरा, प्रगति, कैश और बिल, वेंडर, सामान, स्टाफ और सभी कागज़।",
    ),
    who: b("Project Manager, HO Admin", "प्रोजेक्ट मैनेजर, HO एडमिन"),
    href: "/project",
    routes: ["/project"],
    steps: [
      b("Projects → New Project. Enter the name, address and city, then save.", "प्रोजेक्ट → नया प्रोजेक्ट। नाम, पता और शहर भरकर सेव करें।"),
      b("Open the project and go to BOQ / Scope. Type the items, or import them from Excel, PDF or a photo.", "प्रोजेक्ट खोलें और BOQ / काम का दायरा में जाएँ। आइटम लिखें, या Excel, PDF या फोटो से इम्पोर्ट करें।"),
      b("Put the contract and drawings in Contract & Drawings. Folders and ZIP files can be uploaded whole.", "कॉन्ट्रैक्ट और ड्रॉइंग वाले टैब में कागज़ रखें। पूरा फोल्डर या ZIP भी अपलोड होता है।"),
      b("Add the people of this site in Team, so they see this project.", "टीम में इस साइट के लोग जोड़ें, ताकि उन्हें यह प्रोजेक्ट दिखे।"),
    ],
    tips: [b("The Dashboard tab shows what is billed, received, spent and still to pay on this one project.", "डैशबोर्ड टैब इस एक प्रोजेक्ट का बिल, मिला पैसा, खर्च और बाकी पेमेंट दिखाता है।")],
    marks: [
      b("Scope of work and rates", "काम का दायरा और दर"),
      b("Daily progress", "रोज़ की प्रगति"),
      b("All money of this project", "इस प्रोजेक्ट का सारा पैसा"),
      b("Site store", "साइट स्टोर"),
      b("Contract and drawings", "कॉन्ट्रैक्ट और ड्रॉइंग"),
    ],
  },
  {
    key: "progress",
    group: "project",
    title: b("Daily progress (DPR)", "रोज़ की प्रगति (DPR)"),
    summary: b(
      "The site engineer enters how much was done today against each BOQ item. The project's completion % works itself out.",
      "साइट इंजीनियर हर BOQ आइटम पर आज कितना काम हुआ, यह भरता है। प्रोजेक्ट का % अपने आप निकलता है।",
    ),
    who: b("Site Engineer, Project Manager", "साइट इंजीनियर, प्रोजेक्ट मैनेजर"),
    href: "/project",
    routes: [],
    steps: [
      b("Open the project → Progress (DPR).", "प्रोजेक्ट खोलें → काम की प्रगति (DPR)।"),
      b("Open the title, then click the item you worked on.", "शीर्षक खोलें, फिर जिस आइटम पर काम हुआ उस पर क्लिक करें।"),
      b("Press + Progress, enter today's quantity and save.", "+ Progress दबाएँ, आज की मात्रा भरें और सेव करें।"),
      b("Entered it wrong? Use the pencil on that entry.", "गलत भर दिया? उस एंट्री पर पेंसिल से सुधारें।"),
    ],
    tips: [b("Set the start and end dates once, and the app shows which items are running late.", "शुरू और खत्म की तारीख एक बार भर दें, फिर ऐप बताएगा कौन सा आइटम देर से चल रहा है।")],
    marks: [b("Open this tab", "यह टैब खोलें"), b("Open a title to see its items", "आइटम देखने के लिए शीर्षक खोलें")],
  },
  {
    key: "tasks",
    group: "project",
    title: b("Tasks for people", "लोगों को काम देना"),
    summary: b("Give work to anyone with a date, photo and checklist, and see what is late.", "किसी को भी तारीख, फोटो और चेकलिस्ट के साथ काम दें और देखें क्या देर से चल रहा है।"),
    who: b("Everyone", "सभी लोग"),
    href: "/taskopad/tasks",
    routes: ["/taskopad"],
    steps: [
      b("Tasks → + Add Task. Write what is to be done.", "काम (टास्क) → + काम जोड़ें। क्या करना है लिखें।"),
      b("Pick the person, the project and the due date. Attach a photo if it helps.", "व्यक्ति, प्रोजेक्ट और आखिरी तारीख चुनें। ज़रूरत हो तो फोटो लगाएँ।"),
      b("Save. The person gets a notification.", "सेव करें। उस व्यक्ति को सूचना मिल जाएगी।"),
      b("Use List, Kanban or Calendar to see the work the way you like.", "सूची, बोर्ड या कैलेंडर में से अपनी पसंद से काम देखें।"),
    ],
    marks: [b("Give a new task", "नया काम दें"), b("See it as a board", "बोर्ड के रूप में देखें"), b("Only your own tasks", "सिर्फ अपने काम")],
  },
  {
    key: "po",
    group: "cash",
    title: b("Purchase Order (PO)", "परचेज ऑर्डर (PO)"),
    summary: b("For every material you buy. The PO goes for approval, then waits to be received on site.", "हर सामान की खरीद के लिए। PO मंज़ूरी में जाता है, फिर साइट पर सामान आने का इंतज़ार करता है।"),
    who: b("Site Procurement, Site Accountant, Site Engineer, HO Procurement", "साइट खरीद, साइट अकाउंटेंट, साइट इंजीनियर, HO खरीद"),
    href: "/procurement/purchase-order",
    routes: ["/procurement", "/procurement/purchase-order", "/procurement/rfq", "/procurement/compare", "/vyapar/purchase-order"],
    flow: [
      { who: SITE, does: b("Creates the PO with the vendor quotation", "वेंडर के कोटेशन के साथ PO बनाती है") },
      { who: PM, does: b("Checks rate and quantity", "दर और मात्रा जांचता है") },
      { who: ADMIN, does: b("Gives the final approval", "आखिरी मंज़ूरी देता है") },
      { who: STORE, does: b("Receives the material against the PO", "PO के हिसाब से सामान लेता है") },
    ],
    steps: [
      b("PO & Work Orders → Purchase Orders (PO) → Create PO.", "PO और वर्क ऑर्डर → परचेज ऑर्डर (PO) → PO बनाएँ।"),
      b("Pick the vendor, project and items from the master list. A new one can be added there itself.", "मास्टर सूची से वेंडर, प्रोजेक्ट और आइटम चुनें। नया हो तो वहीं जोड़ सकते हैं।"),
      b("Attach the quotation, then save. The approver is told at once.", "कोटेशन लगाकर सेव करें। मंज़ूरी देने वाले को तुरंत सूचना जाती है।"),
      b("When the lorry comes, open Pending to receive and enter what actually arrived.", "गाड़ी आने पर 'सामान आना बाकी' खोलें और जितना सच में आया उतना भरें।"),
    ],
    tips: [
      b("Want the best price? Send one Vendor Quotations (RFQ) request to several vendors and compare them side by side.", "सबसे अच्छा भाव चाहिए? एक ही RFQ कई वेंडरों को भेजें और भाव साथ-साथ देखें।"),
      b("Received only half? Enter half. The rest stays pending on the PO.", "आधा सामान आया? आधा ही भरें। बाकी PO पर बाकी दिखेगा।"),
    ],
    marks: [b("Make a new PO", "नया PO बनाएँ"), b("Material still to come", "जो सामान आना बाकी है"), b("Ask several vendors for rates", "कई वेंडरों से भाव मांगें")],
  },
  {
    key: "wo",
    group: "cash",
    title: b("Work Order (WO)", "वर्क ऑर्डर (WO)"),
    summary: b(
      "For services and repeat payments: sub-contractors, equipment rent, guest house, security. Running bills are made against it.",
      "सेवा और बार-बार के पेमेंट के लिए: ठेकेदार, मशीन किराया, गेस्ट हाउस, सिक्योरिटी। इसी पर रनिंग बिल बनते हैं।",
    ),
    who: b("Site team, Project Manager", "साइट टीम, प्रोजेक्ट मैनेजर"),
    href: "/procurement/work-order",
    routes: ["/procurement/work-order"],
    flow: [
      { who: SITE, does: b("Creates the Work Order", "वर्क ऑर्डर बनाती है") },
      { who: PM, does: b("Checks and approves", "जांच कर मंज़ूर करता है") },
      { who: SITE, does: b("Makes RA bills as work gets done", "काम होने पर RA बिल बनाती है") },
      { who: ACCOUNTS, does: b("Pays each bill", "हर बिल का पेमेंट करता है") },
    ],
    steps: [
      b("PO & Work Orders → Work Orders (WO) → New Work Order.", "PO और वर्क ऑर्डर → वर्क ऑर्डर (WO) → नया वर्क ऑर्डर।"),
      b("Pick the vendor and project, then add each item of work with quantity and rate.", "वेंडर और प्रोजेक्ट चुनें, फिर हर काम की मात्रा और दर भरें।"),
      b("Or press Scan quotation with AI and it fills the items for you.", "या 'कोटेशन AI से स्कैन करें' दबाएँ, आइटम अपने आप भर जाएँगे।"),
      b("To bill, open the Work Order → Bills. Enter the quantity done, deductions and retention.", "बिल के लिए वर्क ऑर्डर खोलें → बिल। हुआ काम, कटौती और रिटेंशन भरें।"),
    ],
    tips: [b("The order shows how much is billed and how much is still left, so nobody is paid twice for the same work.", "ऑर्डर पर दिखता है कितना बिल हुआ और कितना बाकी है, इसलिए एक काम का पैसा दो बार नहीं जाता।")],
    marks: [b("Make a new Work Order", "नया वर्क ऑर्डर बनाएँ"), b("Filter by project", "प्रोजेक्ट से फिल्टर करें")],
  },
  {
    key: "payment",
    group: "cash",
    title: b("Payment request", "पेमेंट रिक्वेस्ट"),
    summary: b("See what you owe each vendor, ask for a payment, get it approved, then pay it.", "देखें किस वेंडर को कितना देना है, पेमेंट मांगें, मंज़ूरी लें, फिर पेमेंट करें।"),
    who: b("Site Accountant, HO Procurement, HO Accounts", "साइट अकाउंटेंट, HO खरीद, HO अकाउंट्स"),
    href: "/vyapar/payment-request",
    routes: ["/vyapar/payment-request", "/vyapar/payment-out"],
    flow: [
      { who: b("Site Accountant", "साइट अकाउंटेंट"), does: b("Proposes the amount: part or full", "रकम का प्रस्ताव देता है: थोड़ी या पूरी") },
      { who: PM, does: b("Approves, or changes the amount", "मंज़ूर करता है या रकम बदलता है") },
      { who: ADMIN, does: b("Approves bigger amounts", "बड़ी रकम मंज़ूर करता है") },
      { who: ACCOUNTS, does: b("Pays by UPI or bank and records it", "UPI या बैंक से देकर दर्ज करता है") },
    ],
    steps: [
      b("Accounts & Finance → Payment Requests. Payables shows each vendor and the amount due.", "अकाउंट्स और फाइनेंस → पेमेंट रिक्वेस्ट। 'देना बाकी' में हर वेंडर और बाकी रकम दिखती है।"),
      b("Press Propose payment. Tick the bills and enter how much to pay now.", "'पेमेंट मांगें' दबाएँ। बिल चुनें और अभी कितना देना है भरें।"),
      b("Attach the PI or tax invoice and send for approval.", "PI या टैक्स इनवॉइस लगाएँ और मंज़ूरी के लिए भेजें।"),
      b("Once approved, HO Accounts records the payment. The bills are marked paid.", "मंज़ूरी के बाद HO अकाउंट्स पेमेंट दर्ज करता है। बिल पर 'दिया हुआ' आ जाता है।"),
    ],
    tips: [b("Small payments need not wait: set an amount in Settings → Multi Level Approval → Payment Request, and anything up to it is approved on its own.", "छोटे पेमेंट को रुकने की ज़रूरत नहीं: सेटिंग → कई स्तर की मंज़ूरी → पेमेंट रिक्वेस्ट में रकम रखें, उतने तक अपने आप मंज़ूर होगा।")],
    marks: [b("What you owe each vendor", "हर वेंडर को कितना देना है"), b("Ask for a payment", "पेमेंट मांगें"), b("Requests and their status", "रिक्वेस्ट और उनकी स्थिति")],
  },
  {
    key: "expenses",
    group: "cash",
    title: b("Daily cash expenses", "रोज़ का नकद खर्च"),
    summary: b("Tea, diesel, transport, petty labour: every small cash spend at site, with its bill photo.", "चाय, डीज़ल, भाड़ा, छोटी मज़दूरी: साइट का हर छोटा नकद खर्च, बिल की फोटो के साथ।"),
    who: b("Site Accountant", "साइट अकाउंटेंट"),
    href: "/vyapar/expenses",
    routes: ["/vyapar/expenses"],
    steps: [
      b("Accounts & Finance → Daily Cash Expenses → Add Expense.", "अकाउंट्स और फाइनेंस → रोज़ का नकद खर्च → खर्च जोड़ें।"),
      b("Pick the category and project, enter the amount and choose Cash.", "श्रेणी और प्रोजेक्ट चुनें, रकम भरें और नकद चुनें।"),
      b("Take a photo of the bill. Scan with AI can read it and fill the form.", "बिल की फोटो लें। AI स्कैन उसे पढ़कर फॉर्म भर देता है।"),
      b("At day end, open Reports → Day Book for all cash in and out of that date.", "दिन खत्म होने पर रिपोर्ट → रोज़नामचा खोलें, उस दिन का सारा नकद दिखेगा।"),
    ],
    marks: [b("Add today's expense", "आज का खर्च जोड़ें"), b("Total under each head", "हर मद का कुल"), b("Download for the office", "ऑफिस के लिए डाउनलोड")],
  },
  {
    key: "approvals",
    group: "cash",
    title: b("Approvals", "मंज़ूरी"),
    summary: b("Everything waiting for your yes or no in one list: POs, payments, expenses, leave.", "आपकी हाँ या ना का इंतज़ार करती हर चीज़ एक सूची में: PO, पेमेंट, खर्च, छुट्टी।"),
    who: b("Project Manager, HO Admin, HO Accounts", "प्रोजेक्ट मैनेजर, HO एडमिन, HO अकाउंट्स"),
    href: "/approvals",
    routes: ["/approvals", "/vyapar/approvals", "/tender/approvals"],
    steps: [
      b("Open Approvals. Waiting on me shows only what needs you.", "मंज़ूरी खोलें। 'मेरी मंज़ूरी बाकी' में सिर्फ आपका काम दिखता है।"),
      b("Open a request to see its items, amount and attached papers.", "रिक्वेस्ट खोलकर आइटम, रकम और कागज़ देखें।"),
      b("Press Approve or Reject, with a note if needed.", "मंज़ूर या नामंज़ूर दबाएँ, ज़रूरत हो तो नोट लिखें।"),
      b("Raised by me shows where your own requests have reached.", "'मैंने भेजे' में दिखता है आपकी रिक्वेस्ट कहाँ तक पहुँची।"),
    ],
    marks: [b("What needs you", "जो आपका इंतज़ार कर रहा है"), b("Your own requests", "आपकी भेजी रिक्वेस्ट"), b("Pick one kind", "एक प्रकार चुनें")],
  },
  {
    key: "inventory",
    group: "store",
    title: b("Inventory: stock at site and store", "स्टॉक: साइट और स्टोर का सामान"),
    summary: b("Know what is in stock, where it is, and what was used, wasted or sent to another site.", "जानें क्या मौजूद है, कहाँ है, और क्या इस्तेमाल, बर्बाद या दूसरी साइट भेजा गया।"),
    who: b("Site Store, HO Store", "साइट स्टोर, HO स्टोर"),
    href: "/warehouse/stock",
    routes: ["/warehouse"],
    steps: [
      b("Inventory → Stock in Hand shows every item, store by store, with its value.", "स्टॉक → मौजूद स्टॉक में हर आइटम स्टोर के हिसाब से, कीमत के साथ दिखता है।"),
      b("Pick one store at the top. Then use Receive when material comes, Issue when it goes out, and Transfer to send it to another store.", "ऊपर एक स्टोर चुनें। फिर सामान आए तो सामान लें, जाए तो सामान दें, और दूसरे स्टोर भेजना हो तो ट्रांसफर करें।"),
      b("On site, open the project → Material & Stock to mark material as used or wasted.", "साइट पर प्रोजेक्ट → सामान और स्टॉक खोलकर इस्तेमाल या बर्बाद दर्ज करें।"),
      b("Need something? Material Requests → New Request. The store gets it at once.", "कुछ चाहिए? सामान की मांग → नई मांग। स्टोर को तुरंत मिल जाती है।"),
    ],
    tips: [b("Give each item a reorder level, and the dashboard warns you before it runs out.", "हर आइटम का न्यूनतम स्तर भर दें, खत्म होने से पहले डैशबोर्ड बता देगा।")],
    marks: [b("Material came in", "सामान आया"), b("Material went out", "सामान गया"), b("Send to another store", "दूसरे स्टोर भेजें"), b("Requests from sites", "साइटों की मांग")],
  },
  {
    key: "equipment",
    group: "store",
    title: b("Equipment and diesel log", "मशीनरी और डीज़ल लॉग"),
    summary: b("Every machine and vehicle, owned or rented, with its daily hours, km and diesel.", "हर मशीन और गाड़ी, खुद की या किराये की, रोज़ के घंटे, किमी और डीज़ल के साथ।"),
    who: b("Site Engineer, Site Accountant", "साइट इंजीनियर, साइट अकाउंटेंट"),
    href: "/equipment",
    routes: ["/equipment"],
    steps: [
      b("Equipment & Diesel → New Equipment. Enter the name and code, and say if it is owned or rented.", "मशीनरी और डीज़ल → नई मशीन। नाम और कोड भरें, और बताएँ खुद की है या किराये की।"),
      b("Every day, press + Usage beside the machine.", "रोज़ मशीन के सामने '+ आज का काम' दबाएँ।"),
      b("Enter the start and stop reading, trips, and the diesel filled.", "शुरू और बंद की रीडिंग, फेरे और भरा हुआ डीज़ल लिखें।"),
      b("Open the machine to see its full log and total diesel.", "मशीन खोलकर पूरा लॉग और कुल डीज़ल देखें।"),
    ],
    marks: [b("Add a machine or vehicle", "मशीन या गाड़ी जोड़ें"), b("Enter today's hours and diesel", "आज के घंटे और डीज़ल भरें"), b("Download the list", "सूची डाउनलोड करें")],
  },
  {
    key: "attendance",
    group: "people",
    title: b("Attendance", "हाज़िरी"),
    summary: b("Staff mark their own attendance on the phone with a selfie and location. The office can correct any day.", "स्टाफ फोन से सेल्फी और लोकेशन के साथ खुद हाज़िरी लगाता है। ऑफिस किसी भी दिन को सुधार सकता है।"),
    who: b("All staff, HO Admin", "सभी स्टाफ, HO एडमिन"),
    href: "/payroll/attendance",
    routes: ["/payroll/attendance", "/payroll/me/attendance", "/punch", "/payroll/live"],
    steps: [
      b("Staff open Punch on the phone, allow location and camera, and punch in.", "स्टाफ फोन पर 'हाज़िरी लगाएँ' खोलें, लोकेशन और कैमरा चालू करें और हाज़िरी लगाएँ।"),
      b("In the evening they punch out. Hours and overtime are counted.", "शाम को 'काम खत्म' दबाएँ। घंटे और ओवरटाइम अपने आप जुड़ते हैं।"),
      b("The office sees everyone in Attendance → Day. P, HD and A can be changed there.", "ऑफिस हाज़िरी → दिन में सबको देखता है। P, HD और A वहीं बदल सकते हैं।"),
      b("Muster shows the full month and can be downloaded.", "मस्टर में पूरा महीना दिखता है और डाउनलोड होता है।"),
    ],
    marks: [b("Pick the date", "तारीख चुनें"), b("The whole month", "पूरा महीना"), b("Mark everyone present", "सबकी हाज़िरी एक साथ")],
  },
  {
    key: "payroll",
    group: "people",
    title: b("Monthly payroll", "महीने की सैलरी"),
    summary: b("Salary is worked out from attendance, leave, overtime, loans and claims. You check it, approve it and pay it.", "सैलरी हाज़िरी, छुट्टी, ओवरटाइम, लोन और खर्च से अपने आप निकलती है। आप जांचें, मंज़ूर करें और दें।"),
    who: b("HO Accounts, HO Admin", "HO अकाउंट्स, HO एडमिन"),
    href: "/payroll/run",
    routes: ["/payroll", "/payroll/run"],
    steps: [
      b("Add people in Staff first, with salary, shift and bank details.", "पहले स्टाफ में लोगों को सैलरी, शिफ्ट और बैंक जानकारी के साथ जोड़ें।"),
      b("Attendance & Payroll → Monthly Payroll → Process Payroll, and pick the month.", "हाज़िरी और सैलरी → महीने की सैलरी → सैलरी बनाएँ, फिर महीना चुनें।"),
      b("Open the run and check each person. Add a bonus or deduction if needed.", "सूची खोलकर हर व्यक्ति देखें। ज़रूरत हो तो बोनस या कटौती जोड़ें।"),
      b("Approve and record the payment. Everyone gets a payslip under My Payslips.", "मंज़ूर करके पेमेंट दर्ज करें। सबको 'मेरी सैलरी स्लिप' में स्लिप मिल जाती है।"),
    ],
    tips: [b("Clear pending leave and claims first. The page shows how many are left.", "पहले बाकी छुट्टी और खर्च निपटाएँ। पेज पर गिनती दिखती है।")],
    marks: [b("Start this month", "इस महीने की शुरुआत"), b("Clear these first", "पहले इन्हें निपटाएँ"), b("Open a month", "महीना खोलें")],
  },
  {
    key: "accounts",
    group: "accounts",
    title: b("Accounts, bank and reports", "अकाउंट्स, बैंक और रिपोर्ट"),
    summary: b("Bills, payments, bank and GST in one place. Site expenses and purchases arrive here on their own.", "बिल, पेमेंट, बैंक और GST एक जगह। साइट का खर्च और खरीद यहाँ अपने आप आते हैं।"),
    who: b("HO Accounts", "HO अकाउंट्स"),
    href: "/vyapar",
    routes: ["/vyapar"],
    steps: [
      b("Add Sale makes a client bill. Add Purchase enters a vendor's bill.", "बिक्री जोड़ें से ग्राहक का बिल बनता है। खरीद जोड़ें से वेंडर का बिल भरता है।"),
      b("Cash & Bank keeps each bank account, cheque and loan with its running balance.", "कैश और बैंक में हर खाता, चेक और लोन बैलेंस के साथ रहता है।"),
      b("Vendors & Customers shows who owes you and whom you owe, with a full statement.", "वेंडर और ग्राहक में दिखता है किससे लेना है और किसे देना है, पूरे स्टेटमेंट के साथ।"),
      b("Reports has Day Book, Profit And Loss, GSTR-1, GSTR-2, GSTR-3B and more, as Excel or PDF.", "रिपोर्ट में रोज़नामचा, लाभ-हानि, GSTR-1, GSTR-2, GSTR-3B और बहुत कुछ है, Excel या PDF में।"),
    ],
    marks: [b("Client bill", "ग्राहक का बिल"), b("Vendor bill", "वेंडर का बिल"), b("All reports", "सभी रिपोर्ट"), b("Bank and cash", "बैंक और नकद")],
  },
  {
    key: "tenders",
    group: "project",
    title: b("Tenders", "टेंडर"),
    summary: b("Follow each tender from the portal to the work order, with EMD, papers and your likely profit.", "हर टेंडर को पोर्टल से वर्क ऑर्डर तक देखें, EMD, कागज़ और संभावित मुनाफे के साथ।"),
    who: b("HO Admin, tender team", "HO एडमिन, टेंडर टीम"),
    href: "/tender/pipeline",
    routes: ["/tender"],
    steps: [
      b("Tenders → Pipeline → New tender. Enter the department, tender ID and due date.", "टेंडर → पाइपलाइन → नया टेंडर। विभाग, टेंडर आईडी और आखिरी तारीख भरें।"),
      b("Move it along as work happens: Sorting, Research, Applied, Won or Lost.", "काम के साथ आगे बढ़ाएँ: छंटाई, जांच, भरा गया, जीता या हारा।"),
      b("Health Analysis prices each BOQ item and shows the profit at your bid %.", "लागत और मुनाफा जांच हर BOQ आइटम की लागत जोड़कर आपके भाव पर मुनाफा दिखाती है।"),
      b("Won it? Press Create project and the BOQ comes along.", "जीत गए? प्रोजेक्ट बनाएँ दबाएँ, BOQ साथ आ जाएगा।"),
    ],
    marks: [b("Add a tender", "टेंडर जोड़ें"), b("Cost and profit check", "लागत और मुनाफा जांच"), b("EMD paid and to recover", "दी गई और वापस लेनी EMD")],
  },
  {
    key: "master",
    group: "office",
    title: b("Master data: vendors and items", "मास्टर डेटा: वेंडर और आइटम"),
    summary: b("Add a vendor or item once and use it everywhere: PO, Work Order, bills and stock.", "वेंडर या आइटम एक बार जोड़ें और हर जगह इस्तेमाल करें: PO, वर्क ऑर्डर, बिल और स्टॉक।"),
    who: b("HO Procurement, Site Accountant", "HO खरीद, साइट अकाउंटेंट"),
    href: "/library",
    routes: ["/library", "/vyapar/items", "/vyapar/parties"],
    steps: [
      b("Master Data → + Add Party. Enter the name, phone, GST number and bank details.", "मास्टर डेटा → + पार्टी जोड़ें। नाम, फोन, GST नंबर और बैंक जानकारी भरें।"),
      b("Have a visiting card or GST certificate? Scan it and the form fills itself.", "विज़िटिंग कार्ड या GST सर्टिफिकेट है? स्कैन करें, फॉर्म भर जाएगा।"),
      b("Choose Item Master in the same box to add items with unit and rate.", "उसी बॉक्स में आइटम मास्टर चुनकर यूनिट और दर के साथ आइटम जोड़ें।"),
    ],
    marks: [b("Vendors, items or categories", "वेंडर, आइटम या श्रेणी"), b("Add a vendor", "वेंडर जोड़ें")],
  },
  {
    key: "settings",
    group: "office",
    title: b("People, access and approval steps", "लोग, अनुमति और मंज़ूरी के स्तर"),
    summary: b("Decide who can see what, and who approves what, in which order.", "तय करें कौन क्या देख सकता है, और किस क्रम में कौन मंज़ूरी देगा।"),
    who: b("HO Admin", "HO एडमिन"),
    href: "/settings",
    routes: ["/settings"],
    steps: [
      b("Settings → Roles & Access. Make a role for each post: Site Engineer, Site Accountant, Project Manager.", "सेटिंग → भूमिका और अनुमति। हर पद की भूमिका बनाएँ: साइट इंजीनियर, साइट अकाउंटेंट, प्रोजेक्ट मैनेजर।"),
      b("Tick View, Create or Edit for each part of the app, then save.", "ऐप के हर हिस्से के लिए देखें, बनाएँ या बदलें चुनें, फिर सेव करें।"),
      b("Settings → Multi Level Approval. Pick Purchase Order, add step 1 and step 2, then save.", "सेटिंग → कई स्तर की मंज़ूरी। परचेज ऑर्डर चुनें, स्तर 1 और 2 जोड़ें, फिर सेव करें।"),
      b("Use Test a chain to see who a request would go to.", "Test a chain से देखें रिक्वेस्ट किसके पास जाएगी।"),
    ],
    marks: [b("What each post can do", "हर पद क्या कर सकता है"), b("Who approves, in order", "कौन मंज़ूर करेगा, क्रम से")],
  },
];

/** The topic for a page: the longest route the path sits under. */
export function topicFor(pathname: string): GuideTopic {
  let best = GUIDE_TOPICS[0];
  let length = 0;
  for (const topic of GUIDE_TOPICS) {
    for (const route of topic.routes) {
      const hit = pathname === route || (route !== "/" && pathname.startsWith(`${route}/`));
      if (hit && route.length > length) {
        best = topic;
        length = route.length;
      }
    }
  }
  return best;
}
