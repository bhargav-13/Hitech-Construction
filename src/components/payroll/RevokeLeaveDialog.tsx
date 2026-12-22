"use client";

import { useState } from "react";
import { Ban } from "lucide-react";
import { Modal } from "@/components/Modal";
import { ApiError, revokeLeave } from "@/lib/api";
import type { LeaveRequestApi, LeaveRevokeResult } from "@/lib/api";
import { bookDate } from "@/lib/format";

/**
 * Super Admin cancels an approved leave ("Cancelled by admin"): the paid days go back to the
 * member's balance, the PL / L marks the approval wrote are removed from attendance, and the
 * approval chain is closed. The server refuses anyone but Super Admin, a locked or paid payroll
 * month, and a leave a day adjustment (AD) still uses.
 */
export function RevokeLeaveDialog({
  leave,
  onClose,
  onDone,
}: {
  leave: LeaveRequestApi;
  onClose: () => void;
  onDone: (r: LeaveRevokeResult) => void;
}) {
  // Accepting the employee's request: start from the reason they gave.
  const [reason, setReason] = useState(leave.cancelRequestOpen ? leave.cancelRequestReason ?? "" : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const paid = leave.paidType === false
    ? 0
    : Math.max(0, Number(leave.days) - Number(leave.unpaidDays ?? 0) - Number(leave.adjustedPaidDays ?? 0));
  // Who is told: the member and whoever approved it (once each).
  const told = [...new Set([leave.memberName, leave.approverName].filter((n): n is string => !!n))];
  const dates = leave.fromDate === leave.toDate
    ? `${bookDate(leave.fromDate)}${leave.halfDay ? ` · ${leave.halfSession === 2 ? "2nd" : "1st"} half` : ""}`
    : `${bookDate(leave.fromDate)} → ${bookDate(leave.toDate)}`;

  async function submit() {
    if (!reason.trim()) return;
    setBusy(true);
    setError("");
    try {
      onDone(await revokeLeave(leave.id, reason.trim()));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to cancel this leave.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal onClose={onClose}>
      <div className="space-y-4 p-6">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold text-gray-800">
            <Ban size={17} className="text-rose-600" /> Cancel approved leave
          </h3>
          <p className="mt-0.5 text-xs text-gray-500">Super Admin only. The approval is taken back and can&apos;t be restored.</p>
        </div>

        <dl className="space-y-1.5 rounded-lg bg-gray-50 px-3 py-2.5 text-sm">
          <div className="flex justify-between gap-3"><dt className="text-gray-500">Member</dt><dd className="font-medium text-gray-800">{leave.memberName}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-gray-500">Leave</dt><dd className="text-gray-800">{leave.leaveTypeName}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-gray-500">Dates</dt><dd className="text-gray-800">{dates}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-gray-500">Days</dt><dd className="text-gray-800">{leave.days}</dd></div>
          {leave.approverName && (
            <div className="flex justify-between gap-3"><dt className="text-gray-500">Approved by</dt><dd className="text-gray-800">{leave.approverName}</dd></div>
          )}
        </dl>

        <ul className="space-y-1 text-xs text-gray-600">
          <li>• {paid > 0 ? <><b>{paid}</b> paid day{paid === 1 ? " goes" : "s go"} back to {leave.memberName}&apos;s leave balance.</> : "No paid days to give back (unpaid leave)."}</li>
          <li>• The leave marks on the attendance calendar are removed{leave.halfDay ? " (the day stays a Half Day)" : ""}.</li>
          <li>• {told.join(" and ")} {told.length === 1 ? "gets" : "get"} a notification with your reason.</li>
          <li>• If this month&apos;s payroll is already generated, generate it again to update pay.</li>
        </ul>

        <label className="block text-xs text-gray-500">
          Reason <span className="text-rose-500">*</span>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            autoFocus
            placeholder="e.g. Test request by a new user, approved by mistake"
            className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-800 outline-none focus:border-rose-400"
          />
        </label>

        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">
            Keep leave
          </button>
          <button
            onClick={submit}
            disabled={busy || !reason.trim()}
            className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {busy ? "Cancelling…" : "Cancel leave"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
