/** Settings — people, roles, approval chains, companies and the recycle bin. */
const moduleLabel = "Settings";
const topicKey = "settings";

export default [
  {
    slug: "members-roles",
    topicKey, moduleLabel, kicker: "Settings",
    title: "Add members and decide what each role can do",
    subtitle: "Members, roles and access switches",
    covers: ["/settings", "#users", "/settings#Roles & Access"],
    scenes: [
      { url: "/settings", chapter: "Members and roles", say: "Settings is where the administrator sets up people and access. Roles and Access lists every role, such as site staff or purchase executive, and how many people have it.", do: [{ show: "Roles & Access" }, { show: "Org chart" }] },
      { chapter: "Add a member", say: "Add Member adds a person: their name, email or phone, role and company. Turn on sign-in to give them a login, or leave it off for a payroll-only record. Payroll details are completed later in Payroll.", do: [{ show: "+ Add Member" }] },
      { chapter: "Roles and access", say: "New Role creates a role. Open a role to switch on, module by module, what it can view, create, edit, delete and approve. People see only the modules and buttons their role allows.", do: [{ show: "+ New Role" }, { click: "List" }] },
    ],
  },
  {
    slug: "approvals-companies-bin",
    topicKey, moduleLabel, kicker: "Settings",
    title: "Approval chains, companies and the recycle bin",
    subtitle: "Who approves what, multiple firms, and restoring deleted records",
    covers: ["/settings#Multi Level Approval", "/settings#Companies", "/settings#Recycle Bin"],
    scenes: [
      { url: "/settings", chapter: "Multi level approval", say: "Multi Level Approval sets the chain for each kind of request, such as purchase orders, payments or leave: who approves first, who next, and any amount below which no approval is needed.", do: [{ click: "Multi Level Approval" }, { scroll: 300 }] },
      { chapter: "Companies", say: "Companies lists the firms in your group. A member can work in one or more of them and switch between them from the sidebar.", do: [{ click: "Companies" }, { wait: 1200 }] },
      { chapter: "Recycle bin", say: "The Recycle Bin keeps everything that was deleted, from every module. A Super Admin can restore a record from here.", do: [{ click: "Recycle Bin" }, { scroll: 200 }] },
    ],
  },
];
