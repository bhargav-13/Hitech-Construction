/**
 * Getting started — moving around the ERP. Each lesson: title, the operations it covers (ids from
 * src/lib/helpCatalog.ts), and scenes; a scene opens `url`, speaks `say`, and does `do` meanwhile.
 * Steps: { show | click | hover: "visible text" }, { type: { into, text } }, { scroll: px },
 * { press: "Escape" }, { goto: "/path" }, { wait: ms }.
 */
const moduleLabel = "Getting started";
const topicKey = "overview";

export default [
  {
    slug: "find-your-way",
    topicKey,
    moduleLabel,
    kicker: "Getting started",
    title: "Find your way around Hi-Tech ERP",
    subtitle: "Signing in, the dashboard, the sidebar, search and notifications",
    covers: ["#login", "/", "#navigation", "#search", "#notifications"],
    scenes: [
      {
        url: "/",
        chapter: "Signing in",
        say: "You sign in with the email and password your administrator gave you. If you work for more than one company, the company switch at the top of the sidebar changes which company's records you are working on.",
        do: [{ show: { text: "HT", exact: true } }],
      },
      {
        chapter: "The dashboard",
        say: "After signing in you land on the dashboard. It shows what needs your attention today across the modules you can open.",
        do: [{ scroll: 400 }, { scroll: -400 }],
      },
      {
        chapter: "The sidebar",
        say: "The sidebar on the left lists every module your role can open: Tender, Project, Taskopad, Vyapar, Procurement, Payroll, Warehouse and more. Hover or open a module to see its own screens.",
        do: [{ hover: "Tender" }, { hover: "Vyapar" }, { hover: "Payroll" }],
      },
      {
        chapter: "Project filter",
        say: "The project filter at the top narrows a page to one project, so lists and totals show only that site's records.",
        do: [{ show: "All Projects" }],
      },
      {
        chapter: "Search everything",
        say: "Search everything finds a party, a bill, a tender or a person from anywhere. Press Control and K, or tap the microphone to search by voice.",
        do: [{ click: "Search everything…" }, { wait: 1200 }, { press: "Escape" }, { show: "Search by voice" }],
      },
      {
        chapter: "Notifications and profile",
        say: "The bell shows notifications, such as approvals waiting on you and messages from HR. Your profile, at the top right, is where you change your password or sign out.",
        do: [{ show: "Notifications" }, { show: "Your profile" }],
      },
    ],
  },
  {
    slug: "punch-and-todo",
    topicKey,
    moduleLabel,
    kicker: "Getting started",
    title: "Punch in and keep a to-do list",
    subtitle: "Mark your attendance and track your own small jobs",
    covers: ["/punch", "/todo"],
    scenes: [
      {
        url: "/punch",
        chapter: "Punch in and out",
        say: "Punch is how you mark your own attendance. Punch in when you start work and punch out when you finish. On the mobile app a selfie and your location are recorded with each punch.",
        do: [{ scroll: 300 }],
      },
      {
        url: "/todo",
        chapter: "To-Do",
        say: "To-Do is your personal list. Add the small jobs you need to remember, tick them off when done. Work that someone else must do belongs in Taskopad instead, where it can be assigned and approved.",
        do: [{ scroll: 300 }],
      },
    ],
  },
];
