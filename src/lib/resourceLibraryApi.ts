"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "./api";

/**
 * The lists a job is costed from — materials (the Vyapar item catalogue) and labour (its own small
 * library). Used by Health Analysis and by a project target's Resources, so a material is picked,
 * never typed, and every module points at the same record.
 */
export type LibraryKind = "MATERIAL" | "LABOUR" | "EQUIPMENT";

export interface LibraryRow {
  id: number;
  name: string;
  category: string | null;
  unit: string;
  /** Null for a role that may not see costs. */
  rate: number | null;
}

export interface LibraryRowInput {
  name: string;
  category?: string | null;
  unit: string;
  rate: number;
}

/** One material or trade on a piece of work. `qty` is what ONE unit of the work takes. */
export interface ResourceUse {
  id: string;
  /** The library row it was picked from. Null on rows typed before there was a list. */
  refId: number | null;
  name: string;
  unit: string;
  qty: number;
  /** Copied when picked, so a later price change doesn't move a finished costing by itself. */
  rate: number;
}

/** What one unit of the work costs in these: Σ quantity for one unit × rate. */
export const buildUpRate = (rows: ResourceUse[]) =>
  Math.round(rows.reduce((s, r) => s + r.qty * r.rate, 0) * 10000) / 10000;

const BASE = "/api/v1/resource-library";
/** Machines come from the Equipment register; new ones are added there, not here. */
const path = (k: LibraryKind) =>
  k === "EQUIPMENT" ? "/api/v1/equipment/options" : `${BASE}/${k === "MATERIAL" ? "materials" : "labour"}`;

export const listLibrary = (k: LibraryKind) => apiRequest<LibraryRow[]>(path(k));
export const addLibraryRow = (k: LibraryKind, body: LibraryRowInput) =>
  apiRequest<LibraryRow>(path(k), { method: "POST", body });
export const setMaterialRate = (id: number, rate: number) =>
  apiRequest<LibraryRow>(`${path("MATERIAL")}/${id}/rate`, { method: "PUT", body: { rate } });
export const updateLabour = (id: number, body: LibraryRowInput) =>
  apiRequest<LibraryRow>(`${path("LABOUR")}/${id}`, { method: "PUT", body });
export const deleteLabour = (id: number) => apiRequest<void>(`${path("LABOUR")}/${id}`, { method: "DELETE" });

export const KIND_LABEL: Record<LibraryKind, string> = { MATERIAL: "Material", LABOUR: "Labour", EQUIPMENT: "Equipment" };
export const MATERIAL_UNITS = ["Nos", "Bag", "Kg", "MT", "Cum", "Sqm", "Rmt", "Litre", "Cft", "Brass", "Set"];
export const LABOUR_UNITS = ["Day", "Hour", "Cum", "Sqm", "Rmt", "Nos", "Kg", "MT", "Lump sum"];

export function useResourceLibrary(kind: LibraryKind) {
  const [rows, setRows] = useState<LibraryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // `loading` starts true, so only a later reload has to say so (from an event, not an effect).
  const reload = useCallback(async () => {
    try {
      setRows(await listLibrary(kind));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the list.");
    } finally {
      setLoading(false);
    }
  }, [kind]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Add or replace one row without a round trip for the whole list. */
  const put = useCallback(
    (row: LibraryRow) =>
      setRows((p) => [...p.filter((x) => x.id !== row.id), row].sort((a, b) => a.name.localeCompare(b.name))),
    [],
  );
  const drop = useCallback((id: number) => setRows((p) => p.filter((x) => x.id !== id)), []);

  return { rows, loading, error, reload, put, drop };
}
