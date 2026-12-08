"use client";

import { useMemo } from "react";
import { useCan, type Need } from "./permissions";

/**
 * What the signed-in role may see and do inside a project (Roles & Access ▸ Project, V138).
 *
 * `can` is the ordinary permission check. The two money flags exist because hiding money is not a
 * button to hide but a rule every project screen follows:
 *
 * - `seesSale` — contract value, sale rates and amounts, billed / received / to collect.
 * - `seesCost` — cost rates, overhead, budget, margin, spent / payable, labour and material cost.
 *
 * The server sends a hidden figure as 0 or null, so a screen must drop the column or tile rather
 * than print it — and must not derive anything (margin, % of value) from a hidden input.
 */
export interface ProjectAccess {
  can: (need?: Need) => boolean;
  seesSale: boolean;
  seesCost: boolean;
  /** Either kind — for a block that is only worth drawing when there is some money to show. */
  seesMoney: boolean;
}

export function useProjectAccess(): ProjectAccess {
  const can = useCan();
  return useMemo(() => {
    const seesSale = can("PROJECT_MONEY_SALE");
    const seesCost = can("PROJECT_MONEY_COST");
    return { can, seesSale, seesCost, seesMoney: seesSale || seesCost };
  }, [can]);
}
