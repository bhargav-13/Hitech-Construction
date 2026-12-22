/** Taskopad — tasks, approvals and routines. Labels from work/pagemap.json. */
const moduleLabel = "Taskopad";
const topicKey = "taskopad";

export default [
  {
    slug: "tasks",
    topicKey, moduleLabel, kicker: "Taskopad",
    title: "Create, assign and finish tasks",
    subtitle: "The dashboard, the task list and its list, kanban and calendar views",
    covers: ["/taskopad", "/taskopad/tasks", "#task-add"],
    scenes: [
      { url: "/taskopad", chapter: "Dashboard", say: "Taskopad is for work that someone must do and someone must check. The dashboard shows task statistics, priority tasks, what is upcoming or overdue, and recent activity.", do: [{ show: "My tasks" }, { scroll: 300 }] },
      { url: "/taskopad/tasks", chapter: "Task list", say: "Tasks lists everything assigned to you, or to everyone. Each row shows the due date, assignees, status, project, priority and progress.", do: [{ show: "My Tasks" }, { show: "All Users" }] },
      { chapter: "Add a task", say: "Add Task creates one: a name, who does it, the project, a due date, the priority and a checklist. You can attach photos and documents too.", do: [{ show: "+ Add Task" }] },
      { chapter: "Views", say: "Switch between List, Kanban and Calendar to see the same tasks as rows, as status columns, or on their due dates.", do: [{ click: "Kanban" }, { wait: 1500 }, { click: "Calendar" }, { wait: 1500 }, { click: "List" }] },
      { chapter: "Finishing a task", say: "When the work is done, Mark as done sends it for completion approval if one is needed. Pin a task to keep it at the top of your list.", do: [{ show: "Mark as done" }] },
    ],
  },
  {
    slug: "recurring-approvals",
    topicKey, moduleLabel, kicker: "Taskopad",
    title: "Recurring tasks, approvals, documents and reports",
    subtitle: "Repeating work, checking finished work, and reporting",
    covers: ["/taskopad/tasks/recurring", "/taskopad/tasks/recycle-bin", "/taskopad/approvals", "/taskopad/documents", "/taskopad/reports"],
    scenes: [
      { url: "/taskopad/tasks/recurring", chapter: "Recurring tasks", say: "Recurring tasks repeat on a schedule, such as a weekly site report. Each series creates the next task when the current one is due.", do: [{ show: "Frequency" }] },
      { url: "/taskopad/approvals", chapter: "Completion approvals", say: "Completion Approvals lists finished tasks waiting for you to check. Approve to close the task, or send it back with a comment.", do: [{ wait: 600 }] },
      { url: "/taskopad/documents", chapter: "Documents", say: "Documents gathers every file attached to any task, by project or by who uploaded it.", do: [{ show: "By Project" }] },
      { url: "/taskopad/reports", chapter: "Reports", say: "Reports show tasks per user or per project, filtered by status and date. Save a report you use often, or download it.", do: [{ show: "User Wise Report" }, { show: "Download" }] },
      { url: "/taskopad/tasks/recycle-bin", chapter: "Deleted tasks", say: "Deleted tasks stay here, so a mistake can be undone with Restore.", do: [{ show: "Restore" }] },
    ],
  },
  {
    slug: "checklist-settings",
    topicKey, moduleLabel, kicker: "Taskopad",
    title: "Routine checklists and Taskopad settings",
    subtitle: "Daily to yearly routines, task statuses and quick replies",
    covers: ["/taskopad/checklist", "/taskopad/settings"],
    scenes: [
      { url: "/taskopad/checklist", chapter: "Recurring checklist", say: "The checklist holds routines that are ticked off, not assigned: a daily safety check, a monthly machine service. Add a routine and set how often it repeats.", do: [{ show: "Add routine" }, { show: "Daily 0" }] },
      { url: "/taskopad/settings", chapter: "Settings", say: "Taskopad settings let you add your own task statuses, and quick replies for comments you write often.", do: [{ show: "Add Status" }, { click: "Quick Replies" }] },
    ],
  },
];
