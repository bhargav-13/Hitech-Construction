"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { isPrivateBooks } from "@/lib/api";
import { VyaparShell } from "@/components/vyapar/VyaparShell";

/** A screen of the private books. Anyone else who types its address lands on the Vyapar home. */
export function PrivateOnly({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (isPrivateBooks()) setOpen(true);
    else router.replace("/vyapar");
  }, [router]);
  return <VyaparShell>{open ? children : null}</VyaparShell>;
}
