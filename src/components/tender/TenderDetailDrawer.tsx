"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Drawer } from "@/components/Drawer";
import { inrNumber } from "@/lib/format";
import type { Tender, TenderAttachment, TenderStage, TenderStatus } from "@/lib/tenderTypes";
import {
  STAGE_META,
  STATUS_META,
  shownStatus,
  SOURCE_META,
  EMD_MODE_META,
  EMD_STATE_META,
  SECURITY_TYPE_META,
  LOSS_REASON_META,
  PRIORITY_META,
} from "@/lib/tenderTypes";
import { transitionsFor, stateOf } from "@/lib/tenderStateMachine";
import { useTenderStore } from "@/lib/tenderStore";
import { isEmdRecoverable } from "@/lib/tenderMetrics";
import { SHEET_SECTIONS, SheetField, SheetNav, SheetSection, TenderSheet, daysBetween, instrumentNoLabel } from "@/components/tender/TenderSheet";
import { useCompanyProfile, bidFlags, FLAG_TONE_CLASS } from "@/lib/tenderProfile";
import { TenderFlow } from "@/components/tender/TenderFlow";
import { TenderHealthLink } from "@/components/tender/TenderHealthChip";
import { TenderActivity } from "@/components/tender/TenderActivity";
import { ApprovalTrail, ApprovalProgressPill } from "@/components/approval/ApprovalTrail";
import {
  DEADLINE_TONE_CLASS,
  DUE_TONE_CLASS,
  dueTone,
  deadlineLabel,
  deadlineTone,
  FOLLOWUP_TONE_CLASS,
  followUpLabel,
  followUpTone,
  SECURITY_DUE_TONE_CLASS,
  securityDueTone,
  dueHint,
  additionalSecuritiesOf,
  additionalTypeLabel,
  tdate,
  tiso,
  contractCalc,
  tmoney,
  tval,
} from "@/lib/tenderHelpers";
import { ArrowUpRight, Check, ExternalLink, FolderPlus, History, Hourglass, Paperclip, Pencil, Trash2, Upload, X } from "lucide-react";
import { previewFile } from "@/lib/filePreview";

/** 2 MB per file — attachments live in localStorage until there is a backend to store them. */
const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;

/** Detail of a tender — every field from the source sheet, plus its live position in the flow and
 *  the actions allowed from its current state (driven by tenderStateMachine). */
