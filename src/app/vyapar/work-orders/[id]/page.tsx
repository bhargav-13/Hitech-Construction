"use client";

import { use } from "react";
import { PrivateOnly } from "@/components/vyapar/PrivateOnly";
import { WorkOrderDetail } from "@/components/procurement/WorkOrderDetail";

export default function PrivateWorkOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <PrivateOnly><WorkOrderDetail id={Number(id)} priv /></PrivateOnly>;
}
