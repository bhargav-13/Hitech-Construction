import type { ReimbursementApi } from "./api";

/** Who decided a claim, or who it is waiting for. */
export function claimApproverText(c: ReimbursementApi): string {
  if (c.status === "PENDING") {
    return c.waitingFor?.length ? c.waitingFor.join(", ") : "Nobody can approve claims here yet — ask Super Admin";
  }
  return c.autoApproved ? "No approval needed (within limit)" : c.approverName || "—";
}
