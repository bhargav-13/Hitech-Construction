/** Project — running a won job: every tab of a project. Labels from work/pagemap.json. */
const moduleLabel = "Project";
const topicKey = "project";
const P = "/project/1"; // a sample project in the demo data

export default [
  {
    slug: "projects-and-site",
    topicKey, moduleLabel, kicker: "Project",
    title: "Projects: create one and read its dashboard",
    subtitle: "The projects list, project settings, the dashboard and the site tab",
    covers: ["/project", "/project/[id]#Dashboard", "/project/[id]#Site"],
    scenes: [
      { url: "/project", chapter: "Projects list", say: "Project is where a won job is run. The list shows every project with its status: ongoing, not started, on hold or completed. Search by name, client or city.", do: [{ show: "Search by name, client, city" }, { show: "Ongoing" }] },
      { chapter: "New project", say: "New Project creates one: its name, client, location, dates and value. A tender marked Won can also become a project directly from the Tender module.", do: [{ show: "New Project" }] },
      { url: P, chapter: "Project dashboard", say: "Open a project to work inside it. Every part of the job is a tab across the top. The Dashboard tab shows progress, money in and out, and the headcount on site.", do: [{ click: "Dashboard" }, { scroll: 400 }, { scroll: -400 }] },
      { chapter: "Site", say: "The Site tab holds the site's own details: address, location on the map, and the people in charge. Project settings, at the top, changes the project's details and status.", do: [{ click: "Site" }, { show: "Project settings" }] },
    ],
  },
  {
    slug: "boq-money",
    topicKey, moduleLabel, kicker: "Project · Money",
    title: "BOQ, targets, transactions and parties",
    subtitle: "What the job is worth, what is planned, and every rupee in and out",
    covers: ["/project/[id]#BOQ", "/project/[id]#Target", "/project/[id]#Transaction", "/project/[id]#Party"],
    scenes: [
      { url: P, chapter: "BOQ", say: "The BOQ tab is the bill of quantities: every item of work with its quantity and rate. Progress is measured against it, and running bills are raised from it.", do: [{ click: "BOQ" }, { scroll: 300 }] },
      { chapter: "Targets", say: "Target sets what should be done each week or month, so you can compare the plan with the work actually completed.", do: [{ click: "Target" }, { scroll: 300 }] },
      { chapter: "Transactions", say: "Transaction lists every payment and receipt booked against this project in Vyapar: client payments, supplier bills and site expenses, so you always know the project's cash position.", do: [{ click: "Transaction" }, { scroll: 300 }] },
      { chapter: "Parties", say: "Party lists everyone the project deals with: the client, suppliers and subcontractors, with what they are owed or owe.", do: [{ click: "Party" }, { scroll: 300 }] },
    ],
  },
  {
    slug: "material-people-files",
    topicKey, moduleLabel, kicker: "Project · Site",
    title: "Material, staff, attendance, members, files and activity",
    subtitle: "Everything happening on the site, tab by tab",
    covers: ["/project/[id]#Material", "/project/[id]#Staff", "/project/[id]#Attendance", "/project/[id]#Members", "/project/[id]#Files", "/project/[id]#Tender", "/project/[id]#Activity"],
    scenes: [
      { url: P, chapter: "Material", say: "The Material tab is the site's store: material received, issued and in stock, and requests sent to the warehouse.", do: [{ click: "Material" }, { scroll: 300 }] },
      { chapter: "Staff and attendance", say: "Staff lists the people posted to this site, and Attendance shows who was present each day, from their punches.", do: [{ click: "Staff" }, { wait: 1200 }, { click: "Attendance" }] },
      { chapter: "Members", say: "Members decides who can open this project in the ERP and what they can do in it. Someone who is not a member does not see the project at all.", do: [{ click: "Members" }, { scroll: 200 }] },
      { chapter: "Files", say: "Files is the project's document store, with folders for drawings, bills and photos. Files attached anywhere else in the ERP, such as a bill's scan, also appear here.", do: [{ click: "Files" }, { scroll: 200 }] },
      { chapter: "Tender and activity", say: "The Tender tab links back to the tender this project was won from, and Activity is a timeline of everything changed in the project and by whom.", do: [{ click: "Tender" }, { wait: 1200 }, { click: "Activity" }] },
    ],
  },
];
