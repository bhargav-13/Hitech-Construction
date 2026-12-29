"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { Truck } from "lucide-react";
import { BadgeButton } from "@/components/procurement/PoTrackingPanels";
import { UnbilledMaterialDrawer, countUnbilled } from "@/components/material/UnbilledMaterialDrawer";
import { InvoiceWorkspace } from "@/components/vyapar/InvoiceWorkspace";
import { PaymentWorkspace } from "@/components/vyapar/PaymentWorkspace";
import type { DocType } from "@/lib/vyaparApi";
import { useCan, type Need } from "@/lib/permissions";

/**
 * Project → Transaction tab.
 *
 * <p>This renders the *same* Vyapar surfaces as `/vyapar/sale`, `/vyapar/purchase` and
 * `/vyapar/payments`, pinned to one project. Nothing is reimplemented: a project doesn't own money,
 * it's a lens onto the books. Creating a document from here files it against this project, so it
 * can never be orphaned from the site it was entered under.
 *
 * <p>Replaces the previous version, which listed transactions from a local demo store that had no
 * connection to the backend at all.
 */

/**
 * `need` is what the server checks before it lists that kind of entry (VyaparController): the
 * document's own feature, or Reports, which reads everything. A section the role can't list is not
 * offered — it used to be, and answered "Your role doesn't allow this" when opened.
 */
type Section = { key: string; label: string; need: Need } & (
  | { kind: "doc"; docType: DocType }
  | { kind: "pay"; direction: "IN" | "OUT" }
);

const SECTIONS: Section[] = [
  { key: "sale", label: "Sales", kind: "doc", docType: "SALE", need: ["VYAPAR_SALE_INVOICE", "VYAPAR_REPORTS"] },
  { key: "purchase", label: "Purchases", kind: "doc", docType: "PURCHASE", need: ["VYAPAR_PURCHASE_BILL", "VYAPAR_REPORTS"] },
  { key: "in", label: "Payment In", kind: "pay", direction: "IN", need: ["VYAPAR_PAYMENT", "VYAPAR_REPORTS"] },
  { key: "out", label: "Payment Out", kind: "pay", direction: "OUT", need: ["VYAPAR_PAYMENT", "VYAPAR_REPORTS"] },
  { key: "estimate", label: "Estimates", kind: "doc", docType: "ESTIMATE", need: ["VYAPAR_SALE_ESTIMATE", "VYAPAR_REPORTS"] },
  { key: "po", label: "Purchase Orders", kind: "doc", docType: "PURCHASE_ORDER", need: ["VYAPAR_PURCHASE_ORDER", "VYAPAR_REPORTS"] },
];

/** The Transaction tab is worth showing when at least one of its sections is. */
export const TRANSACTION_NEED: Need = [...new Set(SECTIONS.flatMap((s) => s.need))];

/** KAN-173: the delivered-but-unbilled list, its own row under Project in Roles & Access. */
export const UNBILLED_NEED: Need = ["PROJECT_UNBILLED", "PROCUREMENT_PURCHASES"];

export function ProjectTransactions({ projectId }: { projectId: number }) {
  const can = useCan();
  const sections = SECTIONS.filter((s) => can(s.need));
  const [active, setActive] = useState(SECTIONS[0].key);
  // Falls to the first section the role may open — Sales is not everyone's first.
  const section = sections.find((s) => s.key === active) ?? sections[0];
  const canUnbilled = can(UNBILLED_NEED);
  // Onsite's truck button: material delivered to this site that no purchase bill covers yet.
  const [unbilledOpen, setUnbilledOpen] = useState(false);
  const [unbilled, setUnbilled] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const refreshUnbilled = useCallback(() => {
    if (canUnbilled) void countUnbilled(projectId).then(setUnbilled);
  }, [projectId, canUnbilled]);
  useEffect(() => {
    refreshUnbilled();
  }, [refreshUnbilled]);

  if (!section && !canUnbilled) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {sections.map((s) => (
          <button
            key={s.key}
            onClick={() => setActive(s.key)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              section?.key === s.key
                ? "bg-brand-accent text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {s.label}
          </button>
        ))}
        {canUnbilled && (
          <div className="ml-auto">
            <BadgeButton icon={<Truck size={15} />} label="Unbilled material" count={unbilled} onClick={() => setUnbilledOpen(true)} />
          </div>
        )}
      </div>
      {unbilledOpen && (
        <UnbilledMaterialDrawer
          projectId={projectId}
          onClose={() => {
            setUnbilledOpen(false);
            refreshUnbilled();
          }}
          onBilled={() => {
            refreshUnbilled();
            setReloadKey((k) => k + 1);
          }}
        />
      )}

      {/* Both workspaces read query params, which needs a boundary for the production build. */}
      {!section && <p className="rounded-xl border border-dashed border-gray-200 bg-white py-12 text-center text-sm text-gray-400">Open Unbilled material to turn deliveries into purchase bills.</p>}
      {section && <Suspense fallback={<div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />}>
        {section.kind === "doc" ? (
          <InvoiceWorkspace
            key={`${section.key}-${reloadKey}`}
            docType={section.docType}
            title={section.label}
            accent={section.docType === "PURCHASE" ? "rose" : "brand"}
            projectId={projectId}
          />
        ) : (
          <PaymentWorkspace
            key={section.key}
            direction={section.direction}
            title={section.label}
            projectId={projectId}
          />
        )}
      </Suspense>}
    </div>
  );
}
