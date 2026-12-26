"use client";

import { use } from "react";
import { PrivateOnly } from "@/components/vyapar/PrivateOnly";
import { PrivateMachine } from "@/components/vyapar/PrivateEquipment";

export default function PrivateMachinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <PrivateOnly><PrivateMachine id={Number(id)} /></PrivateOnly>;
}
