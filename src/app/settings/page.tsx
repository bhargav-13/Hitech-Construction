"use client";

import { type ChangeEvent, type ComponentType, useEffect, useMemo, useState } from "react";
import { useCan } from "@/lib/permissions";
import { SrNoTd, SrNoTh } from "@/components/SrNo";
import { AppShell } from "@/components/AppShell";
import { MultiLevelApproval } from "@/components/settings/MultiLevelApproval";
import { CompanySettings } from "@/components/settings/CompanySettings";
import { ProjectTransfer } from "@/components/settings/ProjectTransfer";
import { RoleEditor } from "@/components/settings/RoleEditor";
import { Drawer, DrawerField } from "@/components/Drawer";
import { Spinner } from "@/components/Spinner";
import { Select } from "@/components/Select";
import { projectAvatarColor } from "@/lib/projectHelpers";
import * as api from "@/lib/api";
import type { ModuleResponse, RoleResponse, UserResponse } from "@/lib/api";
import {
  ArrowDownAZ,
  ArrowUpZA,
  Camera,
  ChevronRight,
  LayoutGrid,
  Network,
  Pencil,
  Rows3,
  Search,
  Trash2,
  UserCheck,
  UserMinus,
  UserRound,
  UserX,
  X,
} from "lucide-react";
import { DatePicker } from "@/components/DatePicker";
import { todayIST } from "@/lib/datetime";
import { RowMenu, RowMenuDivider, RowMenuItem } from "@/components/RowMenu";
import { DepartmentSelect } from "@/components/DepartmentSelect";
import { PasswordField } from "@/components/PasswordField";
import { StoredPassword } from "@/components/StoredPassword";
import { useAuthStore } from "@/lib/authStore";
import { isSuperAdminRole } from "@/lib/taskPermissions";
import { RecycleBin } from "@/components/settings/RecycleBin";

// Unimplemented sections used to be listed here as "Coming soon" placeholders — that's been removed.
// KAN-107: Recycle Bin is Super Admin only.
const SECTIONS = ["Roles & Access", "Multi Level Approval", "Companies", "Recycle Bin"] as const;
type Section = (typeof SECTIONS)[number];
const SECTION_NEED: Record<Exclude<Section, "Recycle Bin">, string> = {
  "Roles & Access": "SETTINGS_ROLES:VIEW",
  "Multi Level Approval": "SETTINGS_APPROVAL:VIEW",
  Companies: "SETTINGS_COMPANY:VIEW",
};

export default function SettingsPage() {
  // `?section=Companies` deep-links a tab — how the sidebar's company switcher gets here.
  //
  // Read straight off `window.location` rather than with `useSearchParams`. This page is fully
  // client-rendered, and `useSearchParams` opts the route out of static prerendering unless it is
  // wrapped in a Suspense boundary — without one, `next build` fails outright on /settings. The
  // Parties screen reads its own `?tab=` the same way, for the same reason.
  const [wanted, setSection] = useState<Section>(() => {
    if (typeof window === "undefined") return "Roles & Access";
    const requested = new URLSearchParams(window.location.search).get("section");
    return SECTIONS.includes(requested as Section) ? (requested as Section) : "Roles & Access";
  });

  const isSuperAdmin = isSuperAdminRole(useAuthStore((s) => s.user?.role.name));
  // KAN-211: each tab is its own row under Setting in Roles & Access.
  const can = useCan();
  const visibleSections = SECTIONS.filter((s) => {
    if (s === "Recycle Bin") return isSuperAdmin;
    // This tab is the staff list and the roles: both come from User Management.
    if (s === "Roles & Access" && !can("USER_MANAGEMENT:VIEW")) return false;
    return can(SECTION_NEED[s]);
  });
  const section = visibleSections.includes(wanted) ? wanted : visibleSections[0];

  return (
    <AppShell title="Setting">
      <div className="space-y-5">
        {/* Breadcrumb */}
        <div className="flex items-center gap-1.5 text-xs text-gray-400">
          <button
            onClick={() => setSection(visibleSections[0])}
            className="transition-colors duration-150 hover:text-gray-600 hover:underline"
          >
            Setting
          </button>
          <ChevronRight size={12} className="shrink-0" />
          <span className="font-medium text-gray-600">{section}</span>
        </div>

        {/* Horizontal section tabs */}
        <div className="flex gap-5 overflow-x-auto border-b border-gray-200">
          {visibleSections.map((s) => (
            <button
              key={s}
              onClick={() => setSection(s)}
              className={`relative -mb-px flex items-center gap-1.5 px-0.5 pb-3 text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
                section === s ? "text-brand-accent" : "text-gray-500 hover:text-gray-800"
              }`}
            >
              {s}
              <span
                className={`absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-brand-accent transition-all duration-200 ${
                  section === s ? "opacity-100" : "opacity-0"
                }`}
              />
            </button>
          ))}
        </div>

        <div className="min-w-0 flex-1">
          {section === "Roles & Access" ? (
            <RolesAndAccess />
          ) : section === "Companies" ? (
            <>
              <CompanySettings />
              {isSuperAdmin && <ProjectTransfer />}
            </>
          ) : section === "Recycle Bin" ? (
            isSuperAdmin ? <RecycleBin /> : null
          ) : section === "Multi Level Approval" ? (
            <MultiLevelApproval readOnly={!can(["SETTINGS_APPROVAL:EDIT", "APPROVAL:EDIT"])} />
          ) : (
            <p className="py-16 text-center text-sm text-gray-400">Your role has no access to any setting here.</p>
          )}
        </div>
      </div>
    </AppShell>
  );
}

