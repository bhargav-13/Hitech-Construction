"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { isPrivateBooks, leavePrivateBooks } from "@/lib/api";

/**
 * The private books exist inside Vyapar and nowhere else.
 *
 * While they are open every request this tab makes is answered from the private books, so the rest
 * of the ERP — projects, payroll, tenders — would look empty, and anything done there would be
 * filed where nobody will find it. Stepping outside Vyapar therefore closes them: the key is
 * dropped and the page the user was heading for loads fresh against the company's normal data.
 */
export function PrivateBooksGuard() {
  const pathname = usePathname();
  useEffect(() => {
    if (!isPrivateBooks()) return;
    if (pathname === "/vyapar" || pathname.startsWith("/vyapar/")) return;
    leavePrivateBooks(pathname + window.location.search);
  }, [pathname]);
  return null;
}
