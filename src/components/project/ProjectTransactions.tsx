"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { Truck } from "lucide-react";
import { HAS_PO_EXTRAS } from "@/lib/brand";
import { BadgeButton } from "@/components/procurement/PoTrackingPanels";
import { UnbilledMaterialDrawer, countUnbilled } from "@/components/material/UnbilledMaterialDrawer";
import { InvoiceWorkspace } from "@/components/vyapar/InvoiceWorkspace";
import { PaymentWorkspace } from "@/components/vyapar/PaymentWorkspace";
import { ProjectLedger } from "@/components/project/ProjectLedger";
import type { DocType } from "@/lib/vyaparApi";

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

type Section =
  | { key: string; label: string; kind: "ledger" }
  | { key: string; label: string; kind: "doc"; docType: DocType }
  | { key: string; label: string; kind: "pay"; direction: "IN" | "OUT" };

const SECTIONS: Section[] = [
  // First, and the one the tab opens on: the whole project's books in one list.
  { key: "ledger", label: "Ledger", kind: "ledger" },
  { key: "sale", label: "Sales", kind: "doc", docType: "SALE" },
  { key: "purchase", label: "Purchases", kind: "doc", docType: "PURCHASE" },
  { key: "in", label: "Payment In", kind: "pay", direction: "IN" },
  { key: "out", label: "Payment Out", kind: "pay", direction: "OUT" },
  { key: "estimate", label: "Estimates", kind: "doc", docType: "ESTIMATE" },
  { key: "po", label: "Purchase Orders", kind: "doc", docType: "PURCHASE_ORDER" },
];

export function ProjectTransactions({ projectId }: { projectId: number }) {
  const [active, setActive] = useState(SECTIONS[0].key);
  const section = SECTIONS.find((s) => s.key === active) ?? SECTIONS[0];
  // Onsite's truck button: material delivered to this site that no purchase bill covers yet.
  const [unbilledOpen, setUnbilledOpen] = useState(false);
  const [unbilled, setUnbilled] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const refreshUnbilled = useCallback(() => {
    void countUnbilled(projectId).then(setUnbilled);
  }, [projectId]);
  useEffect(() => {
    refreshUnbilled();
  }, [refreshUnbilled]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            onClick={() => setActive(s.key)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              active === s.key
                ? "bg-brand-accent text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {s.label}
          </button>
        ))}
        <div className="ml-auto">
          {HAS_PO_EXTRAS && <BadgeButton icon={<Truck size={15} />} label="Unbilled material" count={unbilled} onClick={() => setUnbilledOpen(true)} />}
        </div>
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
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />}>
        {section.kind === "ledger" ? (
          <ProjectLedger key={`ledger-${reloadKey}`} projectId={projectId} />
        ) : section.kind === "doc" ? (
          <InvoiceWorkspace
            key={`${section.key}-${reloadKey}`}
            docType={section.docType}
            title={section.label}
            accent={section.docType === "PURCHASE" ? "rose" : "brand"}
            projectId={projectId}
            sidePanel
          />
        ) : (
          <PaymentWorkspace
            key={section.key}
            direction={section.direction}
            title={section.label}
            projectId={projectId}
            sidePanel
          />
        )}
      </Suspense>
    </div>
  );
}