// ---- Roles & Access: real data from the Spring Boot backend ----
// Members open in a right-side Drawer; a role opens the full-width RoleEditor in place of the list.
type RoleDrawerState = { mode: "create" } | { mode: "edit"; role: RoleResponse } | null;
type UserDrawerState = { mode: "create"; roleId?: number } | { mode: "edit"; user: UserResponse } | null;

function RolesAndAccess() {
  const [roles, setRoles] = useState<RoleResponse[]>([]);
  const [users, setUsers] = useState<UserResponse[]>([]);
  const [modules, setModules] = useState<ModuleResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [roleFilter, setRoleFilter] = useState<number | "all">("all");
  const [inactiveFor, setInactiveFor] = useState<UserResponse | null>(null);
  const [hierarchyView, setHierarchyView] = useState<"chart" | "list">("chart");
  const [roleDrawer, setRoleDrawer] = useState<RoleDrawerState>(null);
  const [userDrawer, setUserDrawer] = useState<UserDrawerState>(null);

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const [rolesRes, usersRes, modulesRes] = await Promise.all([
        api.getRoles(),
        api.getUsers(0, 100),
        api.getModules(),
      ]);
      setRoles(rolesRes);
      setUsers(usersRes.content);
      setModules(modulesRes);
    } catch (err) {
      setError(err instanceof api.ApiError ? err.message : "Unable to reach the server.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  const usersByRoleId = useMemo(() => {
    const map = new Map<number, UserResponse[]>();
    for (const user of users) {
      // The org chart shows who is working now; inactive members stay only in the Members list.
      if (user.role.id == null || user.isInactive) continue;
      const list = map.get(user.role.id) ?? [];
      list.push(user);
      map.set(user.role.id, list);
    }
    return map;
  }, [users]);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white py-16 text-sm text-gray-400">
        <Spinner size={16} className="text-brand-accent" />
        Loading…
      </div>
    );
  }

  // Creating or editing a role takes over the section, like the rest of the module editors: the
  // per-module permission grids need the full width a drawer can't give them.
  if (roleDrawer) {
    return (
      <RoleEditor
        modules={modules}
        roles={roles}
        existing={roleDrawer.mode === "edit" ? roleDrawer.role : undefined}
        memberCount={roleDrawer.mode === "edit" ? users.filter((u) => u.role.id === roleDrawer.role.id).length : 0}
        onCancel={() => setRoleDrawer(null)}
        onSaved={() => {
          setRoleDrawer(null);
          refresh();
        }}
      />
    );
  }

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-gray-800">Members &amp; Roles</h2>
          <p className="mt-0.5 text-sm text-gray-500">
            Access is based on role. Each role unlocks specific menus and features, set separately for each company.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            onClick={() => setRoleDrawer({ mode: "create" })}
            className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 transition-all duration-150 hover:border-gray-300 hover:bg-gray-50 active:scale-95"
          >
            + New Role
          </button>
          <button
            onClick={() => setUserDrawer({ mode: "create" })}
            className="rounded-lg bg-brand-accent px-4 py-2 text-sm font-medium text-white transition-all duration-150 hover:opacity-90 active:scale-95"
          >
            + Add Member
          </button>
        </div>
      </div>

      {error && <div className="rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-600">{error}</div>}

      <div className="rounded-xl border border-gray-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-gray-800">Org Structure</h3>
            <p className="mt-0.5 text-xs text-gray-400">
              Roles by &ldquo;reports to&rdquo;. Click a role to manage its access.
            </p>
          </div>
          <ViewToggle
            value={hierarchyView}
            onChange={setHierarchyView}
            options={[
              { value: "chart", label: "Org chart", icon: Network },
              { value: "list", label: "List", icon: Rows3 },
            ]}
          />
        </div>
        <div className="p-3">
          {roles.length === 0 ? (
            <div className="py-10 text-center text-sm text-gray-400">No roles yet.</div>
          ) : hierarchyView === "chart" ? (
            <RoleOrgChart
              roles={roles}
              usersByRoleId={usersByRoleId}
              onManage={(role) => setRoleDrawer({ mode: "edit", role })}
            />
          ) : (
            <RoleHierarchy
              roles={roles}
              usersByRoleId={usersByRoleId}
              onManage={(role) => setRoleDrawer({ mode: "edit", role })}
            />
          )}
        </div>
      </div>

      <AccountsSection
        roles={roles}
        users={users}
        roleFilter={roleFilter}
        onRoleFilterChange={setRoleFilter}
        onEditUser={(user) => setUserDrawer({ mode: "edit", user })}
        onToggleActive={async (user) => {
          try {
            await api.updateUser(user.id, { isActive: !user.isActive });
            refresh();
          } catch (err) {
            setError(err instanceof api.ApiError ? err.message : "Unable to update the user.");
          }
        }}
        onToggleInactive={async (user) => {
          if (user.isInactive) {
            try {
              await api.updateUser(user.id, { isInactive: false });
              refresh();
            } catch (err) {
              setError(err instanceof api.ApiError ? err.message : "Unable to update the user.");
            }
          } else {
            setInactiveFor(user);
          }
        }}
        onDeleteUser={async (user) => {
          if (!confirm(`Permanently delete ${user.fullName}? This removes the account entirely and can't be undone.`)) {
            return;
          }
          try {
            await api.deleteUserPermanently(user.id);
            refresh();
          } catch (err) {
            setError(err instanceof api.ApiError ? err.message : "Unable to delete the user.");
          }
        }}
      />

      {inactiveFor && (
        <MarkInactiveDialog
          user={inactiveFor}
          onClose={() => setInactiveFor(null)}
          onDone={() => {
            setInactiveFor(null);
            refresh();
          }}
        />
      )}

      {userDrawer && (
        <UserDrawer
          roles={roles}
          existing={userDrawer.mode === "edit" ? userDrawer.user : undefined}
          defaultRoleId={userDrawer.mode === "create" ? userDrawer.roleId : undefined}
          onClose={() => setUserDrawer(null)}
          onSaved={() => {
            setUserDrawer(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

function StatusPill({ active, inactive }: { active: boolean; inactive?: boolean }) {
  if (inactive) {
    return <span className="shrink-0 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">Inactive</span>;
  }
  return (
    <span
      className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-medium ${
        active ? "bg-green-50 text-green-700" : "bg-gray-100 text-gray-500"
      }`}
    >
      {active ? "Enabled" : "Disabled"}
    </span>
  );
}

/** Office vs Site posting — Site members are project-based, Office members aren't. */
function PostingPill({ staffType }: { staffType: "OFFICE" | "SITE" | null }) {
  if (!staffType) return <span className="text-gray-300">—</span>;
  const isSite = staffType === "SITE";
  return (
    <span
      className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-medium ${
        isSite ? "bg-amber-50 text-amber-700" : "bg-indigo-50 text-indigo-700"
      }`}
    >
      {isSite ? "Site" : "Office"}
    </span>
  );
}

/** Whether the member is enrolled in payroll (can punch and has a payroll profile). */
function PayrollPill({ onPayroll }: { onPayroll: boolean }) {
  if (!onPayroll) return <span className="text-gray-300">—</span>;
  return (
    <span className="shrink-0 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
      Enrolled
    </span>
  );
}

/** First+last initial, e.g. "Rakesh Shah" → "RS"; single word → first two letters. */
function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function Avatar({
  name,
  id,
  photoUrl,
  size = 32,
}: {
  name: string;
  id: string;
  photoUrl?: string | null;
  size?: number;
}) {
  if (photoUrl) {
    return (
      // Data-URL/hosted avatars — a plain img is correct here (next/image can't optimize data URLs).
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt={name}
        title={name}
        className="shrink-0 rounded-full object-cover ring-2 ring-white"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      title={name}
      className={`flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-white ${projectAvatarColor(id)}`}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.36)) }}
    >
      {initialsOf(name)}
    </div>
  );
}

/**
 * Read an image file and return a small square-ish JPEG data URL. Downscaling to ~256px keeps the
 * payload light enough to store inline on the user record (no separate file storage needed).
 */
function fileToAvatarDataUrl(file: File, max = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read failed"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("decode failed"));
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("no canvas context"));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}


