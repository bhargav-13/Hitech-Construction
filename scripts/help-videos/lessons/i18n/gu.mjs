/**
 * Gujarati narration for every lesson. Keys are "<lesson file>/<slug>"; scenes are in the same order
 * as the English lesson. Button and screen names stay in English, because that is what the screen shows.
 * The English text stays on screen as subtitles.
 */
export default {
  outro: "બસ, આટલું જ. આ વિડિયો અને લખેલા સ્ટેપ્સ તમને Help માં ગમે ત્યારે મળી જશે.",
  lessons: {
    "more/asset": {
      intro: "Asset: ટૂલ્સ આપો અને પાછા મેળવો. Asset register, assign, return અને transfer.",
      scenes: [
        "Asset એ કંપનીના પોતાના ટૂલ્સ અને સાધનોનું રજિસ્ટર છે, જેમ કે લેવલ મશીન અને ટોટલ સ્ટેશન. દરેક લાઈનમાં કુલ કેટલા છે, કેટલા કોઈને આપેલા છે અને કેટલા ખાલી છે તે દેખાય છે. New Asset થી નવું asset ઉમેરાય છે.",
        "Asset ખોલો એટલે અત્યારે કોની પાસે છે અને તેનો આખો ઇતિહાસ દેખાય છે. Assign થી કોઈ વ્યક્તિ કે સાઈટને આપો, Return થી તેની હાલત સાથે પાછું લો, અને Transfer થી એક પાસેથી બીજાને આપો.",
      ],
    },
    "more/equipment": {
      intro: "Equipment: સાઈટ પરના મશીન અને તેમનો વપરાશ. પોતાના કે ભાડાના મશીન, deployment અને usage.",
      scenes: [
        "Equipment માં તમારી સાઈટ પર કામ કરતા બધા મશીન દેખાય છે, પોતાના કે ભાડાના, સાથે vendor, મશીન ક્યાં છે, અને તેના કલાક અને કિલોમીટર. New Equipment થી નવું મશીન ઉમેરાય છે, અને plus Usage થી રીડિંગ નોંધાય છે.",
        "મશીન ખોલો એટલે તે કઈ સાઈટ પર મોકલાયું અને દરેક usage entry દેખાય છે. Deploy થી તેને સાઈટ પર મોકલો, અને Usage થી કેટલા કલાક કે કિલોમીટર ચાલ્યું તે નોંધો, જેથી ચલાવવાનો ખર્ચ ગણી શકાય.",
      ],
    },
    "more/approvals": {
      intro: "તમારું approvals inbox. તમારી રાહ જોતી દરેક વસ્તુ, બધા module માંથી, એક જ જગ્યાએ.",
      scenes: [
        "Approvals માં બધા module માંથી તમારી મંજૂરીની રાહ જોતી દરેક request ભેગી થાય છે: tender submission, purchase order, payment, રજા અને બીજું ઘણું. એક ખોલો, તેની વિગત અને approval chain જુઓ, પછી approve કરો, reject કરો કે પાછી મોકલો.",
        "Raised by me માં તમે મોકલેલી request અને દરેક ક્યાં પહોંચી તે દેખાય છે. All pending માં તમે જોઈ શકો તેવી બધી ખુલ્લી request દેખાય છે.",
      ],
    },
    "more/audit": {
      intro: "Audit log: કોણે શું બદલ્યું. દરેક create, update, delete અને sign-in ની નોંધ.",
      scenes: [
        "Audit log ERP માં થયેલો દરેક ફેરફાર નોંધે છે: કોણે કર્યો, ક્યારે કર્યો, શું બદલાયું અને કયા IP address પરથી. ઉપરના આંકડા create, update, delete અને login બતાવે છે.",
        "કોઈ એક ફેરફાર શોધવા project, વ્યક્તિ, action, record નો પ્રકાર અને તારીખથી filter કરો. પછી લાઈન ખોલો એટલે જૂની અને નવી વેલ્યુ બાજુ બાજુમાં દેખાય. Export કે PDF થી લિસ્ટ સેવ થાય છે.",
      ],
    },
    "more/library": {
      intro: "Library: parties, જૂના tenders અને materials. બધાના કામની માહિતી એક જ જગ્યાએ.",
      scenes: [
        "Library એ બધાના કામની માહિતી જોવાની એક જગ્યા છે. Party library માં staff, મજૂર, client અને vendor તેમના contact અને rating સાથે, table કે grid માં દેખાય છે.",
        "ઉપરના મેનુમાંથી બીજી library પસંદ કરો: જૂના tenders, materials અને material categories. કંઈ કોપી થતું નથી; દરેક library જે module નો ડેટા છે ત્યાંથી જ વાંચે છે.",
      ],
    },
    "more/templates": {
      intro: "Templates: તમે પ્રિન્ટ કરો તે દરેક PDF ની ડિઝાઇન. Invoice, order, letter અને report, live preview સાથે.",
      scenes: [
        "Templates દરેક PDF કેવું દેખાશે તે નક્કી કરે છે. ડાબી બાજુથી document પસંદ કરો: sale invoice, purchase order, work order, RFQ, કે HR letter જેમ કે offer કે appointment letter.",
        "Header, શું પ્રિન્ટ થશે, લખાણ, terms and conditions, સહી અને footer બદલો. જમણી બાજુનું preview સાચું PDF છે, જે તમે લખો તેમ ફરી બને છે. બરાબર લાગે ત્યારે Save કરો.",
      ],
    },
    "overview/find-your-way": {
      intro: "Hi-Tech ERP માં રસ્તો શોધો. Sign in, dashboard, sidebar, search અને notifications.",
      scenes: [
        "તમારા administrator એ આપેલા email અને password થી sign in કરો. જો તમે એકથી વધુ કંપની માટે કામ કરતા હો, તો sidebar ની ઉપરના company switch થી કઈ કંપનીના record પર કામ કરવું તે બદલાય છે.",
        "Sign in પછી તમે dashboard પર આવો છો. તમે ખોલી શકો તેવા બધા module માં આજે તમારે શું જોવાનું છે તે અહીં દેખાય છે.",
        "ડાબી બાજુના sidebar માં તમારો role ખોલી શકે તેવા બધા module છે: Tender, Project, Taskopad, Vyapar, Procurement, Payroll, Warehouse અને બીજા. Module પર hover કરો કે ખોલો એટલે તેની screens દેખાય.",
        "ઉપરનું project filter પેજને એક project પૂરતું કરી દે છે, એટલે લિસ્ટ અને ટોટલ ફક્ત તે સાઈટના જ દેખાય.",
        "Search everything થી કોઈ પણ જગ્યાએથી party, bill, tender કે વ્યક્તિ શોધી શકાય. Control અને K દબાવો, કે માઇક દબાવીને બોલીને શોધો.",
        "ઘંટડી notifications બતાવે છે, જેમ કે તમારી રાહ જોતા approvals અને HR ના સંદેશ. ઉપર જમણી બાજુ તમારી profile છે, જ્યાંથી password બદલાય કે sign out થાય.",
      ],
    },
    "overview/punch-and-todo": {
      intro: "Punch in કરો અને to-do લિસ્ટ રાખો. તમારી હાજરી પૂરો અને તમારા નાના કામ યાદ રાખો.",
      scenes: [
        "Punch થી તમે પોતાની હાજરી પૂરો છો. કામ શરૂ કરો ત્યારે punch in અને પૂરું કરો ત્યારે punch out. Mobile app માં દરેક punch સાથે selfie અને location નોંધાય છે.",
        "To-Do તમારું પોતાનું લિસ્ટ છે. યાદ રાખવાના નાના કામ ઉમેરો અને થઈ જાય એટલે ટિક કરો. જે કામ બીજાએ કરવાનું હોય તે Taskopad માં મૂકો, જ્યાં તે assign અને approve થઈ શકે.",
      ],
    },
    "payroll/setup-policies": {
      intro: "Shift, રજાઓ અને leave સેટ કરો. Payroll ચાલે તે પહેલાં દરેક staff ને આપવાની policies.",
      scenes: [
        "આ Payroll dashboard છે: આજની હાજરીનો હિસાબ, જન્મદિવસ, નવા જોડાયેલા લોકો અને તમારી રાહ જોતી requests. ડાબી બાજુના મેનુમાં Payroll ની બધી screens છે.",
        "Setup માં વારંવાર વપરાતી policies છે. દરેક એક વાર બનાવો, પછી લોકોને assign કરો. ચાલો ક્રમસર જોઈએ.",
        "Shift કામના કલાક, મોડા આવવાનો grace time અને દિવસ ક્યારે અડધો ગણાય તે નક્કી કરે છે. New Shift થી નવી shift બને છે, અને દરેક staff ને એક shift અપાય છે.",
        "Holiday policy એ વર્ષની રજાઓનું લિસ્ટ છે. ઓફિસ staff અને સાઈટ staff અલગ લિસ્ટ રાખી શકે, જેમ કે જાહેર રજાઓ અને સાઈટની રજાઓ.",
        "Leave policy કહે છે કે વ્યક્તિને કઈ રજા મળે, વર્ષમાં કેટલા દિવસ, અને ન વપરાયેલી રજા આગળ જાય કે નહીં.",
        "Work locations એ નકશા પર તમારી ઓફિસ અને સાઈટ છે. Mobile app નું punch વ્યક્તિના location સાથે ચકાસાય છે, એટલે કોણે સાઈટની બહારથી punch કર્યું તે ખબર પડે.",
      ],
    },
    "payroll/setup-salary": {
      intro: "Salary structure, payslip અને staff ની માહિતી. કમાણી અને કપાત, payslip ડિઝાઇન, categories, custom fields અને documents.",
      scenes: [
        "Salary components એ દરેક payslip પરની કમાણી અને કપાત છે. દરેક CTC, basic કે gross ના ટકા તરીકે, કે ફિક્સ રકમ તરીકે હોય. Save default template થી તે નવા staff માટે શરૂઆતનું structure બને છે.",
        "Tax profiles માં income tax regime અને declarations છે, જેનાથી દર મહિને કેટલો tax કપાશે તે ગણાય છે.",
        "Payslip Design નક્કી કરે છે કે PDF payslip માં શું દેખાશે. સેટિંગ બદલો અને save કરતા પહેલાં sample PDF જોઈ લો.",
        "Staff categories, જેમ કે ઓફિસ staff અને સાઈટ staff, લોકોને filter, હાજરી અને payroll run માટે જૂથમાં રાખે છે.",
        "Custom fields થી દરેક staff profile માં તમારી પોતાની માહિતી ઉમેરાય છે, જેમ કે blood group કે યુનિફોર્મ સાઈઝ.",
        "Organisation documents એ દરેક કર્મચારી વાંચી શકે તેવી ફાઈલો છે, જેમ કે રજાના નિયમો કે safety handbook. તે દરેકના inbox માં દેખાય છે.",
      ],
    },
    "payroll/staff": {
      intro: "Staff લિસ્ટ અને payroll profile. લોકોને શોધો, તેમનું setup પૂરું કરો અને પગારની માહિતી રાખો.",
      scenes: [
        "Staff લિસ્ટમાં payroll પરના બધા લોકો તેમની posting, department, home site અને પગાર સાથે દેખાય છે. નવા લોકો Settings માંથી ઉમેરાય છે; અહીં તેમની payroll માહિતી પૂરી થાય છે.",
        "Show pending setup એવા લોકો બતાવે છે જેમની profile અધૂરી છે. Import અને Bulk Actions થી ઘણા લોકો એકસાથે અપડેટ થાય, અને Export થી લિસ્ટ ડાઉનલોડ થાય.",
        "Payroll profile ના ચાર સ્ટેપ છે: નોકરીની વિગત, shift અને policies, પગાર, અને bank details સાથે documents. Finish થી સેવ થાય અને વ્યક્તિ payroll run માટે તૈયાર થાય.",
      ],
    },
    "payroll/attendance": {
      intro: "હાજરી, live map અને સુધારા. રોજની હાજરી, એક વ્યક્તિનો મહિનો, અને staff અત્યારે ક્યાં છે.",
      scenes: [
        "Attendance આજના દિવસથી ખૂલે છે. દરેક લાઈનમાં punch in અને out નો સમય, selfie, કલાક અને દિવસનો પગાર દેખાય છે. તીરથી દિવસો બદલો.",
        "દિવસ પૂરવા કે સુધારવા Mark કોલમમાં code પસંદ કરો: હાજર, ગેરહાજર, અડધો દિવસ, રજા કે week off. Mark all present અને Bulk Add Attendance થી આખી સાઈટનો સમય બચે છે.",
        "Muster આખો મહિનો એક grid માં બતાવે છે, દરેક વ્યક્તિની એક લાઈન, Excel કે PDF માં export કરવા તૈયાર.",
        "વ્યક્તિ ખોલો એટલે તેનો મહિનો calendar તરીકે ટોટલ સાથે દેખાય: હાજર, ગેરહાજર, અડધા દિવસ, paid leave, overtime અને payable days. અહીંથી Sunday adjustment ની request પણ થાય.",
        "Live map બતાવે છે કે shift પરનો staff અત્યારે ક્યાં છે, mobile app ના tracker પરથી, અને જે સાઈટની બહાર હોય કે અપડેટ ન થતું હોય તેને અલગ બતાવે છે.",
      ],
    },
    "payroll/leave": {
      intro: "રજા અને Sunday adjustment મંજૂર કરો. દરેક રજાની request માટે એક જ લાઈન.",
      scenes: [
        "Leave માં રજાની અને Sunday adjustment ની દરેક request દેખાય છે. Needs my approval ફક્ત તમારી રાહ જોતી request બતાવે છે.",
        "દરેક request માં વ્યક્તિ, તારીખ, રજાનો પ્રકાર, કારણ અને approval chain દેખાય છે. જરૂર હોય તો note લખો અને Approve કે Reject પસંદ કરો. મંજૂર રજા હાજરીમાં આપોઆપ પૂરાઈ જાય છે.",
        "બીજા tabs માં pending, approved, rejected અને cancelled request છે, એટલે કોઈ પણ જૂનો નિર્ણય જોઈ શકાય.",
      ],
    },
    "payroll/run-payroll": {
      intro: "Payroll ચલાવો અને payment નોંધો. મહિનાનો પગાર, payslips અને payments ledger.",
      scenes: [
        "Payroll run દરેક વ્યક્તિનો મહિનાનો પગાર હાજરી, રજા, loan અને reimbursement પરથી ગણે છે: payable days, કમાણી, કપાત, tax અને net પગાર.",
        "Inputs તપાસો, જરૂર હોય તો Payroll Conditions બદલો, અને કોઈ સુધારા પછી Regenerate દબાવો. આંકડા બરાબર હોય ત્યારે મહિનો Lock કરો જેથી બદલાય નહીં, પછી payslips મોકલો.",
        "Payments એ staff ને ચૂકવેલા પૈસાનો રેકોર્ડ છે: પગાર, advance, bonus અને adjustments. Add Payment થી એક નોંધાય, અને Sync to Vyapar તેને હિસાબમાં મોકલે છે. અહીંથી પૈસા જતા નથી, આ ફક્ત નોંધ છે.",
      ],
    },
    "payroll/loans-claims-work": {
      intro: "Loan, reimbursement અને નંગ પ્રમાણેનું કામ. પગારમાંથી વસૂલ થતા advance, ખર્ચના claim, અને નંગ પ્રમાણે ચૂકવાતું કામ.",
      scenes: [
        "Loans and advances માં વ્યક્તિને આપેલા પૈસા અને દર મહિને પગારમાંથી કેટલા વસૂલ થશે તે નોંધાય છે. Payroll run હપ્તો આપોઆપ કાપે છે.",
        "Reimbursements એ bill સાથેના ખર્ચના claim છે. અહીં approve કરો; મંજૂર claim પગાર સાથે કે અલગથી ચૂકવાય છે.",
        "Work Management નંગ પ્રમાણેના કામ માટે છે. કામની વસ્તુઓ અને ભાવનું લિસ્ટ રાખો, દરેક વ્યક્તિએ રોજ કેટલું કામ કર્યું તે નોંધો, અને રકમ payroll run માં ચૂકવાય છે.",
      ],
    },
    "payroll/reports-messages": {
      intro: "Reports, broadcasts, staff ના સવાલો અને બીજું. Payroll reports, staff ને સંદેશ, અને તેમના સવાલોના જવાબ.",
      scenes: [
        "Reports માં ચાલીસથી વધુ તૈયાર reports છે: હાજરી, રજા, payroll, statutory, payments અને બીજા. મહિનો પસંદ કરો, report પસંદ કરો અને Generate દબાવો. વારંવાર વપરાતા reports ને bookmark કરો.",
        "Broadcast એ staff માટેનો સંદેશ છે. તે તેમની ઘંટડી અને inbox માં પહોંચે છે, જેમ કે રજાની જાહેરાત કે સાઈટ safety નો નિયમ.",
        "Staff Queries એ Self Service માંથી staff એ પૂછેલા સવાલો છે, અંગ્રેજી, ગુજરાતી કે હિન્દીમાં, લખીને કે voice note થી. એક ખોલો, જવાબ આપો, અને ઉકેલ આવે એટલે બંધ કરો.",
        "Others માં HR ના બીજા ટૂલ્સ છે: નોકરીના letters, active sessions, cashbook, goals, performance templates, attendance scorecard, job posts, ઉજવણીઓ અને greeting cards.",
      ],
    },
    "payroll/self-service": {
      intro: "Self Service: તમારી હાજરી, રજા અને payslips. દરેક કર્મચારી પોતે શું કરી શકે.",
      scenes: [
        "Self Service દરેક કર્મચારી માટે છે. My Attendance તમારો મહિનો દિવસ પ્રમાણે બતાવે છે; દિવસ ખોલો એટલે તમારા punches દેખાય.",
        "My Leave માં રજા માટે અરજી કરો, કે રવિવારે કામ કરીને રજાનો દિવસ adjust કરો. તમારી request અને તેના નિર્ણય નીચે દેખાય છે.",
        "My Payslips માં મહિનો lock થાય પછી તમારી payslips જોવા કે ડાઉનલોડ કરવા મળે છે.",
        "My Loans તમે લીધેલો advance અને હજુ કેટલો વસૂલ થવાનો બાકી છે તે બતાવે છે.",
        "My Reimbursements માં ખર્ચનો claim કરો. New Claim દબાવો, bill જોડો, અને તેનું approval જુઓ.",
        "My Profile માં HR પાસે છે તે તમારી અંગત, નોકરીની અને bank ની માહિતી દેખાય છે.",
        "Inbox and Documents માં HR ના broadcasts, તમારા letters અને organisation documents છે.",
        "Query or Problem થી HR ને કંઈ પણ પૂછો, તમારી ભાષામાં, લખીને કે voice note થી. જવાબ અહીં દેખાશે.",
        "My Greetings માં તમને મોકલાયેલી જન્મદિવસ અને anniversary ની શુભેચ્છાઓ દેખાય છે.",
      ],
    },
    "procurement/rfq-compare": {
      intro: "Supplier પાસેથી ભાવ મંગાવો અને સૌથી સારો પસંદ કરો. RFQ બનાવો, ભાવ નાખો અને બાજુ બાજુમાં સરખાવો.",
      scenes: [
        "Procurement માં માલ ખરીદાય છે અને contractor રખાય છે, ભાવ મંગાવવાથી bill ચૂકવવા સુધી. Dashboard દરેક સ્ટેપ પર શું ખુલ્લું છે તે બતાવે છે.",
        "RFQ એટલે request for quotation, જે એક જ માલના લિસ્ટ માટે ઘણા supplier પાસેથી ભાવ મંગાવે છે. RFQ લિસ્ટમાં દરેકનું status દેખાય છે: sent, responses in, કે awarded.",
        "નવા RFQ માં title, project, માલનું લિસ્ટ અને કયા supplier ને પૂછવું તે જોઈએ. Scan indent with AI હાથે લખેલું કે છાપેલું indent વાંચીને માલનું લિસ્ટ ભરી દે છે. Save and Send Email બધા supplier ને મોકલે છે.",
        "ભાવ આવે તેમ Comparison તેમને વસ્તુ પ્રમાણે બાજુ બાજુમાં મૂકે છે, અને સૌથી સસ્તો હાઈલાઈટ થાય છે. લખેલા સારાંશ માટે Run AI analysis કરો, પછી દરેક વસ્તુ award કરો, કે બધું સૌથી સસ્તા supplier ને આપો.",
      ],
    },
    "procurement/purchase-orders-bills": {
      intro: "Purchase order, માલ મળવો, bill અને vendor. PO થી supplier ના bill સુધી.",
      scenes: [
        "Purchase Orders માં દરેક PO તેના vendor, ટોટલ અને બાકી રકમ સાથે દેખાય છે. Create PO થી નવો PO બને છે, award થયેલા RFQ માંથી કે સાઈટે મોકલેલી material request માંથી. Supplier ને જાય તે પહેલાં PO ને approval જોઈએ એવું બની શકે.",
        "Pending to receive એવો માલ બતાવે છે જે મંગાવ્યો છે પણ હજુ આવ્યો નથી. સ્ટોરમાં પહોંચે ત્યારે Warehouse માં PO સામે તેની entry થાય છે.",
        "Supplier નું bill આવે ત્યારે જે મંગાવ્યું અને મળ્યું તેની સાથે મેળવાય છે. Unbilled material એવી delivery બતાવે છે જેનું હજુ bill નથી આવ્યું.",
        "Vendors માં તમારા supplier તેમના GSTIN અને ઇતિહાસ સાથે છે: દરેક પાસેથી શું મંગાવ્યું અને હજુ કેટલું બાકી છે.",
      ],
    },
    "procurement/work-orders": {
      intro: "Contractor માટે work order. Subcontract કામ માટે scope, ભાવ, bills અને માલ.",
      scenes: [
        "Work order કોઈ કામ માટે contractor ને નક્કી ભાવે રાખે છે, જેમ કે પ્લાસ્ટર કે પાઈપ લાઈન. લિસ્ટમાં દરેક order તેના contractor, project અને status સાથે દેખાય છે.",
        "નવા work order માં contractor, project અને કામનો scope જોઈએ: દરેક વસ્તુ તેના માપ, જથ્થો અને ભાવ સાથે. Scan quotation with AI contractor ના quotation પરથી scope ભરી દે છે. Save and Approve કરો, કે draft સેવ કરો.",
        "Work order ખોલો એટલે તેની વસ્તુઓ, તેની સામે contractor ના bills, અને તેમને આપેલો માલ દેખાય છે. Order ની કિંમત અને payment ની વિગત બાજુમાં છે.",
      ],
    },
    "project/projects-and-site": {
      intro: "Projects: નવો બનાવો અને તેનું dashboard વાંચો. Projects લિસ્ટ, project settings, dashboard અને site tab.",
      scenes: [
        "Project માં જીતેલું કામ ચલાવાય છે. લિસ્ટમાં દરેક project તેના status સાથે છે: ongoing, not started, on hold કે completed. નામ, client કે શહેરથી શોધો.",
        "New Project થી નવો project બને છે: નામ, client, જગ્યા, તારીખો અને કિંમત. Tender module માં Won થયેલું tender પણ સીધું project બની શકે છે.",
        "Project ખોલો એટલે તેની અંદર કામ થાય. કામનો દરેક ભાગ ઉપર એક tab છે. Dashboard tab પ્રગતિ, આવેલા અને ગયેલા પૈસા, અને સાઈટ પર કેટલા લોકો છે તે બતાવે છે.",
        "Site tab માં સાઈટની પોતાની વિગત છે: સરનામું, નકશા પર જગ્યા અને જવાબદાર લોકો. ઉપરનું Project settings project ની વિગત અને status બદલે છે.",
      ],
    },
    "project/boq-money": {
      intro: "BOQ, targets, transactions અને parties. કામની કિંમત, આયોજન, અને આવતો જતો દરેક રૂપિયો.",
      scenes: [
        "BOQ tab એ bill of quantities છે: દરેક કામ તેના જથ્થા અને ભાવ સાથે. પ્રગતિ તેની સામે માપાય છે, અને running bills તેમાંથી બને છે.",
        "Target નક્કી કરે છે કે દર અઠવાડિયે કે મહિને કેટલું કામ થવું જોઈએ, જેથી આયોજન અને ખરેખર થયેલા કામની સરખામણી થાય.",
        "Transaction માં Vyapar માં આ project સામે નોંધાયેલું દરેક payment અને receipt છે: client ના payment, supplier ના bills અને સાઈટ ખર્ચ, એટલે project ની રોકડ સ્થિતિ હંમેશા ખબર રહે.",
        "Party માં project સાથે કામ કરતા બધા છે: client, supplier અને subcontractor, તેમને કેટલું આપવાનું કે લેવાનું છે તે સાથે.",
      ],
    },
    "project/material-people-files": {
      intro: "Material, staff, હાજરી, members, files અને activity. સાઈટ પર જે થાય છે તે બધું, tab પ્રમાણે.",
      scenes: [
        "Material tab એ સાઈટનો સ્ટોર છે: મળેલો માલ, આપેલો માલ, સ્ટોકમાં રહેલો માલ, અને warehouse ને મોકલેલી requests.",
        "Staff માં આ સાઈટ પર મૂકેલા લોકો છે, અને Attendance તેમના punches પરથી રોજ કોણ હાજર હતું તે બતાવે છે.",
        "Members નક્કી કરે છે કે ERP માં આ project કોણ ખોલી શકે અને તેમાં શું કરી શકે. જે member નથી તેને project દેખાતો જ નથી.",
        "Files એ project ના documents નો સ્ટોર છે, drawings, bills અને photos ના folders સાથે. ERP માં બીજે ક્યાંય જોડેલી ફાઈલો, જેમ કે bill નું scan, પણ અહીં દેખાય છે.",
        "Tender tab જે tender પરથી આ project મળ્યો તેની સાથે જોડે છે, અને Activity માં project માં થયેલો દરેક ફેરફાર અને કોણે કર્યો તેની timeline છે.",
      ],
    },
    "settings/members-roles": {
      intro: "Members ઉમેરો અને દરેક role શું કરી શકે તે નક્કી કરો. Members, roles અને access.",
      scenes: [
        "Settings માં administrator લોકો અને access સેટ કરે છે. Roles and Access માં દરેક role છે, જેમ કે site staff કે purchase executive, અને કેટલા લોકો પાસે તે role છે.",
        "Add Member થી વ્યક્તિ ઉમેરાય છે: નામ, email કે ફોન, role અને કંપની. Login આપવા sign-in ચાલુ કરો, કે ફક્ત payroll ના record માટે બંધ રાખો. Payroll ની વિગત પછી Payroll માં પૂરી થાય છે.",
        "New Role થી નવો role બને છે. Role ખોલીને module પ્રમાણે ચાલુ કરો કે તે શું જોઈ, બનાવી, બદલી, delete અને approve કરી શકે. લોકોને ફક્ત તેમના role ને મંજૂર module અને buttons જ દેખાય છે.",
      ],
    },
    "settings/approvals-companies-bin": {
      intro: "Approval chain, કંપનીઓ અને recycle bin. કોણ શું મંજૂર કરે, એકથી વધુ firm, અને delete થયેલા record પાછા લાવવા.",
      scenes: [
        "Multi Level Approval દરેક પ્રકારની request માટે chain નક્કી કરે છે, જેમ કે purchase order, payment કે રજા: પહેલા કોણ મંજૂર કરે, પછી કોણ, અને કઈ રકમથી ઓછામાં approval ન જોઈએ.",
        "Companies માં તમારા group ની firms છે. Member એક કે વધુ કંપનીમાં કામ કરી શકે અને sidebar માંથી બદલી શકે.",
        "Recycle Bin માં બધા module માંથી delete થયેલું બધું રહે છે. Super Admin અહીંથી record પાછો લાવી શકે છે.",
      ],
    },
    "taskopad/tasks": {
      intro: "Task બનાવો, assign કરો અને પૂરા કરો. Dashboard, task લિસ્ટ, અને list, kanban અને calendar view.",
      scenes: [
        "Taskopad એવા કામ માટે છે જે કોઈએ કરવાનું હોય અને કોઈએ તપાસવાનું હોય. Dashboard task ના આંકડા, priority task, આવનારા કે મોડા થયેલા task અને તાજેતરની activity બતાવે છે.",
        "Tasks માં તમને કે બધાને assign થયેલું બધું છે. દરેક લાઈનમાં due date, કોને assign છે, status, project, priority અને પ્રગતિ દેખાય છે.",
        "Add Task થી નવો task બને છે: નામ, કોણ કરશે, project, due date, priority અને checklist. Photos અને documents પણ જોડી શકાય.",
        "List, Kanban અને Calendar વચ્ચે બદલો, એટલે એ જ tasks લાઈનમાં, status ના કોલમમાં, કે તેમની તારીખ પર દેખાય.",
        "કામ પૂરું થાય ત્યારે Mark as done જરૂર હોય તો તેને completion approval માટે મોકલે છે. Task ને pin કરો એટલે તે લિસ્ટમાં સૌથી ઉપર રહે.",
      ],
    },
    "taskopad/recurring-approvals": {
      intro: "Recurring tasks, approvals, documents અને reports. વારંવારનું કામ, પૂરું થયેલું કામ તપાસવું, અને reports.",
      scenes: [
        "Recurring tasks નક્કી સમયે ફરી આવે છે, જેમ કે અઠવાડિક સાઈટ report. હાલનો task due થાય ત્યારે series આગળનો task બનાવે છે.",
        "Completion Approvals માં તમારે તપાસવાના પૂરા થયેલા tasks છે. Task બંધ કરવા Approve કરો, કે comment સાથે પાછો મોકલો.",
        "Documents માં કોઈ પણ task સાથે જોડેલી દરેક ફાઈલ, project પ્રમાણે કે કોણે upload કરી તે પ્રમાણે, ભેગી થાય છે.",
        "Reports માં વ્યક્તિ કે project પ્રમાણે tasks, status અને તારીખથી filter કરીને દેખાય છે. વારંવાર વપરાતો report સેવ કરો, કે ડાઉનલોડ કરો.",
        "Delete થયેલા tasks અહીં રહે છે, એટલે ભૂલ થાય તો Restore થી પાછું લાવી શકાય.",
      ],
    },
    "taskopad/checklist-settings": {
      intro: "રોજની checklist અને Taskopad settings. રોજથી વર્ષ સુધીના routine, task status અને quick replies.",
      scenes: [
        "Checklist માં એવા routine છે જે ટિક કરવાના છે, assign કરવાના નહીં: રોજનું safety check, મહિનાની મશીન સર્વિસ. Routine ઉમેરો અને કેટલી વાર આવે તે નક્કી કરો.",
        "Taskopad settings થી તમારા પોતાના task status, અને વારંવાર લખાતી comment માટે quick replies ઉમેરાય છે.",
      ],
    },
    "tender/pipeline": {
      intro: "Tender pipeline: tender ઉમેરો અને તેને Won સુધી લઈ જાઓ. Dashboard, pipeline board, અને Sorting, Research અને Applied લિસ્ટ.",
      scenes: [
        "Tender dashboard તમારી bidding કેવી ચાલે છે તે બતાવે છે: સફળતાનો દર, જીતેલા કામની કિંમત, EMD માં રોકાયેલા પૈસા, અને આવતા ચૌદ દિવસમાં due tenders.",
        "Pipeline એક board છે જેમાં દરેક stage નો કોલમ છે: Sorting, Research, Applied, Won, Completed, Lost અને Cancelled. દરેક tender એક card છે જે ડાબેથી જમણે જાય છે.",
        "New tender થી tender ઉમેરાય છે: department, tender ID, કામનું નામ, અંદાજિત કિંમત અને bid ની છેલ્લી તારીખ. Excel માંથી લિસ્ટ import પણ થાય. Card શોધવા source, department કે due date થી filter કરો.",
        "નવા tenders Sorting માં આવે છે. કયા પર bid કરવા જેવું છે તે નક્કી કરો અને તેમને Research માં મોકલો. Live અને Lapsed બતાવે છે કે કયા હજુ ખુલ્લા છે.",
        "Research માં documents નો અભ્યાસ કરો અને health analysis થી કામનો ખર્ચ કાઢો. Bid કરવાનું નક્કી થાય ત્યારે tender ને Applied માં મોકલો.",
        "Applied માં તમે ભરેલા tenders છે, તમારી contract value અને તે અંદાજથી કેટલી દૂર છે તે સાથે. પરિણામ આવે ત્યારે દરેકને Won, Lost કે Cancelled કરો. જીતેલું tender Project module માં project બને છે.",
      ],
    },
    "tender/health-analysis": {
      intro: "Health analysis: આ tender પર bid કરવા જેવું છે? દરેક BOQ વસ્તુનો ખર્ચ કાઢો, overheads ઉમેરો અને bid ટકા નક્કી કરો.",
      scenes: [
        "Health Analysis માં તમે ખર્ચ કાઢેલા બધા tenders છે: tender ની કિંમત, તમારો ખર્ચ, bid, નફો અને health score. New analysis થી નવું શરૂ થાય, અને તેને pipeline ના tender સાથે જોડી શકાય.",
        "Analysis ની અંદર દરેક BOQ વસ્તુ તેના tender ભાવ સાથે દેખાય છે. તમે દરેક યુનિટ માટે material, મજૂરી અને બીજો ખર્ચ નાખો, અને પેજ બતાવે છે કે કઈ વસ્તુ ખર્ચથી નીચે છે કે હજુ ખર્ચ નથી નાખ્યો.",
        "BOQ ટાઈપ કરવાની જરૂર નથી: Import BOQ તેને PDF કે photo માંથી વાંચે છે. Rate library તમે પહેલાં વાપરેલા ભાવ ભરી દે છે.",
        "વસ્તુઓ નીચે સાઈટ overheads ઉમેરો, જેમ કે supervision અને traffic diversion, અને નફાનો reserve. Scroll કરો તેમ header કામનો ખર્ચ અને તમારો bid ટકો બતાવે છે.",
        "Scenarios bids ને બાજુ બાજુમાં સરખાવે છે, જેમ કે બે અલગ bid ટકા, જેથી નક્કી કરતા પહેલાં દરેકનો નફો જોઈ શકાય.",
      ],
    },
    "tender/approvals-calendar-emd": {
      intro: "Tender approvals, calendar અને EMD register. Bid કોણ મંજૂર કરે, શું ક્યારે due છે, અને EMD માં રોકાયેલા પૈસા.",
      scenes: [
        "કેટલાક stage બદલવા, જેમ કે bid ભરવી, approval માગે છે. Tender Approvals તમારી રાહ જોતી request બતાવે છે; note લખો અને approve કે reject કરો.",
        "Tender calendar દરેક તારીખ એક જગ્યાએ મૂકે છે: bid ની છેલ્લી તારીખ, hardcopy ની તારીખ, pre-bid meeting અને bid opening. બાજુનું agenda આ મહિનાની તારીખો બતાવે છે.",
        "EMD register દરેક earnest money deposit નો હિસાબ રાખે છે: instrument, રકમ, ક્યારે expire થાય, અને હજુ રોકાયેલી છે કે છૂટી થઈ. Department પાછી આપે ત્યારે released કરો.",
      ],
    },
    "tender/tracker-documents": {
      intro: "Status tracker, documents, hardcopy અને letters. ભરેલા tender ને છેક સુધી અનુસરવું.",
      scenes: [
        "Status tracker દરેક applied tender ને તેના સ્ટેપ્સમાં ટકાવારી સાથે અનુસરે છે. Edit steps થી દરેક tender માટેની checklist નક્કી થાય છે.",
        "Documentation tracker નોંધે છે કે દરેક tender ને કયા documents જોઈએ અને કયા તૈયાર છે, જેમ કે registrations અને certificates.",
        "Tender ને છાપેલી કોપી જોઈએ ત્યારે hardcopy tracker નોંધે છે કે કેવી રીતે મોકલી, tracking number અને કોણ લઈ ગયું.",
        "Letters માં departments સાથેનો પત્રવ્યવહાર, આવેલો અને મોકલેલો, તેના tender ની સાથે રહે છે.",
      ],
    },
    "tender/materials-settings": {
      intro: "Material parties અને tender settings. તમારી supplier ડિરેક્ટરી અને bids માટે કંપનીની profile.",
      scenes: [
        "Material party ડિરેક્ટરીમાં supplier માલના પ્રકાર અને make પ્રમાણે છે, જેથી tender નો ખર્ચ કાઢતી વખતે ઝડપથી ભાવ મળે.",
        "Tender settings માં bids માં વપરાતી કંપનીની profile છે, અને આખી tender workbook export થાય છે.",
      ],
    },
    "vyapar/parties-items": {
      intro: "Vyapar home, parties અને items. તમારા ગ્રાહક અને supplier, અને તમે ખરીદો વેચો તે વસ્તુઓ.",
      scenes: [
        "Vyapar હિસાબનું module છે. Home પેજ ધંધો એક નજરમાં બતાવે છે: આ મહિનાનું વેચાણ, લેવાના અને આપવાના પૈસા, અને વધુ વપરાતા reports. ડાબી બાજુનું મેનુ Sale, Purchase and Expense, Cash and Bank અને Utilities માં વહેંચાયેલું છે.",
        "Parties એટલે તમારા ગ્રાહક, supplier અને subcontractor. દરેક party નું balance દેખાય છે: તેમણે તમને આપવાના છે કે તમારે તેમને. Party ખોલો એટલે તેની સાથેનો દરેક વ્યવહાર દેખાય. Groups parties ને ભેગી રાખે છે, જેમ કે બધા સિમેન્ટ supplier.",
        "Party settings થી party grouping, shipping address, payment reminder અને તમારા પોતાના વધારાના fields ચાલુ થાય છે.",
        "Items એ તમે ખરીદો વેચો તે માલ અને સેવાઓ છે, HSN code, GST દર, ભાવ અને સ્ટોક સાથે. Add Item થી નવી વસ્તુ બને છે; વસ્તુ પસંદ કરો એટલે તેની સ્ટોકની હેરફેર દેખાય.",
        "Item settings માં કયા fields વાપરવા તે નક્કી થાય છે, જેમ કે category, wholesale ભાવ, barcode અને stock maintenance.",
        "Utilities માં Excel માંથી items કે parties import કરી શકાય. Template ડાઉનલોડ કરો, ભરો, અને import શરૂ કરો.",
        "Bulk Update Items થી ઘણી વસ્તુઓના ભાવ, સ્ટોક કે GST એકસાથે બદલાય છે.",
      ],
    },
    "vyapar/sale-invoice": {
      intro: "Sale invoice બનાવો અને payment મેળવો. Invoices, payment-in, અને શું બાકી છે તે જોવું.",
      scenes: [
        "Sale Invoices માં તમે બનાવેલું દરેક invoice છે. તારીખથી, કે unpaid, partly paid અને paid થી filter કરો.",
        "Add Sale થી invoice નું ફોર્મ ખૂલે છે. Party પસંદ કરો, જથ્થો અને ભાવ સાથે વસ્તુઓ ઉમેરો; GST અને ટોટલ આપોઆપ ગણાય છે. મળેલી રકમ નોંધો, પછી save કરીને PDF પ્રિન્ટ કે share કરો.",
        "ગ્રાહક પછીથી પૈસા આપે ત્યારે તેના invoices સામે Payment-In તરીકે નોંધો. તેનું balance અને invoice નું status તરત અપડેટ થાય છે.",
      ],
    },
    "vyapar/sale-documents": {
      intro: "Estimate, proforma, sale order, challan અને return. Invoice ની પહેલાં અને પછીનો દરેક વેચાણ document.",
      scenes: [
        "Estimate કે quotation એ ભાવની ઓફર છે. તે હિસાબને અસર કરતું નથી. ગ્રાહક માને ત્યારે તેને sale order કે invoice માં ફેરવો.",
        "Proforma invoice માલ આપતા પહેલાં મોકલાય છે, મોટે ભાગે advance લેવા. તમે ફેરવો નહીં ત્યાં સુધી તે હિસાબમાં નોંધાતું નથી.",
        "Sale order ગ્રાહકે શું મંગાવ્યું તે નોંધે છે, જેથી હજુ શું આપવાનું અને bill કરવાનું બાકી છે તે ખબર રહે.",
        "Delivery challan ગ્રાહક કે સાઈટ પર મોકલેલા માલ સાથે જાય છે, invoice પહેલાં કે invoice વગર.",
        "Credit note ગ્રાહકે પાછો આપેલો માલ, કે તેમના બાકીમાં ઘટાડો નોંધે છે. તે તેમનું balance ઓછું કરે છે.",
      ],
    },
    "vyapar/purchase-expense": {
      intro: "Purchase bills, orders, returns અને expenses. તમે ખરીદો અને ખર્ચો તે નોંધવું.",
      scenes: [
        "Purchase Bills માં supplier એ તમને આપેલા bills નોંધાય છે. Add Purchase થી bill હાથે નાખો, કે Upload Bill bill નો photo કે PDF વાંચીને ભરી દે છે.",
        "Purchase order ખરીદી પહેલાં supplier ને મોકલાય છે. તેને approval જોઈએ એવું બને; tabs બતાવે છે કે શું તમારી રાહ જુએ છે, pending, approved કે rejected.",
        "Debit note તમે supplier ને પાછો આપેલો માલ, કે તેમણે પાછી આપવાની રકમ નોંધે છે.",
        "Expenses એ supplier ના bill વગરના ખર્ચ છે, જેમ કે લાઈટ બિલ, ડીઝલ કે સાઈટ પર જમવાનું, categories માં વહેંચાયેલા, જેથી પૈસા ક્યાં જાય છે તે દેખાય.",
      ],
    },
    "vyapar/payments-cash-bank": {
      intro: "Payments, bank, cash, cheques અને loans. આવેલો અને ગયેલો દરેક રૂપિયો, અને તે ક્યાં છે.",
      scenes: [
        "Payment-Out માં તમે supplier ને તેના bills સામે ચૂકવેલા પૈસા નોંધાય છે.",
        "Payment request એ payment કરતા પહેલાં તેની મંજૂરી માગે છે. Payables બતાવે છે કે તમારે કેટલું આપવાનું છે; payment propose કરો એટલે approval માટે જાય.",
        "Cash and Bank payments માં આવેલા અને ગયેલા બધા payment એકસાથે છે, જેથી party કે mode થી શોધી શકાય.",
        "Bank Accounts દરેક ખાતાનું balance અને તેના વ્યવહાર બતાવે છે. Add Bank થી ખાતું ઉમેરાય; જમા, ઉપાડ અને transfer અહીં નોંધાય છે.",
        "Cash In Hand તમારી રોકડ બુક છે. Adjust Cash થી ઉમેરેલી કે કાઢેલી રોકડ નોંધાય છે.",
        "Cheques આવેલા અને આપેલા cheques clear થાય ત્યાં સુધી તેમનો હિસાબ રાખે છે. Open હજુ બાકી cheques બતાવે છે.",
        "Loan Accounts ધંધાએ લીધેલી loans દરેક હપ્તા સાથે નોંધે છે.",
        "Party To Party Transfer રોકડની લેવડદેવડ વગર એક party નું balance બીજી party ને ખસેડે છે.",
      ],
    },
    "vyapar/approvals-reports-settings": {
      intro: "Vyapar approvals, reports અને settings. Documents મંજૂર કરવા, હિસાબ વાંચવા, અને firm સેટ કરવી.",
      scenes: [
        "Vyapar Approvals તમારી રાહ જોતા documents અને payments, અને તમે મોકલેલા, બતાવે છે.",
        "Reports માં accountant ને જોઈતું બધું છે: sale અને purchase reports, day book, profit and loss, cash flow, expense reports, GST reports અને party statements.",
        "Vyapar settings documents કેવી રીતે કામ કરે તે નક્કી કરે છે: general, transactions, parties, items, printing અને shortcuts. પૂરું થાય ત્યારે Save Changes કરો.",
        "Firm profile માં તમારી કંપનીનું નામ, સરનામું, GSTIN, logo અને દરેક invoice પર છપાતી નોંધ છે.",
      ],
    },
    "warehouse/stock": {
      intro: "Stock: માલ મેળવો, આપો અને transfer કરો. દરેક સ્ટોરમાં શું છે, અને આવતી જતી દરેક હેરફેર.",
      scenes: [
        "Warehouse તમારા સ્ટોર અને સાઈટ સ્ટોરના માલનો હિસાબ રાખે છે. Dashboard ઓછી થતી વસ્તુઓ, મંગાવેલો પણ ન આવેલો માલ, અને તાજેતરની હેરફેર બતાવે છે. ઉપરથી સ્ટોર પસંદ કરો, કે બધા સ્ટોર જુઓ.",
        "Stock on hand દરેક સ્ટોરની દરેક વસ્તુ બતાવે છે: હાથ પર, reserved અને available, તેની કિંમત સાથે.",
        "Receive માલને સ્ટોરમાં નોંધે છે, મોટે ભાગે purchase order સામે. Issue તેને સાઈટ કે વ્યક્તિને આપે છે. Transfer એક સ્ટોરમાંથી બીજામાં ખસેડે છે.",
        "Movements આખો ઇતિહાસ છે: દરેક receipt, issue, transfer અને adjustment, તેના નંબર અને કિંમત સાથે. Adjust stock ગણતરી પછી સ્ટોક સુધારે છે.",
      ],
    },
    "warehouse/requests-setup": {
      intro: "Material requests, checkouts અને સ્ટોર access. સાઈટ માલ માગે, પાછી આપવાની વસ્તુઓ, અને કોણ કયા સ્ટોરમાં કામ કરે.",
      scenes: [
        "Material request એટલે સાઈટ માલ માગે છે. તે approve થાય, પછી સ્ટોરમાંથી અપાય, કે સ્ટોક ન હોય તો purchase order બને.",
        "Checkouts પાછી આપવાની વસ્તુઓ બતાવે છે, જેમ કે ટૂલ્સ, જે કોઈની પાસે છે અને હજુ પાછી આવવાની છે.",
        "Warehouses તમારા સ્ટોરનું લિસ્ટ છે. New Warehouse થી મુખ્ય સ્ટોર કે સાઈટ સ્ટોર ઉમેરાય છે.",
        "Access નક્કી કરે છે કે કોણ કયા સ્ટોરમાં અને કઈ રીતે કામ કરી શકે, જેમ કે supervisor કે no access.",
      ],
    },
  },
};
