"use client";

import { useCallback, useEffect, useState } from "react";
import * as api from "@/lib/api";
import * as vyapar from "@/lib/vyaparApi";
import { getProjectMembers } from "@/lib/tasksApi";
import type { UserResponse } from "@/lib/api";
import type { Party } from "@/lib/vyaparApi";
import { PARTY_TYPES, type LibraryParty, type LibraryPartyType } from "@/lib/libraryTypes";

/**
 * Vyapar stores only CUSTOMER/SUPPLIER, so the finer library type (Material Supplier, Labour
 * Contractor…) is kept in the party's free-text `partyGroup`. A group that isn't a known type just
 * falls back to the broad one, which keeps parties created directly in Vyapar working here.
 */
function libraryTypeOfParty(party: Party): LibraryPartyType {
  const group = party.partyGroup?.trim();
  if (group && (PARTY_TYPES as readonly string[]).includes(group)) {
    return group as LibraryPartyType;
  }
  return party.partyType === "CUSTOMER" ? "Client" : "Other Vendor";
}

function memberToParty(user: UserResponse): LibraryParty {
  const subtitle = [user.role.name, user.departmentName].filter(Boolean).join(" · ");
  return {
    key: `member:${user.id}`,
    sourceId: user.id,
    source: "member",
    // Site postings are on-site workers; office postings are staff.
    type: user.staffType === "SITE" ? "Worker" : "Staff",
    name: user.fullName,
    phone: user.phoneNumber,
    email: user.email,
    photoUrl: user.photoUrl,
    isActive: user.isActive,
    subtitle: subtitle || null,
    balance: null,
    raw: { source: "member", user },
  };
}

function vyaparToParty(party: Party): LibraryParty {
  const subtitle = [party.city, party.gstin].filter(Boolean).join(" · ");
  return {
    key: `vyapar:${party.id}`,
    sourceId: party.id,
    source: "vyapar",
    type: libraryTypeOfParty(party),
    name: party.name,
    phone: party.phone,
    email: party.email,
    photoUrl: null,
    isActive: party.isActive,
    subtitle: subtitle || null,
    balance: party.balance,
    raw: { source: "vyapar", party },
  };
}

/**
 * Loads every party from both backing systems and merges them into one list. Read-only — writes go
 * back through the source's own API so there's no second copy of the data to keep in sync.
 *
 * KAN-166: with a project picked in the header, only that project's parties are listed — its
 * members (staff and workers posted there) and the Vyapar parties the project's own Party tab shows:
 * its own, shared ones used on it, and ones added to its directory.
 */
export function useLibraryParties(projectId?: number) {
  const [parties, setParties] = useState<LibraryParty[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    // Each source is read with its own permission — Members needs USER_MANAGEMENT:VIEW, Vyapar
    // parties VYAPAR/PROCUREMENT/WAREHOUSE:VIEW. A buyer usually has only the second, so a refusal
    // from one source leaves that half out instead of failing the whole library with "Access is
    // denied". Only when both are refused is there nothing to show.
    let refusals = 0;
    let firstError: unknown = null;
    const orEmpty = <T,>(p: Promise<T>, empty: T) =>
      p.catch((err) => {
        refusals++;
        firstError ??= err;
        return empty;
      });
    try {
      const [usersRes, vyaparRes, scope] = await Promise.all([
        orEmpty(api.getUsers(0, 500), { content: [] as UserResponse[], page: 0, size: 0, totalElements: 0, totalPages: 0 }),
        orEmpty(vyapar.getParties(), [] as Party[]),
        projectId == null
          ? Promise.resolve(null)
          : Promise.all([
              // Needs PROJECT_MEMBERS:VIEW; without it staff stay unfiltered rather than vanishing.
              getProjectMembers(projectId).catch(() => null),
              vyapar.getParties(undefined, projectId, true).catch(() => [] as Party[]),
              vyapar.getProjectPartyMembers(projectId).catch(() => [] as number[]),
            ]),
      ]);
      // Settings ▸ Members still lists an inactive member (to make them Active); here they are hidden.
      let users = usersRes.content.filter((u) => !u.isInactive);
      let vyaparParties = vyaparRes;
      if (scope) {
        const [memberIds, own, directory] = scope;
        const partyIds = new Set([...own.map((p) => p.id), ...directory]);
        if (memberIds) {
          const userIds = new Set(memberIds);
          users = users.filter((u) => userIds.has(u.id));
        }
        vyaparParties = vyaparParties.filter((p) => partyIds.has(p.id) || p.projectId === projectId);
      }
      setParties([...users.map(memberToParty), ...vyaparParties.map(vyaparToParty)]);
      if (refusals === 2) throw firstError;
    } catch (err) {
      setError(err instanceof api.ApiError ? err.message : "Unable to reach the server.");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { parties, loading, error, refresh };
}
