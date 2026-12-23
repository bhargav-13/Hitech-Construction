/**
 * Hindi narration for every lesson. Keys are "<lesson file>/<slug>"; scenes are in the same order
 * as the English lesson. Button and screen names stay in English, because that is what the screen shows.
 * The English text stays on screen as subtitles.
 */
export default {
  outro: "बस, इतना ही. यह वीडियो और लिखे हुए स्टेप्स आपको Help में कभी भी मिल जाएंगे.",
  lessons: {
    "more/asset": {
      intro: "Asset: टूल्स दीजिए और वापस लीजिए. Asset register, assign, return और transfer.",
      scenes: [
        "Asset कंपनी के अपने टूल्स और उपकरणों का रजिस्टर है, जैसे लेवल मशीन और टोटल स्टेशन. हर लाइन में दिखता है कि कुल कितने हैं, कितने किसी को दिए गए हैं और कितने खाली हैं. New Asset से नया asset जुड़ता है.",
        "Asset खोलिए तो दिखता है कि अभी किसके पास है और उसका पूरा इतिहास. Assign से किसी व्यक्ति या साइट को दीजिए, Return से उसकी हालत के साथ वापस लीजिए, और Transfer से एक से दूसरे को दीजिए.",
      ],
    },
    "more/equipment": {
      intro: "Equipment: साइट पर मशीनें और उनका चलना. अपनी या किराए की मशीनें, deployment और usage.",
      scenes: [
        "Equipment में आपकी साइट पर काम कर रही सारी मशीनें दिखती हैं, अपनी या किराए की, साथ में vendor, मशीन कहां है, और उसके घंटे और किलोमीटर. New Equipment से नई मशीन जुड़ती है, और plus Usage से रीडिंग दर्ज होती है.",
        "मशीन खोलिए तो दिखता है कि वह किन साइटों पर भेजी गई और हर usage entry. Deploy से उसे साइट पर भेजिए, और Usage से दर्ज कीजिए कि कितने घंटे या किलोमीटर चली, ताकि चलाने का खर्च निकाला जा सके.",
      ],
    },
    "more/approvals": {
      intro: "आपका approvals inbox. आपका इंतज़ार कर रही हर चीज़, हर module से, एक ही जगह.",
      scenes: [
        "Approvals में सभी modules से आपकी मंज़ूरी का इंतज़ार कर रही हर request इकट्ठा होती है: tender submission, purchase order, payment, छुट्टी और भी बहुत कुछ. एक खोलिए, उसकी जानकारी और approval chain देखिए, फिर approve कीजिए, reject कीजिए या वापस भेजिए.",
        "Raised by me में आपकी भेजी हुई requests दिखती हैं और हर एक कहां तक पहुंची. All pending में वे सारी खुली requests दिखती हैं जो आप देख सकते हैं.",
      ],
    },
    "more/audit": {
      intro: "Audit log: किसने क्या बदला. हर create, update, delete और sign-in का रिकॉर्ड.",
      scenes: [
        "Audit log ERP में हुआ हर बदलाव दर्ज करता है: किसने किया, कब किया, क्या बदला, और किस IP address से. ऊपर की गिनती create, update, delete और login दिखाती है.",
        "कोई एक बदलाव ढूंढने के लिए project, व्यक्ति, action, record के प्रकार और तारीख से filter कीजिए, फिर लाइन खोलिए तो पुरानी और नई वैल्यू साथ साथ दिखती हैं. Export या PDF से लिस्ट सेव होती है.",
      ],
    },
    "more/library": {
      intro: "Library: parties, पुराने tenders और materials. सबके काम की जानकारी एक जगह.",
      scenes: [
        "Library सबके काम की जानकारी देखने की एक जगह है. Party library में staff, मज़दूर, client और vendor उनके contact और rating के साथ, table या grid में दिखते हैं.",
        "ऊपर के मेनू से दूसरी library चुनिए: पुराने tenders, materials और material categories. कुछ भी कॉपी नहीं होता; हर library उसी module से पढ़ती है जिसका वह डेटा है.",
      ],
    },
    "more/templates": {
      intro: "Templates: आप जो भी PDF प्रिंट करते हैं उसकी डिज़ाइन. Invoice, order, letter और report, live preview के साथ.",
      scenes: [
        "Templates तय करता है कि हर PDF कैसा दिखेगा. बाईं ओर से document चुनिए: sale invoice, purchase order, work order, RFQ, या HR letter जैसे offer या appointment letter.",
        "Header, क्या प्रिंट होगा, लिखावट, terms and conditions, हस्ताक्षर और footer बदलिए. दाईं ओर का preview असली PDF है, जो आपके लिखते ही फिर से बनता है. ठीक लगे तो Save कीजिए.",
      ],
    },
    "overview/find-your-way": {
      intro: "Hi-Tech ERP में रास्ता ढूंढिए. Sign in, dashboard, sidebar, search और notifications.",
      scenes: [
        "आपके administrator ने जो email और password दिया है उससे sign in कीजिए. अगर आप एक से ज़्यादा कंपनी के लिए काम करते हैं, तो sidebar के ऊपर के company switch से तय होता है कि किस कंपनी के records पर काम करना है.",
        "Sign in के बाद आप dashboard पर आते हैं. आप जो modules खोल सकते हैं, उनमें आज आपको क्या देखना है वह यहां दिखता है.",
        "बाईं ओर के sidebar में वे सारे modules हैं जो आपका role खोल सकता है: Tender, Project, Taskopad, Vyapar, Procurement, Payroll, Warehouse और भी. Module पर hover कीजिए या खोलिए तो उसकी screens दिखती हैं.",
        "ऊपर का project filter पेज को एक project तक सीमित कर देता है, ताकि लिस्ट और टोटल सिर्फ़ उस साइट के दिखें.",
        "Search everything से कहीं से भी party, bill, tender या व्यक्ति ढूंढा जा सकता है. Control और K दबाइए, या माइक दबाकर बोलकर ढूंढिए.",
        "घंटी notifications दिखाती है, जैसे आपका इंतज़ार कर रहे approvals और HR के संदेश. ऊपर दाईं ओर आपकी profile है, जहां से password बदलता है या sign out होता है.",
      ],
    },
    "overview/punch-and-todo": {
      intro: "Punch in कीजिए और to-do लिस्ट रखिए. अपनी हाज़िरी लगाइए और अपने छोटे काम याद रखिए.",
      scenes: [
        "Punch से आप अपनी हाज़िरी लगाते हैं. काम शुरू करें तब punch in और खत्म करें तब punch out. Mobile app में हर punch के साथ selfie और location दर्ज होती है.",
        "To-Do आपकी अपनी लिस्ट है. याद रखने वाले छोटे काम जोड़िए और हो जाएं तो टिक कीजिए. जो काम किसी और को करना है वह Taskopad में डालिए, जहां उसे assign और approve किया जा सके.",
      ],
    },
    "payroll/setup-policies": {
      intro: "Shift, छुट्टियां और leave सेट कीजिए. Payroll चलने से पहले हर staff को दी जाने वाली policies.",
      scenes: [
        "यह Payroll dashboard है: आज की हाज़िरी का हिसाब, जन्मदिन, नए जुड़े लोग, और आपका इंतज़ार कर रही requests. बाईं ओर के मेनू में Payroll की सारी screens हैं.",
        "Setup में बार बार इस्तेमाल होने वाली policies हैं. हर एक को एक बार बनाइए, फिर लोगों को assign कीजिए. चलिए क्रम से देखते हैं.",
        "Shift काम के घंटे, देर से आने का grace time, और दिन कब आधा गिना जाए, यह तय करती है. New Shift से नई shift बनती है, और हर staff को एक shift दी जाती है.",
        "Holiday policy साल की छुट्टियों की लिस्ट है. ऑफिस staff और साइट staff अलग लिस्ट रख सकते हैं, जैसे सरकारी छुट्टियां और साइट की छुट्टियां.",
        "Leave policy बताती है कि व्यक्ति को कौन सी छुट्टी मिलती है, साल में कितने दिन, और बची हुई छुट्टी आगे जाती है या नहीं.",
        "Work locations नक्शे पर आपके ऑफिस और साइट हैं. Mobile app का punch व्यक्ति की location से मिलाया जाता है, जिससे पता चलता है कि किसने साइट के बाहर से punch किया.",
      ],
    },
    "payroll/setup-salary": {
      intro: "Salary structure, payslip और staff की जानकारी. कमाई और कटौती, payslip डिज़ाइन, categories, custom fields और documents.",
      scenes: [
        "Salary components हर payslip पर कमाई और कटौती हैं. हर एक CTC, basic या gross का प्रतिशत होता है, या एक तय रकम. Save default template से यह नए staff के लिए शुरुआती structure बन जाता है.",
        "Tax profiles में income tax regime और declarations होते हैं, जिनसे हर महीने कितना tax कटेगा यह निकलता है.",
        "Payslip Design तय करता है कि PDF payslip में क्या दिखेगा. सेटिंग बदलिए और save करने से पहले sample PDF देख लीजिए.",
        "Staff categories, जैसे ऑफिस staff और साइट staff, लोगों को filter, हाज़िरी और payroll run के लिए समूह में रखती हैं.",
        "Custom fields से हर staff profile में आपकी अपनी जानकारी जुड़ती है, जैसे blood group या वर्दी का साइज़.",
        "Organisation documents वे फ़ाइलें हैं जो हर कर्मचारी पढ़ सकता है, जैसे छुट्टी के नियम या safety handbook. ये हर किसी के inbox में दिखती हैं.",
      ],
    },
    "payroll/staff": {
      intro: "Staff लिस्ट और payroll profile. लोगों को ढूंढिए, उनका setup पूरा कीजिए और वेतन की जानकारी रखिए.",
      scenes: [
        "Staff लिस्ट में payroll पर सभी लोग उनकी posting, department, home site और वेतन के साथ दिखते हैं. नए लोग Settings से जुड़ते हैं; यहां उनकी payroll जानकारी पूरी होती है.",
        "Show pending setup उन लोगों को दिखाता है जिनकी profile अधूरी है. Import और Bulk Actions से कई लोग एक साथ अपडेट होते हैं, और Export से लिस्ट डाउनलोड होती है.",
        "Payroll profile के चार स्टेप हैं: नौकरी की जानकारी, shift और policies, वेतन, और bank details के साथ documents. Finish से सेव होता है और व्यक्ति payroll run के लिए तैयार हो जाता है.",
      ],
    },
    "payroll/attendance": {
      intro: "हाज़िरी, live map और सुधार. रोज़ की हाज़िरी, एक व्यक्ति का महीना, और staff अभी कहां है.",
      scenes: [
        "Attendance आज के दिन से खुलता है. हर लाइन में punch in और out का समय, selfie, घंटे और दिन का वेतन दिखता है. तीर से दिन बदलिए.",
        "दिन लगाने या सुधारने के लिए Mark कॉलम में code चुनिए: हाज़िर, गैरहाज़िर, आधा दिन, छुट्टी या week off. Mark all present और Bulk Add Attendance से पूरी साइट का समय बचता है.",
        "Muster पूरे महीने को एक grid में दिखाता है, हर व्यक्ति की एक लाइन, Excel या PDF में export करने के लिए तैयार.",
        "व्यक्ति खोलिए तो उसका महीना calendar की तरह टोटल के साथ दिखता है: हाज़िर, गैरहाज़िर, आधे दिन, paid leave, overtime और payable days. यहीं से Sunday adjustment की request भी होती है.",
        "Live map दिखाता है कि shift पर मौजूद staff अभी कहां है, mobile app के tracker से, और जो साइट के बाहर है या अपडेट नहीं हो रहा उसे अलग दिखाता है.",
      ],
    },
    "payroll/leave": {
      intro: "छुट्टी और Sunday adjustment मंज़ूर कीजिए. हर छुट्टी की request के लिए एक ही कतार.",
      scenes: [
        "Leave में छुट्टी और Sunday adjustment की हर request दिखती है. Needs my approval सिर्फ़ आपका इंतज़ार कर रही requests दिखाता है.",
        "हर request में व्यक्ति, तारीख, छुट्टी का प्रकार, कारण और approval chain दिखती है. चाहें तो note लिखिए और Approve या Reject चुनिए. मंज़ूर छुट्टी हाज़िरी में अपने आप लग जाती है.",
        "बाकी tabs में pending, approved, rejected और cancelled requests हैं, ताकि कोई भी पुराना फ़ैसला देखा जा सके.",
      ],
    },
    "payroll/run-payroll": {
      intro: "Payroll चलाइए और payment दर्ज कीजिए. महीने का वेतन, payslips और payments ledger.",
      scenes: [
        "Payroll run हर व्यक्ति का महीने का वेतन हाज़िरी, छुट्टी, loan और reimbursement से निकालता है: payable days, कमाई, कटौती, tax और net वेतन.",
        "Inputs जांचिए, ज़रूरत हो तो Payroll Conditions बदलिए, और किसी भी सुधार के बाद Regenerate दबाइए. आंकड़े सही हों तो महीना Lock कीजिए ताकि बदल न सके, फिर payslips भेजिए.",
        "Payments staff को दिए गए पैसों का रिकॉर्ड है: वेतन, advance, bonus और adjustments. Add Payment से एक दर्ज होता है, और Sync to Vyapar उन्हें हिसाब में भेजता है. यहां से पैसे नहीं जाते, यह सिर्फ़ रिकॉर्ड है.",
      ],
    },
    "payroll/loans-claims-work": {
      intro: "Loan, reimbursement और नग के हिसाब का काम. वेतन से वसूल होने वाले advance, खर्च के claim, और नग के हिसाब से भुगतान.",
      scenes: [
        "Loans and advances में व्यक्ति को दिए पैसे और हर महीने वेतन से कितना वसूल होगा यह दर्ज होता है. Payroll run किस्त अपने आप काटता है.",
        "Reimbursements bill के साथ खर्च के claim हैं. यहां approve कीजिए; मंज़ूर claim वेतन के साथ या अलग से दिए जाते हैं.",
        "Work Management नग के हिसाब वाले काम के लिए है. काम की चीज़ों और रेट की सूची रखिए, हर व्यक्ति ने रोज़ कितना काम किया दर्ज कीजिए, और रकम payroll run में दी जाती है.",
      ],
    },
    "payroll/reports-messages": {
      intro: "Reports, broadcasts, staff के सवाल और भी. Payroll reports, staff को संदेश, और उनके सवालों के जवाब.",
      scenes: [
        "Reports में चालीस से ज़्यादा तैयार reports हैं: हाज़िरी, छुट्टी, payroll, statutory, payments और भी. महीना चुनिए, report चुनिए और Generate दबाइए. जो reports बार बार चाहिए उन्हें bookmark कीजिए.",
        "Broadcast staff के लिए संदेश है. यह उनकी घंटी और inbox में पहुंचता है, जैसे छुट्टी की सूचना या साइट safety का नियम.",
        "Staff Queries वे सवाल हैं जो staff Self Service से पूछता है, अंग्रेज़ी, गुजराती या हिंदी में, लिखकर या voice note से. एक खोलिए, जवाब दीजिए, और हल हो जाए तो बंद कीजिए.",
        "Others में HR के और टूल्स हैं: नौकरी के letters, active sessions, cashbook, goals, performance templates, attendance scorecard, job posts, समारोह और greeting cards.",
      ],
    },
    "payroll/self-service": {
      intro: "Self Service: आपकी हाज़िरी, छुट्टी और payslips. हर कर्मचारी खुद क्या कर सकता है.",
      scenes: [
        "Self Service हर कर्मचारी के लिए है. My Attendance आपका महीना दिन के हिसाब से दिखाता है; दिन खोलिए तो आपके punches दिखते हैं.",
        "My Leave में छुट्टी के लिए आवेदन कीजिए, या रविवार को काम करके छुट्टी का दिन adjust कीजिए. आपकी requests और उनके फ़ैसले नीचे दिखते हैं.",
        "My Payslips में महीना lock होने के बाद आपकी payslips देखने या डाउनलोड करने को मिलती हैं.",
        "My Loans दिखाता है कि आपने कितना advance लिया है और अभी कितना वसूल होना बाकी है.",
        "My Reimbursements में खर्च का claim कीजिए. New Claim दबाइए, bill जोड़िए, और उसका approval देखिए.",
        "My Profile में HR के पास मौजूद आपकी निजी, नौकरी और bank की जानकारी दिखती है.",
        "Inbox and Documents में HR के broadcasts, आपके letters और organisation documents हैं.",
        "Query or Problem से HR से कुछ भी पूछिए, अपनी भाषा में, लिखकर या voice note से. जवाब यहीं दिखेगा.",
        "My Greetings में आपको भेजी गई जन्मदिन और anniversary की शुभकामनाएं दिखती हैं.",
      ],
    },
    "procurement/rfq-compare": {
      intro: "Suppliers से भाव मंगाइए और सबसे अच्छा चुनिए. RFQ बनाइए, भाव डालिए और साथ साथ तुलना कीजिए.",
      scenes: [
        "Procurement में माल खरीदा जाता है और contractor रखे जाते हैं, भाव मंगाने से bill चुकाने तक. Dashboard दिखाता है कि हर स्टेप पर क्या खुला है.",
        "RFQ यानी request for quotation, एक ही माल की सूची पर कई suppliers से भाव मंगाता है. RFQ लिस्ट में हर एक का status दिखता है: sent, responses in, या awarded.",
        "नए RFQ में title, project, माल की सूची और किन suppliers से पूछना है, यह चाहिए. Scan indent with AI हाथ से लिखा या छपा indent पढ़कर माल की सूची भर देता है. Save and Send Email सभी suppliers को भेज देता है.",
        "भाव आते ही Comparison उन्हें चीज़ के हिसाब से साथ साथ रखता है, और सबसे सस्ता हाइलाइट होता है. लिखे हुए सारांश के लिए Run AI analysis कीजिए, फिर हर चीज़ award कीजिए, या सब कुछ सबसे सस्ते supplier को दीजिए.",
      ],
    },
    "procurement/purchase-orders-bills": {
      intro: "Purchase order, माल की प्राप्ति, bill और vendor. PO से supplier के bill तक.",
      scenes: [
        "Purchase Orders में हर PO उसके vendor, टोटल और बाकी रकम के साथ दिखता है. Create PO से नया PO बनता है, award हुए RFQ से या साइट की भेजी material request से. Supplier को जाने से पहले PO को approval चाहिए हो सकता है.",
        "Pending to receive वह माल दिखाता है जो मंगाया गया है पर अभी आया नहीं. स्टोर में पहुंचने पर Warehouse में PO के सामने उसकी entry होती है.",
        "Supplier का bill आने पर उसे मंगाए और मिले माल से मिलाया जाता है. Unbilled material वे deliveries दिखाता है जिनका अभी bill नहीं आया.",
        "Vendors में आपके suppliers उनके GSTIN और इतिहास के साथ हैं: हर एक से क्या मंगाया और अभी कितना बाकी है.",
      ],
    },
    "procurement/work-orders": {
      intro: "Contractors के लिए work order. Subcontract काम के लिए scope, रेट, bills और माल.",
      scenes: [
        "Work order किसी काम के लिए contractor को तय रेट पर रखता है, जैसे प्लास्टर या पाइप बिछाना. लिस्ट में हर order उसके contractor, project और status के साथ दिखता है.",
        "नए work order में contractor, project और काम का scope चाहिए: हर चीज़ उसके नाप, मात्रा और रेट के साथ. Scan quotation with AI contractor के quotation से scope भर देता है. Save and Approve कीजिए, या draft सेव कीजिए.",
        "Work order खोलिए तो उसकी चीज़ें, उसके सामने contractor के bills, और उन्हें दिया गया माल दिखता है. Order की कीमत और payment की जानकारी साइड में है.",
      ],
    },
    "project/projects-and-site": {
      intro: "Projects: नया बनाइए और उसका dashboard पढ़िए. Projects लिस्ट, project settings, dashboard और site tab.",
      scenes: [
        "Project में जीता हुआ काम चलाया जाता है. लिस्ट में हर project उसके status के साथ है: ongoing, not started, on hold या completed. नाम, client या शहर से ढूंढिए.",
        "New Project से नया project बनता है: नाम, client, जगह, तारीखें और कीमत. Tender module में Won हुआ tender भी सीधे project बन सकता है.",
        "Project खोलिए तो उसके अंदर काम होता है. काम का हर हिस्सा ऊपर एक tab है. Dashboard tab प्रगति, आया और गया पैसा, और साइट पर कितने लोग हैं, दिखाता है.",
        "Site tab में साइट की अपनी जानकारी है: पता, नक्शे पर जगह और ज़िम्मेदार लोग. ऊपर का Project settings project की जानकारी और status बदलता है.",
      ],
    },
    "project/boq-money": {
      intro: "BOQ, targets, transactions और parties. काम की कीमत, योजना, और आने जाने वाला हर रुपया.",
      scenes: [
        "BOQ tab bill of quantities है: हर काम उसकी मात्रा और रेट के साथ. प्रगति इसके सामने नापी जाती है, और running bills इसी से बनते हैं.",
        "Target तय करता है कि हर हफ़्ते या महीने कितना काम होना चाहिए, ताकि योजना और असल में हुए काम की तुलना हो सके.",
        "Transaction में Vyapar में इस project के सामने दर्ज हर payment और receipt है: client के payment, supplier के bills और साइट के खर्च, ताकि project की नकद स्थिति हमेशा पता रहे.",
        "Party में project से जुड़े सभी लोग हैं: client, suppliers और subcontractors, उन्हें कितना देना या लेना है, उसके साथ.",
      ],
    },
    "project/material-people-files": {
      intro: "Material, staff, हाज़िरी, members, files और activity. साइट पर जो कुछ हो रहा है, tab दर tab.",
      scenes: [
        "Material tab साइट का स्टोर है: मिला माल, दिया गया माल, स्टॉक में माल, और warehouse को भेजी requests.",
        "Staff में इस साइट पर लगाए गए लोग हैं, और Attendance उनके punches से दिखाता है कि रोज़ कौन हाज़िर था.",
        "Members तय करता है कि ERP में यह project कौन खोल सकता है और उसमें क्या कर सकता है. जो member नहीं है उसे project दिखता ही नहीं.",
        "Files project के documents का स्टोर है, drawings, bills और photos के folders के साथ. ERP में कहीं और जोड़ी गई फ़ाइलें, जैसे bill का scan, भी यहां दिखती हैं.",
        "Tender tab उस tender से जोड़ता है जिससे यह project मिला, और Activity में project में हुए हर बदलाव और किसने किया उसकी timeline है.",
      ],
    },
    "settings/members-roles": {
      intro: "Members जोड़िए और तय कीजिए कि हर role क्या कर सकता है. Members, roles और access.",
      scenes: [
        "Settings में administrator लोगों और access को सेट करता है. Roles and Access में हर role है, जैसे site staff या purchase executive, और कितने लोगों के पास वह role है.",
        "Add Member से व्यक्ति जुड़ता है: नाम, email या फ़ोन, role और कंपनी. Login देने के लिए sign-in चालू कीजिए, या सिर्फ़ payroll रिकॉर्ड के लिए बंद रखिए. Payroll की जानकारी बाद में Payroll में पूरी होती है.",
        "New Role से नया role बनता है. Role खोलकर module के हिसाब से चालू कीजिए कि वह क्या देख, बना, बदल, delete और approve कर सकता है. लोगों को सिर्फ़ वही modules और buttons दिखते हैं जिनकी उनके role को अनुमति है.",
      ],
    },
    "settings/approvals-companies-bin": {
      intro: "Approval chain, कंपनियां और recycle bin. कौन क्या मंज़ूर करे, कई firms, और delete हुए records वापस लाना.",
      scenes: [
        "Multi Level Approval हर तरह की request के लिए chain तय करता है, जैसे purchase order, payment या छुट्टी: पहले कौन मंज़ूर करे, फिर कौन, और किस रकम से कम पर approval की ज़रूरत नहीं.",
        "Companies में आपके group की firms हैं. Member एक या ज़्यादा कंपनियों में काम कर सकता है और sidebar से बदल सकता है.",
        "Recycle Bin में सभी modules से delete हुई हर चीज़ रहती है. Super Admin यहां से record वापस ला सकता है.",
      ],
    },
    "taskopad/tasks": {
      intro: "Task बनाइए, assign कीजिए और पूरे कीजिए. Dashboard, task लिस्ट, और list, kanban और calendar view.",
      scenes: [
        "Taskopad ऐसे काम के लिए है जो किसी को करना है और किसी को जांचना है. Dashboard task के आंकड़े, priority tasks, आने वाले या देर हो चुके tasks और हाल की activity दिखाता है.",
        "Tasks में आपको या सबको assign हुआ सब कुछ है. हर लाइन में due date, किसे assign है, status, project, priority और प्रगति दिखती है.",
        "Add Task से नया task बनता है: नाम, कौन करेगा, project, due date, priority और checklist. Photos और documents भी जोड़ सकते हैं.",
        "List, Kanban और Calendar के बीच बदलिए, तो वही tasks लाइनों में, status के कॉलम में, या उनकी तारीख पर दिखते हैं.",
        "काम पूरा होने पर Mark as done ज़रूरत हो तो उसे completion approval के लिए भेजता है. Task को pin कीजिए तो वह लिस्ट में सबसे ऊपर रहता है.",
      ],
    },
    "taskopad/recurring-approvals": {
      intro: "Recurring tasks, approvals, documents और reports. बार बार होने वाला काम, पूरा काम जांचना, और reports.",
      scenes: [
        "Recurring tasks तय समय पर दोहराए जाते हैं, जैसे हफ़्ते की साइट report. मौजूदा task due होने पर series अगला task बनाती है.",
        "Completion Approvals में वे पूरे tasks हैं जो आपको जांचने हैं. Task बंद करने के लिए Approve कीजिए, या comment के साथ वापस भेजिए.",
        "Documents में किसी भी task से जुड़ी हर फ़ाइल, project के हिसाब से या किसने upload की उसके हिसाब से, इकट्ठा होती है.",
        "Reports में व्यक्ति या project के हिसाब से tasks, status और तारीख से filter करके दिखते हैं. बार बार चाहिए वाला report सेव कीजिए, या डाउनलोड कीजिए.",
        "Delete हुए tasks यहां रहते हैं, ताकि गलती हो तो Restore से वापस लाया जा सके.",
      ],
    },
    "taskopad/checklist-settings": {
      intro: "रोज़ की checklist और Taskopad settings. रोज़ से साल तक के routine, task status और quick replies.",
      scenes: [
        "Checklist में ऐसे routine हैं जिन्हें टिक करना है, assign नहीं: रोज़ का safety check, महीने की मशीन सर्विस. Routine जोड़िए और तय कीजिए कि कितनी बार आए.",
        "Taskopad settings से आपके अपने task status, और बार बार लिखे जाने वाले comments के लिए quick replies जुड़ते हैं.",
      ],
    },
    "tender/pipeline": {
      intro: "Tender pipeline: tender जोड़िए और उसे Won तक ले जाइए. Dashboard, pipeline board, और Sorting, Research और Applied लिस्ट.",
      scenes: [
        "Tender dashboard दिखाता है कि आपकी bidding कैसी चल रही है: सफलता की दर, जीते काम की कीमत, EMD में फंसा पैसा, और अगले चौदह दिनों में due tenders.",
        "Pipeline एक board है जिसमें हर stage का कॉलम है: Sorting, Research, Applied, Won, Completed, Lost और Cancelled. हर tender एक card है जो बाएं से दाएं चलता है.",
        "New tender से tender जुड़ता है: department, tender ID, काम का नाम, अनुमानित कीमत और bid की आखिरी तारीख. Excel से लिस्ट import भी हो सकती है. Card ढूंढने के लिए source, department या due date से filter कीजिए.",
        "नए tenders Sorting में आते हैं. तय कीजिए कि किन पर bid करना ठीक है और उन्हें Research में भेजिए. Live और Lapsed दिखाते हैं कि कौन से अभी खुले हैं.",
        "Research में documents पढ़िए और health analysis से काम का खर्च निकालिए. Bid करने का फ़ैसला हो तो tender को Applied में भेजिए.",
        "Applied में आपके भरे हुए tenders हैं, आपकी contract value और वह अनुमान से कितनी दूर है, उसके साथ. नतीजे आने पर हर एक को Won, Lost या Cancelled कीजिए. जीता हुआ tender Project module में project बन जाता है.",
      ],
    },
    "tender/health-analysis": {
      intro: "Health analysis: क्या इस tender पर bid करना ठीक है? हर BOQ चीज़ का खर्च निकालिए, overheads जोड़िए और bid प्रतिशत तय कीजिए.",
      scenes: [
        "Health Analysis में वे सारे tenders हैं जिनका आपने खर्च निकाला है: tender की कीमत, आपका खर्च, bid, मुनाफ़ा और health score. New analysis से नया शुरू होता है, और उसे pipeline के tender से जोड़ा जा सकता है.",
        "Analysis के अंदर हर BOQ चीज़ उसके tender रेट के साथ दिखती है. आप हर यूनिट के लिए material, मज़दूरी और बाकी खर्च डालते हैं, और पेज दिखाता है कि कौन सी चीज़ खर्च से नीचे है या अभी खर्च नहीं डाला गया.",
        "BOQ टाइप करने की ज़रूरत नहीं: Import BOQ उसे PDF या photo से पढ़ लेता है. Rate library पहले इस्तेमाल किए रेट भर देती है.",
        "चीज़ों के नीचे साइट overheads जोड़िए, जैसे supervision और traffic diversion, और मुनाफ़े का reserve. Scroll करते समय header काम का खर्च और आपका bid प्रतिशत दिखाता है.",
        "Scenarios bids को साथ साथ तुलना करता है, जैसे दो अलग bid प्रतिशत, ताकि फ़ैसले से पहले हर एक का मुनाफ़ा दिख सके.",
      ],
    },
    "tender/approvals-calendar-emd": {
      intro: "Tender approvals, calendar और EMD register. Bid कौन मंज़ूर करे, क्या कब due है, और EMD में रखा पैसा.",
      scenes: [
        "कुछ stage बदलने, जैसे bid जमा करना, के लिए approval चाहिए. Tender Approvals आपका इंतज़ार कर रही requests दिखाता है; note लिखिए और approve या reject कीजिए.",
        "Tender calendar हर तारीख एक जगह रखता है: bid की आखिरी तारीख, hardcopy की तारीख, pre-bid meeting और bid opening. साइड का agenda इस महीने की तारीखें दिखाता है.",
        "EMD register हर earnest money deposit का हिसाब रखता है: instrument, रकम, कब expire होगा, और अभी फंसा है या छूट गया. Department लौटा दे तो released कीजिए.",
      ],
    },
    "tender/tracker-documents": {
      intro: "Status tracker, documents, hardcopy और letters. भरे हुए tender को आखिर तक देखना.",
      scenes: [
        "Status tracker हर applied tender को उसके स्टेप्स में प्रतिशत के साथ देखता है. Edit steps से वह checklist तय होती है जिससे हर tender गुज़रता है.",
        "Documentation tracker दर्ज करता है कि हर tender को कौन से documents चाहिए और कौन से तैयार हैं, जैसे registrations और certificates.",
        "Tender को छपी हुई कॉपी चाहिए हो तो hardcopy tracker दर्ज करता है कि कैसे भेजी, tracking number और कौन ले गया.",
        "Letters में departments के साथ पत्राचार, आया और भेजा हुआ, उसके tender के साथ रहता है.",
      ],
    },
    "tender/materials-settings": {
      intro: "Material parties और tender settings. आपकी supplier डायरेक्टरी और bids के लिए कंपनी की profile.",
      scenes: [
        "Material party डायरेक्टरी में suppliers माल के प्रकार और make के हिसाब से हैं, ताकि tender का खर्च निकालते समय जल्दी रेट मिल सकें.",
        "Tender settings में bids में इस्तेमाल होने वाली कंपनी की profile है, और पूरी tender workbook export होती है.",
      ],
    },
    "vyapar/parties-items": {
      intro: "Vyapar home, parties और items. आपके ग्राहक और suppliers, और जो चीज़ें आप खरीदते बेचते हैं.",
      scenes: [
        "Vyapar हिसाब का module है. Home पेज कारोबार एक नज़र में दिखाता है: इस महीने की बिक्री, लेने और देने के पैसे, और सबसे ज़्यादा इस्तेमाल होने वाले reports. बाईं ओर का मेनू Sale, Purchase and Expense, Cash and Bank और Utilities में बंटा है.",
        "Parties यानी आपके ग्राहक, suppliers और subcontractors. हर party का balance दिखता है: उन्हें आपको देना है या आपको उन्हें. Party खोलिए तो उसके साथ का हर लेनदेन दिखता है. Groups parties को साथ रखते हैं, जैसे सारे सीमेंट suppliers.",
        "Party settings से party grouping, shipping address, payment reminder और आपके अपने अतिरिक्त fields चालू होते हैं.",
        "Items वे सामान और सेवाएं हैं जो आप खरीदते बेचते हैं, HSN code, GST दर, कीमत और स्टॉक के साथ. Add Item से नई चीज़ बनती है; चीज़ चुनिए तो उसके स्टॉक की आवाजाही दिखती है.",
        "Item settings में तय होता है कि कौन से fields इस्तेमाल करने हैं, जैसे category, wholesale कीमत, barcode और stock maintenance.",
        "Utilities में Excel से items या parties import की जा सकती हैं. Template डाउनलोड कीजिए, भरिए, और import शुरू कीजिए.",
        "Bulk Update Items से कई चीज़ों की कीमत, स्टॉक या GST एक साथ बदलती है.",
      ],
    },
    "vyapar/sale-invoice": {
      intro: "Sale invoice बनाइए और payment लीजिए. Invoices, payment-in, और क्या बाकी है यह देखना.",
      scenes: [
        "Sale Invoices में आपका बनाया हर invoice है. तारीख से, या unpaid, partly paid और paid से filter कीजिए.",
        "Add Sale से invoice का फ़ॉर्म खुलता है. Party चुनिए, मात्रा और रेट के साथ चीज़ें जोड़िए; GST और टोटल अपने आप निकलते हैं. मिली रकम दर्ज कीजिए, फिर save करके PDF प्रिंट या share कीजिए.",
        "ग्राहक बाद में पैसे दे तो उसके invoices के सामने Payment-In दर्ज कीजिए. उसका balance और invoice का status तुरंत अपडेट होता है.",
      ],
    },
    "vyapar/sale-documents": {
      intro: "Estimate, proforma, sale order, challan और return. Invoice से पहले और बाद का हर बिक्री document.",
      scenes: [
        "Estimate या quotation कीमत का प्रस्ताव है. इससे हिसाब पर असर नहीं पड़ता. ग्राहक मान जाए तो उसे sale order या invoice में बदलिए.",
        "Proforma invoice माल देने से पहले भेजा जाता है, अक्सर advance लेने के लिए. जब तक आप बदलें नहीं, यह हिसाब में दर्ज नहीं होता.",
        "Sale order दर्ज करता है कि ग्राहक ने क्या मंगाया, ताकि पता रहे कि क्या देना और bill करना बाकी है.",
        "Delivery challan ग्राहक या साइट पर भेजे माल के साथ जाता है, invoice से पहले या बिना invoice के.",
        "Credit note ग्राहक का लौटाया माल, या उनके बकाया में कमी दर्ज करता है. इससे उनका balance कम होता है.",
      ],
    },
    "vyapar/purchase-expense": {
      intro: "Purchase bills, orders, returns और expenses. जो आप खरीदते और खर्च करते हैं, उसे दर्ज करना.",
      scenes: [
        "Purchase Bills में suppliers के आपको दिए bills दर्ज होते हैं. Add Purchase से bill हाथ से डालिए, या Upload Bill bill की photo या PDF पढ़कर भर देता है.",
        "Purchase order खरीदने से पहले supplier को भेजा जाता है. इसे approval चाहिए हो सकता है; tabs दिखाते हैं कि क्या आपका इंतज़ार कर रहा है, pending, approved या rejected.",
        "Debit note supplier को लौटाया माल, या उन्हें वापस देनी रकम दर्ज करता है.",
        "Expenses बिना supplier bill वाले खर्च हैं, जैसे बिजली का बिल, डीज़ल या साइट पर खाना, categories में बंटे हुए, ताकि दिखे कि पैसा कहां जा रहा है.",
      ],
    },
    "vyapar/payments-cash-bank": {
      intro: "Payments, bank, cash, cheques और loans. आया और गया हर रुपया, और वह कहां है.",
      scenes: [
        "Payment-Out में supplier को उसके bills के सामने दिया पैसा दर्ज होता है.",
        "Payment request payment करने से पहले उसकी मंज़ूरी मांगती है. Payables दिखाता है कि आपको कितना देना है; payment propose कीजिए तो वह approval के लिए जाता है.",
        "Cash and Bank payments में आए और गए सारे payments एक साथ हैं, ताकि party या mode से ढूंढा जा सके.",
        "Bank Accounts हर खाते का balance और उसके लेनदेन दिखाता है. Add Bank से खाता जुड़ता है; जमा, निकासी और transfer यहां दर्ज होते हैं.",
        "Cash In Hand आपकी नकद बही है. Adjust Cash से जोड़ी या निकाली नकदी दर्ज होती है.",
        "Cheques आए और दिए cheques का clear होने तक हिसाब रखता है. Open अभी बाकी cheques दिखाता है.",
        "Loan Accounts कारोबार के लिए गए loans को हर किस्त के साथ दर्ज करता है.",
        "Party To Party Transfer बिना नकद लेनदेन के एक party का balance दूसरी party को ले जाता है.",
      ],
    },
    "vyapar/approvals-reports-settings": {
      intro: "Vyapar approvals, reports और settings. Documents मंज़ूर करना, हिसाब पढ़ना, और firm सेट करना.",
      scenes: [
        "Vyapar Approvals आपका इंतज़ार कर रहे documents और payments, और आपके भेजे हुए, दिखाता है.",
        "Reports में accountant को चाहिए सब कुछ है: sale और purchase reports, day book, profit and loss, cash flow, expense reports, GST reports और party statements.",
        "Vyapar settings तय करती हैं कि documents कैसे काम करें: general, transactions, parties, items, printing और shortcuts. काम पूरा हो तो Save Changes कीजिए.",
        "Firm profile में आपकी कंपनी का नाम, पता, GSTIN, logo और हर invoice पर छपने वाला नोट है.",
      ],
    },
    "warehouse/stock": {
      intro: "Stock: माल लीजिए, दीजिए और transfer कीजिए. हर स्टोर में क्या है, और आने जाने वाली हर आवाजाही.",
      scenes: [
        "Warehouse आपके स्टोर और साइट स्टोर के माल का हिसाब रखता है. Dashboard कम होती चीज़ें, मंगाया पर न आया माल, और हाल की आवाजाही दिखाता है. ऊपर से स्टोर चुनिए, या सारे स्टोर देखिए.",
        "Stock on hand हर स्टोर की हर चीज़ दिखाता है: हाथ में, reserved और available, उसकी कीमत के साथ.",
        "Receive माल को स्टोर में दर्ज करता है, अक्सर purchase order के सामने. Issue उसे साइट या व्यक्ति को देता है. Transfer एक स्टोर से दूसरे में ले जाता है.",
        "Movements पूरा इतिहास है: हर receipt, issue, transfer और adjustment, उसके नंबर और कीमत के साथ. Adjust stock गिनती के बाद स्टॉक सुधारता है.",
      ],
    },
    "warehouse/requests-setup": {
      intro: "Material requests, checkouts और स्टोर access. साइट माल मांगे, लौटाने वाली चीज़ें, और कौन किस स्टोर में काम करे.",
      scenes: [
        "Material request यानी साइट माल मांग रही है. यह approve होती है, फिर स्टोर से दी जाती है, या स्टॉक न हो तो purchase order बनता है.",
        "Checkouts लौटाने वाली चीज़ें दिखाता है, जैसे टूल्स, जो किसी के पास हैं और अभी वापस आनी हैं.",
        "Warehouses आपके स्टोर की लिस्ट है. New Warehouse से मुख्य स्टोर या साइट स्टोर जुड़ता है.",
        "Access तय करता है कि कौन किस स्टोर में और किस तरह काम कर सकता है, जैसे supervisor या no access.",
      ],
    },
  },
};
