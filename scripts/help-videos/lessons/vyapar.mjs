/** Vyapar (Accounts) — billing, payments, cash and reports. Labels from work/pagemap.json. */
const moduleLabel = "Vyapar (Accounts)";
const topicKey = "vyapar";

/** Open a document list, show its filters, open its Add form and close it again. */
const docScene = (url, chapter, say, add) => ({ url, chapter, say, do: [{ show: "This Year" }, { click: add }, { wait: 1800 }, { press: "Escape" }] });

export default [
  {
    slug: "parties-items",
    topicKey, moduleLabel, kicker: "Vyapar",
    title: "Vyapar home, parties and items",
    subtitle: "Your customers and suppliers, and the things you buy and sell",
    covers: ["/vyapar", "/vyapar/parties", "/vyapar/parties/settings", "/vyapar/items", "/vyapar/items/settings", "/vyapar/utilities/import-items", "/vyapar/utilities/import-parties", "/vyapar/utilities/bulk-items", "/vyapar/items/bulk"],
    scenes: [
      { url: "/vyapar", chapter: "Business overview", say: "Vyapar is the accounts module. The home page shows the business at a glance: sales this month, money to collect and pay, and your most used reports. The menu on the left is grouped into Sale, Purchase and Expense, Cash and Bank, and Utilities.", do: [{ show: "Sale" }, { show: "Purchase & Expense" }, { show: "Cash & Bank" }] },
      { url: "/vyapar/parties", chapter: "Parties", say: "Parties are your customers, suppliers and subcontractors. Each party shows its balance: what they owe you or you owe them. Open a party to see every transaction with them. Groups put parties together, such as all cement suppliers.", do: [{ show: "Search Party Name" }, { show: "Add Party" }, { show: "Groups 5" }] },
      { url: "/vyapar/parties/settings", chapter: "Party settings", say: "Party settings turn on party grouping, shipping addresses, payment reminders and your own extra fields.", do: [{ show: "Enable Payment Reminder" }] },
      { url: "/vyapar/items", chapter: "Items", say: "Items are the products and services you buy and sell, with their HSN code, GST rate, price and stock. Add Item creates one; selecting an item shows its stock movements.", do: [{ show: "Add Item" }, { show: "SERVICES" }, { show: "CATEGORY" }] },
      { url: "/vyapar/items/settings", chapter: "Item settings", say: "Item settings choose which item fields you use, such as category, wholesale price, barcode and stock maintenance.", do: [{ show: "Stock Maintenance" }] },
      { url: "/vyapar/utilities/import-items", chapter: "Import from Excel", say: "Under Utilities you can import items or parties from Excel. Download the template, fill it in, and start the import.", do: [{ show: "Download template" }] },
      { url: "/vyapar/items/bulk", chapter: "Bulk update", say: "Bulk Update Items changes prices, stock or GST for many items at once.", do: [{ show: "Pricing" }, { show: "Stock" }] },
    ],
  },
  {
    slug: "sale-invoice",
    topicKey, moduleLabel, kicker: "Vyapar · Sale",
    title: "Make a sale invoice and receive payment",
    subtitle: "Invoices, payment-in, and seeing what is unpaid",
    covers: ["/vyapar/sale", "/vyapar/payment-in"],
    scenes: [
      { url: "/vyapar/sale", chapter: "Sale invoices", say: "Sale Invoices lists every invoice you have raised. Filter by date, or by unpaid, partly paid and paid.", do: [{ show: "This Year" }, { click: "Unpaid" }, { click: "All" }] },
      { chapter: "Add a sale", say: "Add Sale opens the invoice form. Pick the party, add items with quantity and rate; GST and totals are worked out for you. Record any amount received, then save and print or share the PDF.", do: [{ click: "Add Sale" }, { wait: 2500 }, { press: "Escape" }] },
      { url: "/vyapar/payment-in", chapter: "Payment-In", say: "When a customer pays later, record it as a Payment-In against their invoices. Their balance and the invoice status update at once.", do: [{ click: "Add Payment-In" }, { wait: 1800 }, { press: "Escape" }] },
    ],
  },
  {
    slug: "sale-documents",
    topicKey, moduleLabel, kicker: "Vyapar · Sale",
    title: "Estimates, proforma, sale orders, challans and returns",
    subtitle: "Every sale document before and after the invoice",
    covers: ["/vyapar/estimate", "/vyapar/proforma", "/vyapar/sale-order", "/vyapar/delivery-challan", "/vyapar/sale-return"],
    scenes: [
      docScene("/vyapar/estimate", "Estimate or quotation", "An estimate or quotation is a price offer. It does not touch your accounts. When the customer agrees, convert it into a sale order or an invoice.", "Add Estimate"),
      docScene("/vyapar/proforma", "Proforma invoice", "A proforma invoice is sent before supply, often to get an advance. It is not booked in the accounts until you convert it.", "Add Proforma"),
      docScene("/vyapar/sale-order", "Sale order", "A sale order records what the customer has ordered, so you can track what is still to be delivered and billed.", "Add Sale Order"),
      docScene("/vyapar/delivery-challan", "Delivery challan", "A delivery challan goes with goods sent to a customer or a site, before or without an invoice.", "Add Delivery Challan"),
      docScene("/vyapar/sale-return", "Sale return or credit note", "A credit note records goods returned by a customer, or a reduction in what they owe. It lowers their balance.", "Add Credit Note"),
    ],
  },
  {
    slug: "purchase-expense",
    topicKey, moduleLabel, kicker: "Vyapar · Purchase",
    title: "Purchase bills, orders, returns and expenses",
    subtitle: "Recording what you buy and spend",
    covers: ["/vyapar/purchase", "/vyapar/purchase-order", "/vyapar/purchase-return", "/vyapar/expenses"],
    scenes: [
      { url: "/vyapar/purchase", chapter: "Purchase bills", say: "Purchase Bills records what suppliers have billed you. Add Purchase enters a bill by hand, or Upload Bill reads a photo or PDF of the bill for you.", do: [{ show: "Upload Bill" }, { click: "Add Purchase" }, { wait: 1800 }, { press: "Escape" }] },
      { url: "/vyapar/purchase-order", chapter: "Purchase orders", say: "A purchase order is sent to a supplier before buying. It can need approval; the tabs show what is waiting on you, pending, approved or rejected.", do: [{ show: "Waiting on me" }, { show: "Add Purchase Order" }] },
      docScene("/vyapar/purchase-return", "Purchase return or debit note", "A debit note records goods you returned to a supplier, or an amount they owe back.", "Add Debit Note"),
      { url: "/vyapar/expenses", chapter: "Expenses", say: "Expenses are costs without a supplier bill, such as electricity, fuel or food on site, sorted into categories so you can see where the money goes.", do: [{ show: "Categories" }, { show: "Add Expense" }] },
    ],
  },
  {
    slug: "payments-cash-bank",
    topicKey, moduleLabel, kicker: "Vyapar · Cash & Bank",
    title: "Payments, bank, cash, cheques and loans",
    subtitle: "Every rupee received and paid, and where it sits",
    covers: ["/vyapar/payment-out", "/vyapar/payments", "/vyapar/payment-request", "/vyapar/bank", "/vyapar/cash", "/vyapar/cheques", "/vyapar/loans", "/vyapar/party-transfer"],
    scenes: [
      { url: "/vyapar/payment-out", chapter: "Payment-Out", say: "Payment-Out records money you pay to a supplier, against their bills.", do: [{ show: "Add Payment-Out" }] },
      { url: "/vyapar/payment-request", chapter: "Payment requests", say: "A payment request asks for a payment to be approved before it is made. Payables shows what you owe; propose a payment and it goes for approval.", do: [{ show: "Payables" }, { show: "Add Payment Request" }] },
      { url: "/vyapar/payments", chapter: "All payments", say: "Cash and Bank payments lists every payment in and out together, so you can search one by party or mode.", do: [{ show: "Received" }, { show: "Paid" }] },
      { url: "/vyapar/bank", chapter: "Bank accounts", say: "Bank Accounts shows each account's balance and its transactions. Add Bank adds an account; deposits, withdrawals and transfers are recorded here.", do: [{ show: "Add Bank" }] },
      { url: "/vyapar/cash", chapter: "Cash in hand", say: "Cash In Hand is your cash book. Adjust Cash records cash added or taken out.", do: [{ show: "Adjust Cash" }] },
      { url: "/vyapar/cheques", chapter: "Cheques", say: "Cheques tracks cheques received and given until they clear. Open shows the ones still pending.", do: [{ show: "Open" }, { show: "Closed" }] },
      { url: "/vyapar/loans", chapter: "Loan accounts", say: "Loan Accounts records loans the business has taken, with each repayment.", do: [{ show: "Add Loan" }] },
      { url: "/vyapar/party-transfer", chapter: "Party to party transfer", say: "Party To Party Transfer moves a balance from one party to another, without cash changing hands.", do: [{ show: "New Transfer" }] },
    ],
  },
  {
    slug: "approvals-reports-settings",
    topicKey, moduleLabel, kicker: "Vyapar",
    title: "Vyapar approvals, reports and settings",
    subtitle: "Approving documents, reading your books, and setting up the firm",
    covers: ["/vyapar/approvals", "/vyapar/reports", "/vyapar/settings", "/vyapar/settings/firm-profile"],
    scenes: [
      { url: "/vyapar/approvals", chapter: "Approvals", say: "Vyapar Approvals lists documents and payments waiting on you, and the ones you raised.", do: [{ show: "Waiting on me" }, { show: "Raised by me" }] },
      { url: "/vyapar/reports", chapter: "Reports", say: "Reports covers everything an accountant needs: sale and purchase reports, the day book, profit and loss, cash flow, expense reports, GST reports and party statements.", do: [{ show: "Profit And Loss" }, { show: "Day Book" }, { scroll: 400 }] },
      { url: "/vyapar/settings", chapter: "Settings", say: "Vyapar settings control how documents work: general options, transactions, parties, items, printing and shortcuts. Save Changes when done.", do: [{ click: "TRANSACTION" }, { click: "PRINT" }, { show: "Save Changes" }] },
      { url: "/vyapar/settings/firm-profile", chapter: "Firm profile", say: "The firm profile holds your company name, address, GSTIN, logo and the note printed on every invoice.", do: [{ show: "Upload" }, { show: "Save" }] },
    ],
  },
];
