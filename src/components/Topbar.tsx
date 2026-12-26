"use client";

import { usePathname } from "next/navigation";
import { FolderKanban } from "lucide-react";
import { ProfileMenu } from "./ProfileMenu";
import { useProjects } from "@/lib/useProjects";
import { useProjectScope } from "@/lib/projectScope";
import { GlobalSearch } from "./GlobalSearch";
import { NotificationBell } from "./task/NotificationBell";
import { Select } from "./Select";
import { GuideButton } from "./guide/GuideButton";
import { LanguageSwitch } from "./LanguageSwitch";
import { WHITE_LABEL } from "@/lib/brand";
import { pageTitle } from "@/lib/naming";

export function Topbar({ title }: { title: string }) {
  const pathname = usePathname();
  // The project scope dropdown sits beside every page title — compulsory across modules (Vyapar
  // included), except the Projects screens themselves, which already are the project list / a
  // single project.
  const showProjectScope = !["/project", "/guide", "/coming-soon"].some((p) => pathname.startsWith(p));

  return (
    <header className="flex flex-shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-black/5 bg-white px-4 py-2.5 lg:h-16 lg:flex-nowrap lg:px-6 lg:py-0">
      <div className="flex w-full min-w-0 items-center gap-3 lg:w-auto">
        <h1 className="truncate text-lg font-semibold text-gray-800">{pageTitle(title)}</h1>
        {showProjectScope && <ProjectScopePicker />}
      </div>
      <div className="flex w-full flex-shrink-0 items-center justify-end gap-2 text-sm sm:gap-3 lg:w-auto text-brand-accent">
        <GlobalSearch />
        {WHITE_LABEL && <GuideButton />}
        {WHITE_LABEL && <LanguageSwitch />}
        <NotificationBell />
        <ProfileMenu />
      </div>
    </header>
  );
}

function ProjectScopePicker() {
  const { projects } = useProjects();
  const projectId = useProjectScope((s) => s.projectId);
  const setProjectId = useProjectScope((s) => s.setProjectId);

  return (
    <Select
      value={projectId}
      onChange={setProjectId}
      title="Filter this page by project"
      icon={<FolderKanban size={15} className="shrink-0 text-brand-accent" />}
      className="w-[150px] flex-shrink-0 sm:w-[240px]"
      buttonClassName="font-medium"
      options={[
        { value: "all", label: "All Projects" },
        ...projects.map((p) => ({ value: p.id, label: p.name })),
      ]}
    />
  );
}
