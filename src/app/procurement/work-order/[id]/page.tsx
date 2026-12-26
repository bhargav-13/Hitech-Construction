"use client";

import { use } from "react";
import { WorkOrderDetail } from "@/components/procurement/WorkOrderDetail";

export default function WorkOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return <WorkOrderDetail id={Number(use(params).id)} />;
}