export function TenderDetailDrawer({
  tender,
  onClose,
  onEdit,
  onRequestLoss,
  onRequestProject,
}: {
  tender: Tender;
  onClose: () => void;
  onEdit?: (t: Tender) => void;
  /** Losing a tender always goes through the reason prompt, wherever it is triggered from. */
  onRequestLoss?: (t: Tender, to: TenderStage, status: TenderStatus | undefined, label: string) => void;
  onRequestProject?: (t: Tender) => void;
}) {
  const setStage = useTenderStore((s) => s.setStage);
  const setStatus = useTenderStore((s) => s.setStatus);
  const decideStage = useTenderStore((s) => s.decideStage);
  const cancelStageChange = useTenderStore((s) => s.cancelStageChange);
  const updateTender = useTenderStore((s) => s.updateTender);
  const addAttachment = useTenderStore((s) => s.addAttachment);
  const removeAttachment = useTenderStore((s) => s.removeAttachment);
  const profile = useCompanyProfile();
  // Read the live record so the flow + buttons update in place after a transition.
  const live = useTenderStore((s) => s.tenders.find((x) => x.id === tender.id)) ?? tender;
  const t = live;
  const shown = shownStatus(t);

  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [decisionNote, setDecisionNote] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const transitions = transitionsFor(t.stage);
  const extras = additionalSecuritiesOf(t);
  const flags = t.stage === "SORTING" || t.stage === "RESEARCH" ? bidFlags(t, profile) : [];

  async function attach(files: FileList) {
    for (const file of Array.from(files)) {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setMsg(`"${file.name}" is over 2 MB — too large to hold in the browser.`);
        continue;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const attachment: TenderAttachment = {
        id: `att-${Date.now().toString(36)}-${file.name}`,
        name: file.name,
        size: file.size,
        type: file.type,
        addedOn: tiso(new Date()),
        dataUrl,
      };
      addAttachment(t.id, attachment);
    }
  }

  async function decide(action: "APPROVE" | "REJECT") {
    setBusy(true);
    try {
      await decideStage(t.id, action, decisionNote.trim() || undefined);
      setDecisionNote("");
      setMsg(action === "APPROVE" ? "Stage change approved." : "Stage change rejected.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "That decision could not be recorded.");
    } finally {
      setBusy(false);
    }
  }

  async function withdraw() {
    setBusy(true);
    try {
      await cancelStageChange(t.id);
      setMsg("Stage change withdrawn.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "That request could not be withdrawn.");
    } finally {
      setBusy(false);
    }
  }

  /** Mark the EMD refunded — this is what stops it counting as blocked capital. */
  function releaseEmd() {
    updateTender(t.id, { emdState: "RELEASED", emdReleasedOn: tiso(new Date()) });
    setMsg("EMD marked as released.");
  }

  return (
    <Drawer title={`Tender ${t.tenderId || ""}`.trim()} onClose={onClose} width="max-w-2xl">
      <TenderSheet>
        <SheetNav sections={SHEET_SECTIONS.filter((x) => x.id !== "extra" || (t.customFields ?? []).length > 0)} />
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Chip className={SOURCE_META[t.source].chip}>{SOURCE_META[t.source].label}</Chip>
            <Chip className={STAGE_META[t.stage].chip}>{STAGE_META[t.stage].label}</Chip>
            {shown && <Chip className={STATUS_META[shown].chip}>{STATUS_META[shown].label}</Chip>}
            {t.priority && <Chip className={PRIORITY_META[t.priority].chip}>{PRIORITY_META[t.priority].label} priority</Chip>}
            {t.projectId != null &&
              (t.projectId > 0 ? (
                <Link
                  href={`/project/${t.projectId}`}
                  className="inline-flex items-center gap-1 rounded-full bg-cyan-50 px-2 py-0.5 text-xs font-medium text-brand-accent ring-1 ring-inset ring-cyan-600/20 hover:bg-cyan-100"
                >
                  Project #{t.projectId} <ArrowUpRight size={11} />
                </Link>
              ) : (
                <Chip className="bg-amber-50 text-amber-700 ring-amber-600/20">Handoff pending sync</Chip>
              ))}
          </div>
          <h3 className="mt-2 text-base font-semibold text-gray-800">{tval(t.nameOfWork)}</h3>
          <p className="text-sm text-gray-500">{tval(t.department)}</p>
        </div>

        {/* The bid verdict. First thing worth knowing about a tender, so it sits above the detail. */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-100 bg-gray-50/60 px-3 py-2.5">
          <span className="text-xs font-medium text-gray-500">Bid health</span>
          <TenderHealthLink tender={t} />
        </div>

        {/* Eligibility warnings, computed against our own registration and turnover */}
        {flags.length > 0 && (
          <div className="space-y-1.5">
            {flags.map((f) => (
              <div
                key={f.label}
                className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs ring-1 ring-inset ${FLAG_TONE_CLASS[f.tone]}`}
              >
                <span className="font-semibold">{f.label}</span>
                <span className="opacity-80">{f.detail}</span>
              </div>
            ))}
          </div>
        )}

        {/* Where it is in the flow */}
        <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-3">
          <TenderFlow stage={t.stage} status={t.status} projectId={t.projectId} />
          <p className="mt-2 text-xs text-gray-500">{stateOf(t.stage)?.description}</p>
        </div>

        {/* A move that has been proposed and is climbing the ladder. The tender has not moved yet. */}
        {t.pendingStage && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Hourglass size={14} className="text-amber-600" />
              <span className="text-sm font-semibold text-amber-900">
                Move to {STAGE_META[t.pendingStage].label} awaiting approval
              </span>
              <ApprovalProgressPill approval={t.approval ?? null} />
            </div>
            <p className="mt-1 text-xs text-amber-800">
              {t.approval?.awaitingRoleNames
                ? `Sitting with ${t.approval.awaitingRoleNames}. The tender stays in ${STAGE_META[t.stage].label} until they sign off.`
                : `The tender stays in ${STAGE_META[t.stage].label} until this is approved.`}
            </p>

            {t.approval && (
              <div className="mt-3 rounded-lg bg-white/70 p-2">
                <ApprovalTrail approval={t.approval} />
              </div>
            )}

            {t.canActNow ? (
              <div className="mt-3">
                <textarea
                  value={decisionNote}
                  onChange={(e) => setDecisionNote(e.target.value)}
                  rows={2}
                  placeholder="Add a note (optional)"
                  className="w-full resize-none rounded-lg border border-amber-200 bg-white px-2.5 py-2 text-sm outline-none focus:border-amber-400"
                />
                <div className="mt-2 flex gap-2">
                  <button
                    disabled={busy}
                    onClick={() => decide("APPROVE")}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Check size={15} /> Approve
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => decide("REJECT")}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
                  >
                    <X size={15} /> Reject
                  </button>
                </div>
              </div>
            ) : (
              <button
                disabled={busy}
                onClick={withdraw}
                className="mt-3 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
              >
                Withdraw request
              </button>
            )}
          </div>
        )}

        {/* What you can do next — generated from the state machine */}
        <div className="flex flex-wrap gap-2">
          {transitions.map((tr) => (
            <button
              key={`${tr.to}-${tr.label}`}
              disabled={busy || t.pendingStage != null}
              title={t.pendingStage != null ? "A stage change is already waiting for approval" : undefined}
              onClick={async () => {
                if (tr.to === "LOST" && onRequestLoss) return onRequestLoss(t, tr.to, tr.status, tr.label);
                setBusy(true);
                try {
                  // Both paths go to the server now, which may park the move for approval rather
                  // than applying it — so whatever it reports back is what gets shown.
                  const note = tr.status
                    ? await setStatus(t.id, tr.status as TenderStatus)
                    : await setStage(t.id, tr.to);
                  setMsg(note);
                } finally {
                  setBusy(false);
                }
              }}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-all duration-150 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${
                tr.tone === "primary"
                  ? "bg-brand-accent text-white hover:opacity-90"
                  : tr.tone === "danger"
                    ? "bg-rose-50 text-rose-600 ring-1 ring-inset ring-rose-600/20 hover:bg-rose-100"
                    : "border border-gray-200 text-gray-600 hover:bg-gray-50"
              }`}
            >
              {tr.label}
            </button>
          ))}
          {t.stage === "WON" && t.projectId == null && onRequestProject && (
            <button
              onClick={() => onRequestProject(t)}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white transition-all duration-150 hover:bg-emerald-700 active:scale-95"
            >
              <FolderPlus size={14} /> Create Project
            </button>
          )}
          {onEdit && (
            <button
              onClick={() => onEdit(t)}
              className="ml-auto flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 transition-all duration-150 hover:bg-gray-50 active:scale-95"
            >
              <Pencil size={13} /> Edit
            </button>
          )}
        </div>
        {msg && <div className="rounded-lg bg-cyan-50 px-3 py-2 text-sm text-brand-accent ring-1 ring-inset ring-cyan-600/20">{msg}</div>}

        <SheetSection id="commercials" title="Commercials">
          <SheetField label="Estimated Cost">{tmoney(t.estimatedCost)}</SheetField>
          <SheetField label="Contract Value"><ContractBreakup t={t} /></SheetField>
          <SheetField label="Variance %">{t.variancePct == null ? "—" : `${t.variancePct.toFixed(2)}%`}</SheetField>
          <SheetField label="Actual Value">{tmoney(t.actualValue)}</SheetField>
          <SheetField label="Fee">{tmoney(t.fee)}</SheetField>
          <SheetField label="GST">{tval(t.gst)}</SheetField>
          <SheetField label="Deposit Details">{tval(t.depositDetails)}</SheetField>
        </SheetSection>

        {/* EMD gets its own block: it is the money actually at stake. */}
        <SheetSection id="emd" title="EMD">
          <SheetField label="Amount">{tmoney(t.emd)}</SheetField>
          <SheetField label="Instrument">{t.emdMode ? EMD_MODE_META[t.emdMode].label : tval(t.emdType)}</SheetField>
          <SheetField label="State">
            {t.emdState ? (
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${EMD_STATE_META[t.emdState].chip}`}>
                {EMD_STATE_META[t.emdState].label}
              </span>
            ) : (
              "—"
            )}
          </SheetField>
          <SheetField label={instrumentNoLabel(t.emdMode)}>{tval(t.emdInstrumentNo)}</SheetField>
          <SheetField label="Paid On">{tdate(t.emdPaidOn)}</SheetField>
          <SheetField label="Released On">{tdate(t.emdReleasedOn)}</SheetField>
          <SheetField label="Validity (days)">{tval(daysBetween(t.emdPaidOn, t.emdExpiry))}</SheetField>
          <SheetField label="Expiry / Maturity">{tdate(t.emdExpiry)}</SheetField>
          {t.emdState === "PAID" && !t.emdReleasedOn && (
            <div className="col-span-full">
              <button
                onClick={releaseEmd}
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition-colors duration-150 hover:bg-emerald-100"
              >
                Mark EMD released
              </button>
              <p className="mt-1 text-[11px] text-gray-400">
                {isEmdRecoverable(t)
                  ? "This bid is lost, so the EMD is due back. Until this is set it keeps counting as blocked capital."
                  : "Until this is set the amount keeps counting as blocked capital on the dashboard."}
              </p>
            </div>
          )}
        </SheetSection>

        <SheetSection id="security" title="Security Deposit">
          <SheetField label="Type">{t.securityType ? SECURITY_TYPE_META[t.securityType].label : "—"}</SheetField>
          <SheetField label="Amount">{tmoney(t.securityAmount)}</SheetField>
          <SheetField label="Due Date">
            <SecurityDue value={t.securityDueDate} released={!!t.securityReleasedOn} />
          </SheetField>
          <SheetField label="Released On">{tdate(t.securityReleasedOn)}</SheetField>
          <SheetField label="BG Charges">{tmoney(t.bgCharges)}</SheetField>
          {/* A tender can carry several additional securities, each with its own due date. */}
          <SheetField label="Additional Security" wide>
            {extras.length === 0 ? (
              "—"
            ) : (
              <div className="overflow-hidden rounded-lg border border-gray-100">
                <div className="grid grid-cols-3 gap-3 bg-gray-50 px-3 py-1.5 text-[11px] text-gray-400">
                  <span>Type</span>
                  <span>Amount</span>
                  <span>Due Date</span>
                </div>
                {extras.map((x) => (
                  <div key={x.id} className="grid grid-cols-3 items-center gap-3 border-t border-gray-100 px-3 py-2">
                    <span className="min-w-0 truncate" title={additionalTypeLabel(x.type)}>{x.type ? additionalTypeLabel(x.type) : "—"}</span>
                    <span className="tabular-nums">{tmoney(x.amount)}</span>
                    <span>
                      <SecurityDue value={x.dueDate} released={!!t.securityReleasedOn} />
                    </span>
                  </div>
                ))}
              </div>
            )}
          </SheetField>
          {t.securityDetails && (
            <SheetField label="As recorded in the sheet" wide>
              {t.securityDetails}
            </SheetField>
          )}
        </SheetSection>

        <SheetSection id="schedule" title="Schedule">
          <SheetField label="Deadline">
            {/* Coloured only while there is still a bid to put in; a decided tender's deadline is history. */}
            {t.stage === "SORTING" || t.stage === "RESEARCH" ? (
              <span className={`text-xs ${DUE_TONE_CLASS[dueTone(t.deadline)]}`} title={dueHint(t.deadline)}>
                {tdate(t.deadline)}
              </span>
            ) : (
              tdate(t.deadline)
            )}
          </SheetField>
          <SheetField label="Next Follow Up">
            <FollowUpBadge value={t.nextFollowUp} />
          </SheetField>
          {t.nextFollowUpNote && (
            <SheetField label="Follow Up Remarks" wide>
              {t.nextFollowUpNote}
            </SheetField>
          )}
          <SheetField label="Duration">
            {tval(t.duration)}
            {t.durationMonths != null && <span className="text-gray-400"> ({t.durationMonths} mo)</span>}
          </SheetField>
          <SheetField label="Validity">
            {tval(t.validity)}
            {t.validityDays != null && <span className="text-gray-400"> ({t.validityDays} d)</span>}
          </SheetField>
          <SheetField label="Pre-bid Info">{tval(t.preBidInfo)}</SheetField>
          <SheetField label="Pre-bid Date">
            <DateWithBadge value={t.preBidDate} />
          </SheetField>
          <SheetField label="Hardcopy Due">
            <DateWithBadge value={t.hardcopyDue} />
          </SheetField>
          <SheetField label="Tech Open">{tdate(t.techOpen)}</SheetField>
          <SheetField label="Price Open">{tdate(t.priceOpen)}</SheetField>
          <SheetField label="Bid Opening">{tdate(t.openingDate)}</SheetField>
          <SheetField label="Submission Date">{tdate(t.submissionDate)}</SheetField>
          <SheetField label="Due Date">{tdate(t.dueDate)}</SheetField>
          <SheetField label="Date Received">{tdate(t.dateOfReceived)}</SheetField>
          <SheetField label="Received Status">{tval(t.receivedStatus)}</SheetField>
          <SheetField label="DLP">{tval(t.dlp)}</SheetField>
        </SheetSection>

        <SheetSection id="eligibility" title="Eligibility">
          <SheetField label="PQ Criteria">{tval(t.pqCriteria)}</SheetField>
          <SheetField label="Class">{tval(t.classReq)}</SheetField>
          <SheetField label="Lab Test">{tval(t.labTest)}</SheetField>
          <SheetField label="Price Escalation">{tval(t.priceEscalation)}</SheetField>
          {t.source === "GEM" && (
            <>
              <SheetField label="GeM Category">{tval(t.gemCategory)}</SheetField>
              <SheetField label="MSME Relaxation">{tval(t.msmeRelaxation)}</SheetField>
              <SheetField label="Experience & Turnover">{tval(t.experienceTurnover)}</SheetField>
              <SheetField label="Eligibility Status">{tval(t.eligibilityStatus)}</SheetField>
            </>
          )}
        </SheetSection>

        <SheetSection id="bid" title="Bid / Award">
          <SheetField label="Firm">{tval(t.firm)}</SheetField>
          <SheetField label="Price Bid Stage">{tval(t.priceBidStage)}</SheetField>
        </SheetSection>

        {/* Outcome intelligence — the part the spreadsheet has no answer for. */}
        {(t.lossReason || t.lossReasonLabel || t.l1Bidder || t.ourRank != null) && (
          <SheetSection id="outcome" title="Outcome">
            <SheetField label="Loss Reason">
              {t.lossReasonLabel ?? (t.lossReason ? LOSS_REASON_META[t.lossReason].label : "—")}
            </SheetField>
            <SheetField label="Our Rank">{t.ourRank == null ? "—" : `L${t.ourRank}`}</SheetField>
            <SheetField label="L1 Bidder">{tval(t.l1Bidder)}</SheetField>
            <SheetField label="L1 Value">{tmoney(t.l1Value)}</SheetField>
            {t.lossNote && (
              <SheetField label="Note" wide>
                {t.lossNote}
              </SheetField>
            )}
          </SheetSection>
        )}

        <SheetSection id="location" title="Location">
          <SheetField label="Location" wide>{tval(t.location)}</SheetField>
          <SheetField label="Office Address" wide><span className="whitespace-pre-line">{tval(t.officeAddress)}</span></SheetField>
        </SheetSection>

        {/* Attachments */}
        <div className="border-t border-gray-100 pt-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-xs font-semibold tracking-wide text-gray-500 uppercase">Attachments</h4>
            <button
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-1 text-xs font-medium text-brand-accent hover:underline"
            >
              <Upload size={12} /> Add file
            </button>
            <input
              ref={fileRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) void attach(e.target.files);
                e.target.value = "";
              }}
            />
          </div>
          {(t.attachments ?? []).length === 0 ? (
            <p className="text-xs text-gray-400">Nothing attached yet.</p>
          ) : (
            <ul className="divide-y divide-gray-50 rounded-lg border border-gray-100">
              {(t.attachments ?? []).map((a) => (
                <li key={a.id} className="flex items-center gap-2 px-3 py-2">
                  <Paperclip size={13} className="shrink-0 text-gray-300" />
                  <button
                    type="button"
                    onClick={() => previewFile({ name: a.name, url: a.dataUrl })}
                    className="min-w-0 flex-1 truncate text-left text-sm text-gray-700 hover:text-brand-accent"
                    title={a.name}
                  >
                    {a.name}
                  </button>
                  <span className="shrink-0 text-[11px] text-gray-400">{(a.size / 1024).toFixed(0)} KB</span>
                  <button
                    onClick={() => removeAttachment(t.id, a.id)}
                    aria-label={`Remove ${a.name}`}
                    className="shrink-0 rounded p-1 text-gray-300 hover:bg-rose-50 hover:text-rose-500"
                  >
                    <Trash2 size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {(t.customFields ?? []).length > 0 && (
          <SheetSection id="extra" title="Additional Fields">
            {(t.customFields ?? []).map((cf) => (
              <SheetField key={cf.id} label={cf.label || "—"}>
                {tval(cf.value)}
              </SheetField>
            ))}
          </SheetSection>
        )}

        <SheetSection id="documents" title="Documents & Notes">
          <SheetField label="Stage Documents" wide>{tval(t.stageDocuments)}</SheetField>
          <SheetField label="Uploaded Documents" wide>{tval(t.uploadedDocuments)}</SheetField>
          <SheetField label="View Documents" wide>
            {t.viewDocumentsUrl ? (
              <a
                href={t.viewDocumentsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-brand-accent hover:underline"
              >
                {t.viewDocuments ?? "Open folder"} <ExternalLink size={12} />
              </a>
            ) : t.viewDocuments ? (
              /^https?:\/\//.test(t.viewDocuments) ? (
                <a
                  href={t.viewDocuments}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-brand-accent hover:underline"
                >
                  Open link <ExternalLink size={12} />
                </a>
              ) : (
                t.viewDocuments
              )
            ) : (
              "—"
            )}
          </SheetField>
          <SheetField label="Remarks" wide>{tval(t.remarks)}</SheetField>
        </SheetSection>

        {/* Last activity — the same feed Taskopad renders on a task, over this tender's own trail. */}
        <div className="rounded-xl border border-gray-100 bg-white p-3">
          <div className="mb-2 flex items-center gap-1.5">
            <History size={13} className="text-gray-400" />
            <h4 className="text-[11px] font-semibold tracking-wide text-gray-400 uppercase">Last Activity</h4>
          </div>
          <TenderActivity tenderId={t.id} approval={t.approval} />
        </div>
      </TenderSheet>
    </Drawer>
  );
}

function DateWithBadge({ value }: { value?: string | null }) {
  const tone = deadlineTone(value);
  return (
    <span className="inline-flex items-center gap-1.5">
      {tdate(value)}
      {tone !== "none" && tone !== "ok" && (
        <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${DEADLINE_TONE_CLASS[tone]}`}>
          {deadlineLabel(value)}
        </span>
      )}
    </span>
  );
}

/** A security deposit's due date, coloured by how close it is while the deposit is still held. */
function SecurityDue({ value, released }: { value?: string | null; released: boolean }) {
  if (!value) return <>—</>;
  if (released) return <>{tdate(value)}</>;
  return (
    <span className={`text-xs ${SECURITY_DUE_TONE_CLASS[securityDueTone(value)]}`} title={dueHint(value)}>
      {tdate(value)}
    </span>
  );
}

/** Next follow-up date with a colour-coded, days-away badge (<5 red, 5–15 yellow, >15 green). */
function FollowUpBadge({ value }: { value?: string | null }) {
  const tone = followUpTone(value);
  return (
    <span className="inline-flex items-center gap-1.5">
      {tdate(value)}
      {tone !== "none" && (
        <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${FOLLOWUP_TONE_CLASS[tone]}`}>
          {followUpLabel(value)}
        </span>
      )}
    </span>
  );
}

/**
 * Variation / Tender Value / GST / TOTAL, with the total picked out: the sheet's own text for a
 * migrated tender, otherwise worked out with the client's formula. Neither gives the plain figure.
 */
export function ContractBreakup({ t }: { t: Tender }) {
  const calc = contractCalc(t.estimatedCost, t.variancePct);
  const lines: [string, string][] = t.contractBreakup
    ? t.contractBreakup.split(/\n+/).flatMap((l) => {
        const m = /^(.+?)\s*:\s*(.+)$/.exec(l.trim());
        return m ? [[m[1], m[2]] as [string, string]] : [];
      })
    : calc
      ? [
          ["Variation", inrNumber(calc.variation)],
          ["Tender Value", inrNumber(calc.tenderValue)],
          ["GST(18%)", inrNumber(calc.gst)],
          ["TOTAL", inrNumber(calc.total)],
        ]
      : [];
  // A contract value typed by hand no longer matches the formula, so only the figure is shown.
  const typed = !t.contractBreakup && calc && t.contractValue != null && Math.abs(calc.total - t.contractValue) > 1;
  if (lines.length === 0 || typed) return <>{tmoney(t.contractValue)}</>;
  return (
    <div className="inline-grid grid-cols-[auto_auto] gap-x-3">
      {lines.map(([label, value]) => {
        const total = /^total$/i.test(label);
        return (
          <div key={label} className={`col-span-2 grid grid-cols-subgrid ${total ? "font-semibold text-gray-900" : ""}`}>
            <span>{label}</span>
            <span className="text-right tabular-nums">{value}</span>
          </div>
        );
      })}
    </div>
  );
}

function Chip({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${className}`}>{children}</span>
  );
}
