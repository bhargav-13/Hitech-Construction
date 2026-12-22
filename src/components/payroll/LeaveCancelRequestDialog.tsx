"use client";

import { useState } from "react";
import { Modal } from "@/components/Modal";
import { ApiError, refuseLeaveCancel, requestLeaveCancel } from "@/lib/api";
import type { LeaveRequestApi } from "@/lib/api";
import { bookDate } from "@/lib/format";

/**
 * The reason step of a leave cancellation request.
 *
 * <p>"ask": the employee asks Super Admin to cancel their approved leave, which stays approved until
 * Super Admin accepts. "refuse": Super Admin turns that request down and the leave stands. (Accepting
 * is the normal "Cancel leave" dialog.)
 */
export function LeaveCancelRequestDialog({
  mode,
  leave,
  onClose,
  onDone,
}: {
  mode: "ask" | "refuse";
  leave: LeaveRequestApi;
  onClose: () => void;
  onDone: (r: LeaveRequestApi) => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ask = mode === "ask";
  const dates = leave.fromDate === leave.toDate ? bookDate(leave.fromDate) : `${bookDate(leave.fromDate)} → ${bookDate(leave.toDate)}`;

  async function submit() {
    if (!reason.trim()) return;
    setBusy(true);
    setError("");
    try {
      onDone(await (ask ? requestLeaveCancel : refuseLeaveCancel)(leave.id, reason.trim()));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : ask ? "Unable to send the request." : "Unable to refuse the request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal onClose={onClose}>
      <div className="space-y-4 p-6">
        <div>
          <h3 className="text-base font-semibold text-gray-800">{ask ? "Request cancellation" : "Refuse cancellation"}</h3>
          <p className="mt-0.5 text-xs text-gray-500">
            {ask ? "" : `${leave.memberName} · `}{leave.leaveTypeName} · {dates} · {leave.days} day{Number(leave.days) === 1 ? "" : "s"}
          </p>
        </div>
        <p className="text-sm text-gray-600">
          {ask
            ? "This goes to Super Admin. Your leave stays approved until they accept. Then it is cancelled and any paid days go back to your balance."
            : `The leave stays approved and ${leave.memberName} is told your reason.`}
        </p>
        <label className="block text-xs text-gray-500">
          Reason <span className="text-rose-500">*</span>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            autoFocus
            placeholder={ask ? "e.g. My plans changed, I will come to work" : "e.g. Your work is already covered for those days"}
            className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-800 outline-none focus:border-cyan-500"
          />
        </label>
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">Close</button>
          <button
            onClick={submit}
            disabled={busy || !reason.trim()}
            className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${ask ? "bg-brand-accent hover:opacity-90" : "bg-rose-600 hover:bg-rose-700"}`}
          >
            {busy ? "Sending…" : ask ? "Send request" : "Refuse request"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
