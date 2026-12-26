import type { Both } from "./topics";

/** What is being added next. Plain promises only: what it will do for the user, no dates. */
export interface Upcoming {
  key: "bank" | "dcr" | "tax" | "gst" | "ageing" | "price" | "vehicle" | "limits" | "retention";
  title: Both;
  body: Both;
}

const b = (en: string, hi: string): Both => ({ en, hi });

export const BANKS = ["ICICI Bank", "Axis Bank", "HDFC Bank", "SBI", "Kotak"];

export const BANK_FEATURE = {
  title: b("Pay vendors straight from your bank", "सीधे अपने बैंक से वेंडर को पेमेंट"),
  body: b(
    "Connect your company's bank account once. After a payment is approved, press Pay and the money goes to the vendor. No logging in to the bank, no typing account numbers again.",
    "कंपनी का बैंक खाता एक बार जोड़ें। पेमेंट मंज़ूर होने के बाद Pay दबाएँ और पैसा वेंडर को चला जाएगा। न बैंक में लॉग इन, न बार-बार खाता नंबर भरना।",
  ),
  points: [
    b("One press after approval", "मंज़ूरी के बाद एक बटन"),
    b("Many vendors in one go", "एक साथ कई वेंडर"),
    b("Bill marked paid with the bank reference", "बैंक रेफरेंस के साथ बिल 'दिया हुआ'"),
    b("Bank balance always matches", "बैंक बैलेंस हमेशा मिलता है"),
  ],
};

export const UPCOMING: Upcoming[] = [
  { key: "dcr", title: b("Daily Cash Report (DCR)", "रोज़ की कैश रिपोर्ट (DCR)"), body: b("Opening cash, spent today and cash left for each project, on one page, every evening.", "हर प्रोजेक्ट का शुरुआती नकद, आज का खर्च और बचा नकद, एक पेज पर, हर शाम।") },
  { key: "limits", title: b("Approval by amount", "रकम के हिसाब से मंज़ूरी"), body: b("Small POs and Work Orders finish with the Project Manager. Bigger ones go on to the head office.", "छोटे PO और वर्क ऑर्डर प्रोजेक्ट मैनेजर पर पूरे। बड़े हेड ऑफिस तक जाएँगे।") },
  { key: "tax", title: b("Tax invoice reminders", "टैक्स इनवॉइस की याद"), body: b("Paid but no tax invoice yet? The PO stays pending and the site is reminded until it is added.", "पेमेंट हुआ पर टैक्स इनवॉइस नहीं? जोड़ने तक PO बाकी दिखेगा और साइट को याद दिलाया जाएगा।") },
  { key: "gst", title: b("GST number check", "GST नंबर की जांच"), body: b("Type a vendor's GST number and see the firm's name and status from the GST portal.", "वेंडर का GST नंबर लिखें और GST पोर्टल से फर्म का नाम और स्थिति देखें।") },
  { key: "price", title: b("Item price tracker", "आइटम भाव ट्रैकर"), body: b("See what each vendor charged for cement or steel over time, before you place the next order.", "अगला ऑर्डर देने से पहले देखें किस वेंडर ने सीमेंट या स्टील किस भाव पर दिया।") },
  { key: "ageing", title: b("Stock ageing", "स्टॉक कितना पुराना"), body: b("Know which material has been lying in the store for 30, 60 or 90 days.", "जानें कौन सा सामान स्टोर में 30, 60 या 90 दिन से पड़ा है।") },
  { key: "vehicle", title: b("Insurance and RTO reminders", "बीमा और RTO की याद"), body: b("Get told before a vehicle's insurance, fitness or permit runs out.", "गाड़ी का बीमा, फिटनेस या परमिट खत्म होने से पहले सूचना पाएँ।") },
  { key: "retention", title: b("Retention and deposit tracker", "रिटेंशन और डिपॉजिट ट्रैकर"), body: b("Retention, security deposit, TDS and GST-TDS held by each client, and when each is due back.", "हर ग्राहक के पास रुका रिटेंशन, सिक्योरिटी डिपॉजिट, TDS और GST-TDS, और वापसी कब है।") },
];
