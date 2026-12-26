"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

/** A thin bar across the top from the moment a link is clicked until the next page is drawn. */
export function RouteProgress() {
  const pathname = usePathname();
  /** The page the click happened on; still being there means the next one has not arrived. */
  const [leaving, setLeaving] = useState<string | null>(null);

  useEffect(() => {
    let giveUp = 0;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.origin !== window.location.origin) return;
      if (a.pathname === window.location.pathname) return;
      setLeaving(window.location.pathname);
      window.clearTimeout(giveUp);
      giveUp = window.setTimeout(() => setLeaving(null), 10_000);
    };
    // Capture: Next's own link handler prevents the default before a bubbling listener would run.
    document.addEventListener("click", onClick, true);
    return () => {
      window.clearTimeout(giveUp);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  if (leaving === null || leaving !== pathname) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[9900] h-[3px]">
      <div className="animate-route-bar h-full bg-gradient-to-r from-brand-accent via-sidebar-active to-amber-400" />
    </div>
  );
}
