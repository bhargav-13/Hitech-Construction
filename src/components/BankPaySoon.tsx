import Link from "next/link";
import { ArrowRight, Landmark } from "lucide-react";
import { WHITE_LABEL } from "@/lib/brand";

/** One line where payments are made, saying that paying straight from the bank is on its way. */
export function BankPaySoon() {
  if (!WHITE_LABEL) return null;
  return (
    <Link
      href="/coming-soon"
      className="group flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg bg-navy px-4 py-2.5 text-sm text-white transition-colors hover:bg-navy-soft"
    >
      <Landmark size={16} className="flex-shrink-0 text-sidebar-active" />
      <span className="font-medium">Pay vendors straight from your bank</span>
      <span className="text-slate-300">ICICI, Axis, HDFC and more</span>
      <span className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
        Coming Soon <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}
