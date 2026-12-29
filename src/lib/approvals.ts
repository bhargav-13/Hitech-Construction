"use client";

import { useCallback, useEffect, useState } from "react";
import { create } from "zustand";
import { getAccessToken, getApprovalChainActive, getApprovalInbox, getApprovalStates, type ApprovalState } from "./api";

/**
 * Client side of the cross-feature approvals framework.
 *
 * Approval types are the backend's ApprovalEntityType names. Each Vyapar document type maps to the
 * chain that governs it (Settings → Multi Level Approval), mirroring VyaparApprovals on the server.
 */
export const DOC_APPROVAL_TYPE: Record<string, string> = {
  SALE: "SALES_INVOICE",
  SALE_RETURN: "SALE_RETURN",
  PURCHASE: "MATERIAL_PURCHASE",
  PURCHASE_RETURN: "PURCHASE_RETURN",
  PURCHASE_ORDER: "PURCHASE_ORDER",
  EXPENSE: "SITE_EXPENSE",
};
/**
 * Why a purchase order can't be downloaded or shared yet, or null when it can — the same rule on
 * every screen that prints one (KAN-202 / 217). `chainActive` = purchase orders go through approval.
 */
export function poOutputLock(st: ApprovalState | null | undefined, chainActive: boolean): string | null {
  if (st?.status === "APPROVED") return null;
  if (st?.status === "PENDING") return "Download and share open once the order is approved.";
  if (st?.status === "REJECTED") return "Rejected — fix the order and send it for approval again before issuing it.";
  return chainActive ? "Send this order for approval first — it can be downloaded once approved." : null;
}

/** Whether purchase orders go through approval at all. Null until known. */
export function usePoChainActive(on: boolean): boolean | null {
  const [active, setActive] = useState<boolean | null>(null);
  useEffect(() => {
    if (!on) return;
    let off = false;
    getApprovalChainActive("PURCHASE_ORDER")
      .then((r) => !off && setActive(!!r?.active))
      .catch(() => !off && setActive(false));
    return () => {
      off = true;
    };
  }, [on]);
  return active;
}

export const PAYMENT_APPROVAL_TYPE = "PAYMENT_ENTRY";

/** How many requests are waiting on me — shared so the sidebar badge refreshes after a decision. */
interface InboxCountState {
  count: number;
  loadedAt: number;
  refresh: () => Promise<void>;
}

export const useApprovalInboxCount = create<InboxCountState>((set) => ({
  count: 0,
  loadedAt: 0,
  refresh: async () => {
    if (!getAccessToken()) return;
    try {
      const rows = await getApprovalInbox("mine");
      set({ count: rows.length, loadedAt: Date.now() });
    } catch {
      // Older backend without the inbox endpoint, or offline — no badge rather than an error.
      set({ loadedAt: Date.now() });
    }
  },
}));

/** Vyapar documents waiting on me — the badge on Vyapar → Approvals. */
export const useVyaparApprovalCount = create<InboxCountState>((set) => ({
  count: 0,
  loadedAt: 0,
  refresh: async () => {
    if (!getAccessToken()) return;
    try {
      const rows = await getApprovalInbox("mine", "vyapar");
      set({ count: rows.length, loadedAt: Date.now() });
    } catch {
      // No Vyapar Approvals access, or an older backend — no badge.
      set({ count: 0, loadedAt: Date.now() });
    }
  },
}));

/**
 * Ladder state for the rows on a list screen, keyed by record id. `reload` re-fetches after a
 * decision. Records that never went through a chain are simply absent from the map.
 */
export function useApprovalStates(entityType: string | null | undefined, ids: number[]) {
  const [states, setStates] = useState<Record<number, ApprovalState>>({});
  const [version, setVersion] = useState(0);
  const key = ids.join(",");
  const [loadedKey, setLoadedKey] = useState("");

  useEffect(() => {
    if (!entityType || !key) return;
    let off = false;
    getApprovalStates(entityType, key.split(",").map(Number))
      .then((r) => {
        if (!off) setStates(r);
      })
      .catch(() => {
        if (!off) setStates({});
      })
      .finally(() => {
        if (!off) setLoadedKey(`${entityType}:${key}`);
      });
    return () => {
      off = true;
    };
  }, [entityType, key, version]);

  /** Re-fetch after a decision (or after the record was re-submitted). */
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  return { states, reload, loading: !!entityType && !!key && loadedKey !== `${entityType}:${key}` };
}