/**
 * "Mark Inactive" — the member has left. Asks from which day, because attendance drops them from
 * that day on while their earlier days (and payroll) stay as they were.
 */
function MarkInactiveDialog({ user, onClose, onDone }: { user: UserResponse; onClose: () => void; onDone: () => void }) {
  const [from, setFrom] = useState(todayIST());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    setSaving(true);
    setError("");
    try {
      await api.updateUser(user.id, { isInactive: true, inactiveFrom: from || todayIST() });
      onDone();
    } catch (err) {
      setError(err instanceof api.ApiError ? err.message : "Unable to mark this member inactive.");
      setSaving(false);
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/30" onClick={onClose} />
      <div className="animate-fade-in fixed top-1/2 left-1/2 z-50 w-[min(440px,94vw)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-gray-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-800">
            <UserX size={15} className="text-amber-600" /> Mark {user.fullName} inactive
          </h3>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1 text-gray-400 hover:bg-gray-100">
            <X size={16} />
          </button>
        </div>
        <div className="space-y-3 p-5 text-sm text-gray-600">
          <p>
            From this date they won&apos;t appear in attendance and can&apos;t sign in or punch. Their past attendance,
            payroll and records are kept.
          </p>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium tracking-wide text-gray-400 uppercase">Inactive from</span>
            <DatePicker value={from} onChange={setFrom} />
          </label>
          {error && <p className="text-xs text-rose-600">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-gray-100 px-5 py-3">
          <button onClick={onClose} className="rounded-lg px-3 py-2 text-sm text-gray-600 hover:bg-gray-100">
            Cancel
          </button>
          <button
            onClick={confirm}
            disabled={saving}
            className="flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
          >
            {saving && <Spinner size={12} />} Mark Inactive
          </button>
        </div>
      </div>
    </>
  );
}

function AccountsSection({
  roles,
  users,
  roleFilter,
  onRoleFilterChange,
  onEditUser,
  onToggleActive,
  onToggleInactive,
  onDeleteUser,
}: {
  roles: RoleResponse[];
  users: UserResponse[];
  roleFilter: number | "all";
  onRoleFilterChange: (filter: number | "all") => void;
  onEditUser: (user: UserResponse) => void;
  onToggleActive: (user: UserResponse) => void;
  onToggleInactive: (user: UserResponse) => void;
  onDeleteUser: (user: UserResponse) => void;
}) {
  const [search, setSearch] = useState("");
  // Everyone is listed by default — members who have left stay visible, tagged Inactive, so they
  // can be marked active again. The filter narrows to one side when needed.
  const [statusFilter, setStatusFilter] = useState<"active" | "inactive" | "all">("all");
  const inactiveCount = users.filter((u) => u.isInactive).length;
  const [view, setView] = useState<"table" | "grid">("table");
  // Members are listed by name; the Account header flips A→Z / Z→A.
  const [nameSort, setNameSort] = useState<"asc" | "desc">("asc");

  const filtered = users.filter((user) => {
    if (roleFilter !== "all" && user.role.id !== roleFilter) return false;
    if (statusFilter === "active" && user.isInactive) return false;
    if (statusFilter === "inactive" && !user.isInactive) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return user.fullName.toLowerCase().includes(q) || (user.email ?? "").toLowerCase().includes(q);
  }).sort((a, b) => {
    const byName = a.fullName.localeCompare(b.fullName, undefined, { sensitivity: "base" });
    return nameSort === "asc" ? byName : -byName;
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-gray-800">Member Directory</h3>
          <p className="mt-0.5 text-xs text-gray-400">
            {filtered.length} of {users.length} {users.length === 1 ? "member" : "members"} — their role, posting and payroll status.
          </p>
        </div>
        {/* A role dropdown (not tabs) so the filter scales to any number of roles. */}
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={roleFilter === "all" ? "all" : String(roleFilter)}
            onChange={(v) => onRoleFilterChange(v === "all" ? "all" : Number(v))}
            size="sm"
            className="min-w-[170px]"
            options={[
              { value: "all", label: `All roles (${users.length})` },
              ...roles.map((role) => ({
                value: String(role.id),
                label: `${role.name} (${users.filter((u) => u.role.id === role.id).length})`,
              })),
            ]}
          />
          <Select
            value={statusFilter}
            onChange={(v) => setStatusFilter(v as "active" | "inactive" | "all")}
            size="sm"
            className="min-w-[140px]"
            options={[
              { value: "active", label: `Active (${users.length - inactiveCount})` },
              { value: "inactive", label: `Inactive (${inactiveCount})` },
              { value: "all", label: `All (${users.length})` },
            ]}
          />
          <div className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-1.5 transition-colors duration-150 focus-within:border-cyan-400">
            <Search size={14} className="text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search…"
              className="w-40 bg-transparent text-sm outline-none"
            />
          </div>
          <ViewToggle
            value={view}
            onChange={setView}
            options={[
              { value: "table", label: "Table", icon: Rows3 },
              { value: "grid", label: "Grid", icon: LayoutGrid },
            ]}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white py-10 text-center text-sm text-gray-400">
          No members match.
        </div>
      ) : view === "grid" ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((user) => (
            <button
              key={user.id}
              onClick={() => onEditUser(user)}
              className="group rounded-xl border border-gray-200 bg-white p-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-brand-accent hover:shadow-md active:scale-[0.99]"
            >
              <div className="flex items-center gap-3">
                <Avatar name={user.fullName} id={String(user.id)} photoUrl={user.photoUrl} size={44} />
                <div className="min-w-0">
                  <div className="truncate font-medium text-gray-800 group-hover:text-brand-accent">{user.fullName}</div>
                  <div className="truncate text-xs text-gray-400">{user.email ?? "No sign-in"}</div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="rounded-md bg-cyan-50 px-2 py-0.5 text-xs font-medium text-brand-accent">{user.role.name}</span>
                {user.departmentName && (
                  <span className="rounded-md bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">{user.departmentName}</span>
                )}
                <PostingPill staffType={user.staffType} />
                <PayrollPill onPayroll={user.onPayroll} />
                <StatusPill active={user.isActive} inactive={user.isInactive} />
              </div>
            </button>
          ))}
        </div>
      ) : (
      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full min-w-[860px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50 text-left text-gray-500">
              <SrNoTh className="py-2 pl-4 pr-1" />
              <th className="px-4 py-2 font-medium">
                <button
                  type="button"
                  onClick={() => setNameSort((d) => (d === "asc" ? "desc" : "asc"))}
                  title={nameSort === "asc" ? "Sorted A → Z — click for Z → A" : "Sorted Z → A — click for A → Z"}
                  className="inline-flex items-center gap-1.5 rounded-md px-1 -mx-1 hover:bg-gray-100 hover:text-gray-700"
                >
                  Account
                  {nameSort === "asc" ? <ArrowDownAZ size={14} className="text-brand-accent" /> : <ArrowUpZA size={14} className="text-brand-accent" />}
                </button>
              </th>
              <th className="px-4 py-2 font-medium">Role</th>
              <th className="px-4 py-2 font-medium">Department</th>
              <th className="px-4 py-2 font-medium">Posting</th>
              <th className="px-4 py-2 font-medium">Payroll</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody>
            {filtered.map((user, i) => (
              <tr
                key={user.id}
                onClick={() => onEditUser(user)}
                className="cursor-pointer border-b border-gray-50 transition-colors duration-150 last:border-b-0 even:bg-gray-50/50 hover:bg-cyan-50/40"
              >
                <SrNoTd n={i + 1} className="py-2 pl-4 pr-1" />
                <td className="px-4 py-2">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={user.fullName} id={String(user.id)} photoUrl={user.photoUrl} size={30} />
                    <div className="min-w-0">
                      <div className="font-medium text-gray-800">{user.fullName}</div>
                      <div className="truncate text-xs text-gray-400">{user.email ?? "No sign-in"}</div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-2 text-gray-600">{user.role.name}</td>
                <td className="px-4 py-2 text-gray-600">{user.departmentName ?? "—"}</td>
                <td className="px-4 py-2">
                  <PostingPill staffType={user.staffType} />
                </td>
                <td className="px-4 py-2">
                  <PayrollPill onPayroll={user.onPayroll} />
                </td>
                <td className="px-4 py-2">
                  <StatusPill active={user.isActive} inactive={user.isInactive} />
                  {user.isInactive && user.inactiveFrom && (
                    <div className="mt-0.5 text-[11px] text-gray-400">from {user.inactiveFrom.split("-").reverse().join("/")}</div>
                  )}
                </td>
                <td className="px-4 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                  <div className="inline-flex">
                    <RowMenu align="right" buttonLabel={`Actions for ${user.fullName}`}>
                      {(close) => (
                        <>
                          <RowMenuItem
                            icon={Pencil}
                            label="Edit"
                            onClick={() => {
                              close();
                              onEditUser(user);
                            }}
                          />
                          {!user.isInactive && (
                            <RowMenuItem
                              icon={user.isActive ? UserMinus : UserCheck}
                              label={user.isActive ? "Remove Access" : "Restore Access"}
                              tone={user.isActive ? "warning" : "default"}
                              onClick={() => {
                                close();
                                onToggleActive(user);
                              }}
                            />
                          )}
                          <RowMenuItem
                            icon={user.isInactive ? UserCheck : UserX}
                            label={user.isInactive ? "Mark Active" : "Mark Inactive"}
                            tone={user.isInactive ? "default" : "warning"}
                            onClick={() => {
                              close();
                              onToggleInactive(user);
                            }}
                          />
                          <RowMenuDivider />
                          <RowMenuItem
                            icon={Trash2}
                            label="Delete permanently"
                            tone="danger"
                            onClick={() => {
                              close();
                              onDeleteUser(user);
                            }}
                          />
                        </>
                      )}
                    </RowMenu>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}

/**
 * Builds the role hierarchy from "reports to". Super Admin is the fixed root; any role without a
 * valid parent falls under it, so the tree always has a single owner at the top. Shared by the
 * org-chart and list views.
 */
function buildRoleTree(roles: RoleResponse[]) {
  const byId = new Map(roles.map((r) => [r.id, r]));
  const superAdmin =
    roles.find((r) => r.name.toLowerCase() === "super admin") ?? roles.find((r) => r.isSystem);
  const childrenOf = new Map<number | "root", RoleResponse[]>();
  for (const r of roles) {
    if (superAdmin && r.id === superAdmin.id) continue; // the root itself
    const hasParent = r.reportsToRoleId != null && byId.has(r.reportsToRoleId);
    const key: number | "root" = hasParent ? r.reportsToRoleId! : superAdmin ? superAdmin.id : "root";
    const list = childrenOf.get(key) ?? [];
    list.push(r);
    childrenOf.set(key, list);
  }
  const roots = superAdmin
    ? [superAdmin]
    : (childrenOf.get("root") ?? []).sort((a, b) => a.name.localeCompare(b.name));
  return { roots, childrenOf };
}

/** A small stack of member avatars for a role card — up to four faces, then a "+N" chip. */
function AvatarStack({ members, max = 4 }: { members: UserResponse[]; max?: number }) {
  if (members.length === 0) {
    return (
      <div className="flex h-[30px] w-[30px] items-center justify-center rounded-full border border-dashed border-gray-300 text-gray-300">
        <UserRound size={15} />
      </div>
    );
  }
  const shown = members.slice(0, max);
  const extra = members.length - shown.length;
  return (
    <div className="flex -space-x-2">
      {shown.map((m) => (
        <Avatar key={m.id} name={m.fullName} id={String(m.id)} photoUrl={m.photoUrl} size={30} />
      ))}
      {extra > 0 && (
        <span className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-gray-100 text-[10px] font-semibold text-gray-500 ring-2 ring-white">
          +{extra}
        </span>
      )}
    </div>
  );
}

/**
 * The org chart — the "reports to" hierarchy drawn top-down as connected cards, each showing the
 * role's people as avatars. Scrolls horizontally inside its own container so it never breaks the
 * page layout as the org grows wider.
 */
function RoleOrgChart({
  roles,
  usersByRoleId,
  onManage,
}: {
  roles: RoleResponse[];
  usersByRoleId: Map<number, UserResponse[]>;
  onManage: (role: RoleResponse) => void;
}) {
  const { roots, childrenOf } = buildRoleTree(roles);

  function Node({ role, seen }: { role: RoleResponse; seen: Set<number> }) {
    if (seen.has(role.id)) return null; // defensive against a data loop
    const nextSeen = new Set(seen).add(role.id);
    const kids = (childrenOf.get(role.id) ?? []).sort((a, b) => a.name.localeCompare(b.name));
    const members = usersByRoleId.get(role.id) ?? [];
    return (
      <li>
        <button
          onClick={() => onManage(role)}
          className="group flex w-44 flex-col items-center rounded-xl border border-gray-200 bg-white px-3 py-3 text-center shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:border-brand-accent hover:shadow-md active:scale-[0.99]"
        >
          <AvatarStack members={members} />
          <div className="mt-2 truncate text-sm font-semibold text-gray-800 group-hover:text-brand-accent">
            {role.name}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5">
            {role.isSystem && (
              <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[9px] font-medium text-gray-500">System</span>
            )}
            <span className="text-[11px] text-gray-400">
              {members.length} {members.length === 1 ? "person" : "people"}
            </span>
          </div>
        </button>
        {kids.length > 0 && (
          <ul>
            {kids.map((k) => (
              <Node key={k.id} role={k} seen={nextSeen} />
            ))}
          </ul>
        )}
      </li>
    );
  }

  return (
    <div className="orgtree overflow-x-auto pb-3">
      {/* w-max lets the tree be as wide as it needs. Without it the centred flex row was capped at
          the container width and a wide hierarchy spilled out both sides — the left half became
          unreachable because a scroll container can't scroll into negative overflow. min-w-full
          keeps a small tree centred. */}
      <ul className="mx-auto w-max min-w-full">
        {roots.map((r) => (
          <Node key={r.id} role={r} seen={new Set()} />
        ))}
      </ul>
    </div>
  );
}

/**
 * The org ladder — roles laid out as an indented tree by "reports to". The compact list view,
 * best for deep hierarchies; the org chart is the visual alternative.
 */
function RoleHierarchy({
  roles,
  usersByRoleId,
  onManage,
}: {
  roles: RoleResponse[];
  usersByRoleId: Map<number, UserResponse[]>;
  onManage: (role: RoleResponse) => void;
}) {
  const { roots, childrenOf } = buildRoleTree(roles);

  function Node({ role, seen }: { role: RoleResponse; seen: Set<number> }) {
    if (seen.has(role.id)) return null; // defensive against a data loop
    const nextSeen = new Set(seen).add(role.id);
    const kids = (childrenOf.get(role.id) ?? []).sort((a, b) => a.name.localeCompare(b.name));
    const count = usersByRoleId.get(role.id)?.length ?? 0;
    return (
      <li>
        <button
          onClick={() => onManage(role)}
          className="group flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left transition-all duration-150 hover:bg-cyan-50/60 hover:shadow-sm active:scale-[0.99]"
        >
          <span className="h-2 w-2 shrink-0 rounded-full bg-brand-accent/70 transition-transform duration-150 group-hover:scale-125" />
          <span className="text-sm font-medium text-gray-800 group-hover:text-brand-accent">{role.name}</span>
          {role.isSystem && (
            <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-500">System</span>
          )}
          <span className="rounded-full bg-cyan-50 px-2 py-0.5 text-[10px] font-medium text-brand-accent">
            {count} {count === 1 ? "person" : "people"}
          </span>
          <ChevronRight size={14} className="ml-auto text-gray-300 transition-all duration-150 group-hover:translate-x-0.5 group-hover:text-brand-accent" />
        </button>
        {kids.length > 0 && (
          <ul className="ml-3 space-y-0.5 border-l border-gray-200 pl-3">
            {kids.map((k) => (
              <Node key={k.id} role={k} seen={nextSeen} />
            ))}
          </ul>
        )}
      </li>
    );
  }

  return (
    <ul className="space-y-0.5">
      {roots.map((r) => (
        <Node key={r.id} role={r} seen={new Set()} />
      ))}
    </ul>
  );
}

/** A compact segmented control for switching between two or more views. */
function ViewToggle<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon: ComponentType<{ size?: number }> }[];
}) {
  return (
    <div className="flex items-center gap-0.5 rounded-lg border border-gray-200 bg-gray-50 p-0.5">
      {options.map((o) => {
        const Icon = o.icon;
        const active = value === o.value;
        return (
          <button
            key={o.value}
            onClick={() => onChange(o.value)}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-all duration-150 ${
              active ? "bg-white text-brand-accent shadow-sm" : "text-gray-500 hover:text-gray-700"
            }`}
          >
            <Icon size={13} /> {o.label}
          </button>
        );
      })}
    </div>
  );
}

function UserDrawer({
  roles,
  existing,
  defaultRoleId,
  onClose,
  onSaved,
}: {
  roles: RoleResponse[];
  existing?: UserResponse;
  defaultRoleId?: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [isLoginUser, setIsLoginUser] = useState(existing?.isLoginUser ?? true);
  const [email, setEmail] = useState(existing?.email ?? "");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState(existing?.fullName ?? "");
  const [phoneNumber, setPhoneNumber] = useState(existing?.phoneNumber ?? "");
  const [roleId, setRoleId] = useState<number | "">(
    existing?.role.id ?? defaultRoleId ?? roles[0]?.id ?? ""
  );
  const [departmentId, setDepartmentId] = useState<number | "">(existing?.departmentId ?? "");
  const [staffType, setStaffType] = useState<"OFFICE" | "SITE" | "">(existing?.staffType ?? "");
  const [onPayroll, setOnPayroll] = useState(existing?.onPayroll ?? false);
  const [isActive, setIsActive] = useState(existing?.isActive ?? true);
  const [photoUrl, setPhotoUrl] = useState<string | null>(existing?.photoUrl ?? null);
  const [photoErr, setPhotoErr] = useState("");
  // Only Super Admin sets another member's password from here (see PasswordField for why the
  // current one can't be shown).
  const canSetPassword = isSuperAdminRole(useAuthStore((s) => s.user?.role.name));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function onPickPhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoErr("");
    try {
      setPhotoUrl(await fileToAvatarDataUrl(file));
    } catch {
      setPhotoErr("Couldn't read that image.");
    }
  }

  async function submit() {
    // Credentials only matter for members who actually sign in. Site labour is on the payroll for
    // attendance and payslips and has no reason to ever open the app.
    if (!fullName.trim() || roleId === "") {
      setError("Full name and role are required.");
      return;
    }
    if (isLoginUser && !email.trim()) {
      setError("An email address is required for members who sign in.");
      return;
    }
    if (isLoginUser && !existing && !password) {
      setError("A password is required for members who sign in.");
      return;
    }
    if (isLoginUser && password && password.length < 8) {
      setError("A password needs at least 8 characters.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (existing) {
        await api.updateUser(existing.id, {
          isLoginUser,
          email: isLoginUser ? email.trim() : null,
          fullName: fullName.trim(),
          phoneNumber: phoneNumber.trim() || undefined,
          roleId: roleId as number,
          departmentId: departmentId === "" ? null : (departmentId as number),
          staffType: staffType || null,
          onPayroll,
          isActive,
          // "" clears an existing photo (backend treats null as "unchanged").
          photoUrl: photoUrl ?? "",
        });
        if (isLoginUser && password && canSetPassword) await api.updateUserPassword(existing.id, password);
      } else {
        await api.createUser({
          isLoginUser,
          email: isLoginUser ? email.trim() : undefined,
          password: isLoginUser ? password : undefined,
          fullName: fullName.trim(),
          phoneNumber: phoneNumber.trim() || undefined,
          roleId: roleId as number,
          departmentId: departmentId === "" ? null : (departmentId as number),
          staffType: staffType || null,
          onPayroll,
          photoUrl: photoUrl ?? undefined,
        });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof api.ApiError ? err.message : "Unable to save the user.");
      setSaving(false);
    }
  }

  return (
    <Drawer
      title={existing ? "Edit Member" : "Add Member"}
      onClose={onClose}
      onSave={submit}
      saveLabel={saving ? "Saving…" : "Save"}
    >
      <div className="space-y-4">
        {/* Profile photo — shown on the org chart and directory. */}
        <div className="flex items-center gap-4">
          <Avatar name={fullName || "New member"} id={String(existing?.id ?? "new")} photoUrl={photoUrl} size={64} />
          <div className="flex flex-col items-start gap-1.5">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-sm font-medium text-gray-600 transition-colors duration-150 hover:bg-gray-50">
              <Camera size={14} /> {photoUrl ? "Change photo" : "Upload photo"}
              <input type="file" accept="image/*" hidden onChange={onPickPhoto} />
            </label>
            {photoUrl && (
              <button
                type="button"
                onClick={() => setPhotoUrl(null)}
                className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 transition-opacity duration-150 hover:opacity-80"
              >
                <X size={12} /> Remove
              </button>
            )}
            {photoErr && <span className="text-xs text-rose-600">{photoErr}</span>}
          </div>
        </div>

        <DrawerField label="Full Name" required>
          <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="input" />
        </DrawerField>

        {/* Sign-in access. Off = a payroll/directory record with no credentials at all. */}
        <div className="rounded-lg border border-gray-200 p-3">
          <label className="flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              checked={isLoginUser}
              onChange={(e) => setIsLoginUser(e.target.checked)}
              className="mt-0.5 rounded border-gray-300"
            />
            <span>
              <span className="text-sm font-medium text-gray-800">This member signs in</span>
              <span className="mt-0.5 block text-xs text-gray-500">
                Turn off for site labour who are on the payroll but never use the app — no email or
                password is kept for them.
              </span>
            </span>
          </label>
        </div>

        {isLoginUser && (
          <>
            <DrawerField label="Email" required>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input"
                // The email is the sign-in name: once set, only Super Admin may change it.
                disabled={!!existing && !!existing.email && !canSetPassword}
              />
              {existing?.email && canSetPassword && email.trim().toLowerCase() !== existing.email.toLowerCase() && (
                <p className="mt-1 text-xs text-amber-700">
                  {existing.fullName} will sign in with this new email from now on. Their password stays the same.
                </p>
              )}
            </DrawerField>

            {!existing ? (
              <DrawerField label="Password" required group>
                <PasswordField value={password} onChange={setPassword} />
              </DrawerField>
            ) : (
              canSetPassword &&
              existing.isLoginUser && (
                <>
                  <DrawerField label="Current password" group>
                    <StoredPassword userId={existing.id} />
                  </DrawerField>
                  <DrawerField label="Set new password" group>
                    <PasswordField value={password} onChange={setPassword} placeholder="Leave blank to keep the current one" />
                  </DrawerField>
                </>
              )
            )}
          </>
        )}

        <DrawerField label="Phone (optional)">
          <input value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} className="input" />
        </DrawerField>

        {/* Department is the org team (Civil, Electrical…) — separate from Role, which is permissions. */}
        <DrawerField label="Department">
          <DepartmentSelect value={departmentId} onChange={setDepartmentId} />
        </DrawerField>

        <DrawerField label="Role" required>
          <Select
            value={roleId === "" ? "" : String(roleId)}
            onChange={(v) => setRoleId(v ? Number(v) : "")}
            placeholder="Select role"
            options={roles.map((role) => ({ value: String(role.id), label: role.name }))}
          />
        </DrawerField>

        <DrawerField group label="Staff Type">
          <div className="flex gap-1 rounded-lg border border-gray-200 p-1">
            {([["", "Not set"], ["OFFICE", "Office"], ["SITE", "Site"]] as const).map(([val, lbl]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStaffType(val as typeof staffType)}
                className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-all duration-150 ${
                  staffType === val
                    ? "bg-brand-accent text-white shadow-sm"
                    : "text-gray-500 hover:bg-gray-50 hover:text-gray-700"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </DrawerField>

        <DrawerField label="On Payroll">
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={onPayroll}
              onChange={(e) => setOnPayroll(e.target.checked)}
              className="h-4 w-4 accent-cyan-600"
            />
            Member can punch and has a payroll profile
          </label>
        </DrawerField>

        {existing && (
          <DrawerField label="Status">
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-cyan-600"
              />
              Account enabled
            </label>
          </DrawerField>
        )}

        {error && <div className="text-xs font-medium text-rose-600">{error}</div>}
      </div>
    </Drawer>
  );
}

// ---- Previous Settings sections (Company, Notifications, Integrations, Subscription, and the
// hardcoded Roles & Access table/placeholder panels) ----
// Kept for reference; uncomment a section in SECTIONS above and restore its JSX block here
// (adjusting the `section === "..."` checks in the render tree) to bring one back.
//
// const USERS = [
//   { name: "Bhargav (You)", email: "bhargav@hitech.in", role: "Admin", status: "Active" },
//   { name: "Rakesh Shah", email: "rakesh@hitech.in", role: "Project Manager", status: "Active" },
//   { name: "Priya Mehta", email: "priya@hitech.in", role: "Finance", status: "Active" },
//   { name: "Site Desk", email: "site@hitech.in", role: "Site Supervisor", status: "Invited" },
// ];
//
// function OldSettingsPage() {
//   const [section, setSection] = useState<Section>("Company");
//   const [company, setCompany] = useState({ name: "Hi-Tech Construction", phone: "0281-2456789", address: "Office No. 420, Level 6, Imperial Heights, 150ft Ring Road, Rajkot", gstin: "24AABCH1234M1Z9" });
//   const [saved, setSaved] = useState(false);
//
//   return (
//     <AppShell title="Setting">
//       <div className="flex gap-6">
//         <aside className="w-56 shrink-0">
//           <ul className="space-y-1">
//             {SECTIONS.map((s) => (
//               <li key={s}>
//                 <button
//                   onClick={() => setSection(s)}
//                   className={`w-full rounded-lg px-3 py-2 text-left text-sm ${
//                     section === s ? "bg-cyan-50 font-medium text-brand-accent" : "text-gray-600 hover:bg-gray-50"
//                   }`}
//                 >
//                   {s}
//                 </button>
//               </li>
//             ))}
//           </ul>
//         </aside>
//
//         <div className="min-w-0 flex-1">
//           {section === "Company" && (
//             <div className="rounded-xl border border-gray-200 bg-white p-6">
//               <h3 className="mb-4 text-sm font-semibold text-gray-700">Company Details</h3>
//               <div className="grid max-w-2xl gap-4">
//                 <Field label="Company Name" value={company.name} onChange={(v) => setCompany({ ...company, name: v })} />
//                 <div className="grid grid-cols-2 gap-4">
//                   <Field label="GSTIN" value={company.gstin} onChange={(v) => setCompany({ ...company, gstin: v })} />
//                   <Field label="Phone" value={company.phone} onChange={(v) => setCompany({ ...company, phone: v })} />
//                 </div>
//                 <Field label="Registered Address" value={company.address} onChange={(v) => setCompany({ ...company, address: v })} />
//                 <div>
//                   <button
//                     onClick={() => { setSaved(true); setTimeout(() => setSaved(false), 1500); }}
//                     className="rounded-lg bg-brand-accent px-5 py-2 text-sm font-medium text-white hover:opacity-90"
//                   >
//                     {saved ? "Saved ✓" : "Save Changes"}
//                   </button>
//                 </div>
//               </div>
//             </div>
//           )}
//
//           {section === "Roles & Access" && (
//             <SimpleTable
//               columns={[{ key: "name", label: "Name" }, { key: "email", label: "Email" }, { key: "role", label: "Role" }, { key: "status", label: "Status" }]}
//               rows={USERS}
//             />
//           )}
//
//           {section === "Notifications" && (
//             <div className="rounded-xl border border-gray-200 bg-white p-6">
//               <h3 className="mb-4 text-sm font-semibold text-gray-700">Notifications</h3>
//               <div className="max-w-lg space-y-3">
//                 {["Daily progress report", "Payment due reminders", "Low stock alerts", "Overdue task alerts", "Approval requests"].map((n, i) => (
//                   <label key={n} className="flex items-center justify-between rounded-lg border border-gray-100 px-4 py-3">
//                     <span className="text-sm text-gray-700">{n}</span>
//                     <input type="checkbox" defaultChecked={i < 3} className="h-4 w-4 accent-cyan-600" />
//                   </label>
//                 ))}
//               </div>
//             </div>
//           )}
//
//           {section === "Integrations" && (
//             <div className="rounded-xl border border-gray-200 bg-white p-6">
//               <h3 className="mb-4 text-sm font-semibold text-gray-700">Integrations</h3>
//               <div className="max-w-lg space-y-3">
//                 {[["Tally", "Not Connected"], ["Zoho Books", "Not Connected"], ["WhatsApp Business", "Connected"]].map(([name, status]) => (
//                   <div key={name} className="flex items-center justify-between rounded-lg border border-gray-100 px-4 py-3">
//                     <span className="text-sm text-gray-700">{name}</span>
//                     <span className={`rounded-md px-2 py-1 text-xs ${status === "Connected" ? "bg-green-50 text-green-700" : "bg-gray-100 text-gray-500"}`}>{status}</span>
//                   </div>
//                 ))}
//               </div>
//             </div>
//           )}
//
//           {section === "Subscription" && (
//             <div className="rounded-xl border border-gray-200 bg-white p-6">
//               <h3 className="mb-1 text-sm font-semibold text-gray-700">Current Plan</h3>
//               <p className="mb-4 text-2xl font-semibold text-brand-accent">Business Pro</p>
//               <div className="grid max-w-md grid-cols-2 gap-4 text-sm">
//                 <div><div className="text-gray-400">Users</div><div className="font-medium text-gray-800">15 / 20</div></div>
//                 <div><div className="text-gray-400">Renews</div><div className="font-medium text-gray-800">31 Mar 2027</div></div>
//               </div>
//             </div>
//           )}
//
//           {["Payroll", "Holiday & Weekoff", "Workflow Controls", "Document & Fields", "Multi Level Approval", "Inspection Forms"].includes(section) && (
//             <div className="flex min-h-[300px] items-center justify-center rounded-xl border border-dashed border-gray-300 bg-white">
//               <div className="text-center">
//                 <div className="text-base font-medium text-gray-700">{section}</div>
//                 <div className="mt-1 text-sm text-gray-400">Configuration panel coming soon.</div>
//               </div>
//             </div>
//           )}
//         </div>
//       </div>
//     </AppShell>
//   );
// }
//
// function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
//   return (
//     <label className="block">
//       <span className="mb-1 block text-xs font-medium text-gray-500">{label}</span>
//       <input value={value} onChange={(e) => onChange(e.target.value)} className="input" />
//     </label>
//   );
// }
