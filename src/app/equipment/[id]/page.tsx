"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { MachineView } from "@/components/equipment/MachineView";

/** One machine across every project. */
export default function EquipmentDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  return (
    <AppShell title="Equipment">
      <Link href="/equipment" className="mb-3 inline-flex items-center gap-1 text-sm text-gray-500 hover:text-brand-accent"><ChevronLeft size={15} /> All equipment</Link>
      <MachineView id={Number(params.id)} onDeleted={() => router.push("/equipment")} />
    </AppShell>
  );
}
