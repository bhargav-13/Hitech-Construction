"use client";

import { useState } from "react";
import { DailyPanel } from "@/components/equipment/DailyPanel";
import { Loading, Problem, Tabs } from "@/components/equipment/EquipmentBits";
import { useEquipmentCosts } from "@/components/equipment/EquipmentForms";
import { ReportPanel, ServicesPanel, UnbilledPanel, useMachines } from "@/components/equipment/MoneyPanels";

type View = "DAILY" | "SERVICE" | "UNBILLED" | "REPORT";

/** Project → Equipment: the Equipment module, held to this one site. */
export function ProjectEquipment({ projectId }: { projectId: number }) {
  const costs = useEquipmentCosts();
  const [view, setView] = useState<View>("DAILY");
  return (
    <div className="space-y-4">
      <Tabs value={view} onChange={setView} options={[{ value: "DAILY", label: "Daily" }, { value: "SERVICE", label: "Service" }, ...(costs ? [{ value: "UNBILLED" as const, label: "Unbilled" }] : []), { value: "REPORT", label: "Reports" }]} />
      {view === "DAILY" && <DailyPanel projectId={projectId} />}
      {view === "SERVICE" && <SiteServices projectId={projectId} />}
      {view === "UNBILLED" && costs && <UnbilledPanel projectId={projectId} />}
      {view === "REPORT" && <ReportPanel projectId={projectId} />}
    </div>
  );
}

function SiteServices({ projectId }: { projectId: number }) {
  const { items, error, reload } = useMachines(projectId);
  if (error && !items) return <Problem text={error} />;
  return items ? <ServicesPanel projectId={projectId} machines={items} onChanged={() => void reload()} /> : <Loading what="equipment" />;
}
