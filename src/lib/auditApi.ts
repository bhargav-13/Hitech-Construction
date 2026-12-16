import { apiRequest } from "./api";

export type AuditActionApi = "CREATE" | "UPDATE" | "DELETE" | "LOGIN" | "LOGOUT";

// Mirrors api-contracts/audit.yaml (audit-service). One row per state-changing API call.
export interface AuditLog {
  id: number;
  actorUserId: number | null;
  actorEmail: string | null;
  actorName: string | null;
  actorRole: string | null;
  action: AuditActionApi;
  entityType: string | null;
  entityId: string | null;
  /** The project this action concerned, when it concerned one. Null on rows written before V43. */
  projectId: number | null;
  summary: string | null;
  httpMethod: string | null;
  path: string | null;
  statusCode: number | null;
  ipAddress: string | null;
  userAgent: string | null;
  /** KAN-85: JSON of what changed (see AuditChange). Null on older rows and on reads/sign-ins. */
  details?: string | null;
  /** V144: why a failed action failed — the error message the user was shown. */
  errorMessage?: string | null;
  createdAt: string;
}

/** One record a call changed, field by field. */
export interface AuditChange {
  entity: string;
  id: string | null;
  label: string | null;
  op: "CREATE" | "UPDATE" | "DELETE";
  fields: { field: string; from: string | null; to: string | null }[];
}

export function parseAuditDetails(details: string | null | undefined): AuditChange[] {
  if (!details) return [];
  try {
    const v = JSON.parse(details);
    return Array.isArray(v) ? (v as AuditChange[]) : [];
  } catch {
    return [];
  }
}

export interface AuditLogPage {
  content: AuditLog[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface AuditActor {
  id: number;
  name: string;
  email: string;
}

export interface AuditFilterOptions {
  actions: AuditActionApi[];
  entityTypes: string[];
  actors: AuditActor[];
}

export interface AuditQuery {
  page?: number;
  size?: number;
  actorUserId?: number;
  action?: string;
  entityType?: string;
  /** Narrow the trail to one record — the Tender sidebar's activity feed reads its own history. */
  entityId?: string;
  from?: string; // ISO date (inclusive), e.g. 2026-07-01
  to?: string; // ISO date (inclusive)
  q?: string; // free text over summary, path and actor
  /** Only actions that concerned this project — backs the project workspace timeline. */
  projectId?: number;
}

export function getAuditLogs(query: AuditQuery = {}) {
  const qs = new URLSearchParams();
  Object.entries(query).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  });
  return apiRequest<AuditLogPage>(`/api/v1/audit-logs?${qs.toString()}`);
}

export function getAuditFilters() {
  return apiRequest<AuditFilterOptions>("/api/v1/audit-logs/filters");
}
