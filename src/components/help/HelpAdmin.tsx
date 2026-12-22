"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Film, ImageIcon, Link2, MoreVertical, Pencil, Trash2, Upload, X } from "lucide-react";
import { Drawer, DrawerField } from "@/components/Drawer";
import { HELP_TOPICS, type HelpTutorial } from "@/lib/helpContent";
import { HELP_CATALOG } from "@/lib/helpCatalog";
import {
  createTutorial,
  deleteTutorial,
  updateTutorial,
  uploadHelpFile,
  type ApiTutorial,
  type HelpLanguage,
  type TestResult,
  type TutorialInput,
  type TutorialKind,
} from "@/lib/helpApi";

const MODULES = [{ key: "overview", label: "Getting started (full overview)" }, ...HELP_TOPICS.map((t) => ({ key: t.key, label: t.module }))];

const MAX_VIDEO_MB = 1024;

/** Seconds of a local video file, read from its header before upload. */
function readDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    const done = (sec: number | null) => {
      URL.revokeObjectURL(url);
      resolve(sec);
    };
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? Math.round(v.duration) : null);
    v.onerror = () => done(null);
    v.src = url;
  });
}

type Source = "upload" | "link";

/**
 * Add a Help video, or edit / replace one. A video is an upload (MP4 / WebM, stored in the file
 * library) or a link (YouTube, Vimeo, any MP4 address). Choosing a new upload or link replaces the
 * old one and keeps the card where it is.
 */
export function TutorialDrawer({
  existing,
  defaultTopic,
  onClose,
  onSaved,
}: {
  existing?: ApiTutorial | null;
  defaultTopic?: string;
  onClose: () => void;
  onSaved: (t: ApiTutorial) => void;
}) {
  const [topicKey, setTopicKey] = useState(existing?.topicKey ?? defaultTopic ?? "overview");
  const [kind, setKind] = useState<TutorialKind>(existing?.kind ?? "TUTORIAL");
  const [title, setTitle] = useState(existing?.title ?? "");
  const [subtitle, setSubtitle] = useState(existing?.subtitle ?? "");
  const [language, setLanguage] = useState<HelpLanguage>(existing?.language ?? "en");
  const [source, setSource] = useState<Source>(existing?.videoFileId ? "upload" : existing?.videoUrl ? "link" : "upload");
  const [link, setLink] = useState(existing?.videoUrl ?? "");
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [thumbFile, setThumbFile] = useState<File | null>(null);
  const [removeThumb, setRemoveThumb] = useState(false);
  const [hidden, setHidden] = useState(existing?.hidden ?? false);
  const [testResult, setTestResult] = useState<TestResult | "">(existing?.testResult ?? "");
  const [testedOn, setTestedOn] = useState(existing?.testedOn ?? "");
  const [note, setNote] = useState(existing?.note ?? "");
  const [covers, setCovers] = useState<string[]>(existing?.covers ?? []);
  const moduleOps = HELP_CATALOG.find((m) => m.key === topicKey)?.operations ?? [];
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const hasThumb = !removeThumb && (thumbFile || existing?.thumbFileId || existing?.thumbSourceUrl);

  async function save() {
    if (progress) return;
    setError(null);
    if (!title.trim()) return setError("Give the video a title.");
    if (source === "upload" && !videoFile && !existing?.videoFileId) return setError("Choose a video file to upload.");
    if (source === "link" && !link.trim()) return setError("Paste the video's link.");
    if (videoFile && videoFile.size > MAX_VIDEO_MB * 1024 * 1024) return setError(`Keep videos under ${MAX_VIDEO_MB} MB.`);

    const body: TutorialInput = { topicKey, kind, title: title.trim(), subtitle: subtitle.trim(), language, hidden, note: note.trim(), covers };
    if (kind === "TESTING") {
      body.testResult = testResult;
      if (testedOn) body.testedOn = testedOn;
    }
    abort.current = new AbortController();
    try {
      if (source === "upload" && videoFile) {
        const dur = await readDuration(videoFile);
        if (dur) body.durationSec = dur;
        setProgress("Uploading video… 0%");
        body.videoFileId = await uploadHelpFile(videoFile, (p) => setProgress(`Uploading video… ${Math.round(p)}%`), abort.current.signal);
      } else if (source === "link" && link.trim() !== (existing?.videoUrl ?? "")) {
        body.videoUrl = link.trim();
        body.durationSec = 0; // a different clip: forget the old length, the card reads the new one
      }
      if (thumbFile) {
        setProgress("Uploading thumbnail…");
        body.thumbFileId = await uploadHelpFile(thumbFile, undefined, abort.current.signal);
      } else if (removeThumb) {
        body.thumbUrl = "";
      }
      setProgress("Saving…");
      const saved = existing ? await updateTutorial(existing.id, body) : await createTutorial(body);
      onSaved(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save — try again.");
    } finally {
      setProgress(null);
    }
  }

  return (
    <Drawer
      title={existing ? "Edit help video" : "Add help video"}
      onClose={() => {
        abort.current?.abort();
        onClose();
      }}
      onSave={save}
      saveLabel={progress ?? (existing ? "Save" : "Add video")}
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <DrawerField label="Module" required>
            <select value={topicKey} onChange={(e) => setTopicKey(e.target.value)} className="input">
              {MODULES.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </DrawerField>
          <DrawerField label="Type" group>
            <div className="flex gap-1 rounded-lg bg-gray-100 p-1">
              {(["TUTORIAL", "TESTING"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKind(k)}
                  className={`flex-1 rounded-md px-2 py-1.5 text-xs font-semibold ${kind === k ? "bg-white text-gray-800 shadow-sm" : "text-gray-500"}`}
                >
                  {k === "TUTORIAL" ? "How-to tutorial" : "Testing video"}
                </button>
              ))}
            </div>
          </DrawerField>
        </div>

        <DrawerField label="Title" required>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className="input" placeholder="e.g. Raise a purchase order with GST" />
        </DrawerField>
        <DrawerField label="Short description" hint="One line under the title on the card.">
          <input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} maxLength={300} className="input" />
        </DrawerField>

        <DrawerField label="Video" required group>
          <div className="mb-2 flex gap-1 rounded-lg bg-gray-100 p-1">
            {(
              [
                ["upload", "Upload a file", Upload],
                ["link", "Paste a link", Link2],
              ] as const
            ).map(([k, label, I]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSource(k)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold ${source === k ? "bg-white text-gray-800 shadow-sm" : "text-gray-500"}`}
              >
                <I size={13} /> {label}
              </button>
            ))}
          </div>
          {source === "upload" ? (
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-gray-300 px-3 py-3 hover:border-brand-accent">
              <Film size={20} className="shrink-0 text-gray-400" />
              <span className="min-w-0 flex-1 text-sm">
                <span className="block truncate font-medium text-gray-700">
                  {videoFile?.name ?? existing?.videoFileName ?? "Choose an MP4 or WebM file"}
                </span>
                <span className="text-xs text-gray-400">
                  {videoFile
                    ? `${(videoFile.size / 1024 / 1024).toFixed(1)} MB${existing ? " — replaces the current video when you save" : ""}`
                    : existing?.videoFileId
                      ? "Choose another file to replace it"
                      : `Up to ${MAX_VIDEO_MB} MB`}
                </span>
              </span>
              <input type="file" accept="video/mp4,video/webm" hidden onChange={(e) => setVideoFile(e.target.files?.[0] ?? null)} />
            </label>
          ) : (
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              className="input"
              placeholder="https://youtube.com/watch?v=…  or  https://…/video.mp4"
              aria-label="Video link"
            />
          )}
        </DrawerField>

        <DrawerField label="Thumbnail" group hint="Optional. Without one the card shows a branded background.">
          <div className="flex items-center gap-2">
            <label className="flex flex-1 cursor-pointer items-center gap-3 rounded-lg border border-dashed border-gray-300 px-3 py-2.5 hover:border-brand-accent">
              <ImageIcon size={18} className="shrink-0 text-gray-400" />
              <span className="truncate text-sm text-gray-600">
                {thumbFile?.name ?? (hasThumb ? "Current thumbnail — choose an image to replace it" : "Choose an image (JPG / PNG)")}
              </span>
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  setThumbFile(e.target.files?.[0] ?? null);
                  setRemoveThumb(false);
                }}
              />
            </label>
            {hasThumb && (
              <button
                type="button"
                onClick={() => {
                  setThumbFile(null);
                  setRemoveThumb(true);
                }}
                className="rounded-lg border border-gray-200 p-2 text-gray-400 hover:text-rose-600"
                aria-label="Remove thumbnail"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </DrawerField>

        {moduleOps.length > 0 && (
          <DrawerField label="What this video teaches" group hint="Ticked operations count as covered on Help → Coverage.">
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-gray-200 p-2">
              {moduleOps.map((o) => (
                <label key={o.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm text-gray-700 hover:bg-gray-50">
                  <input
                    type="checkbox"
                    checked={covers.includes(o.id)}
                    onChange={(e) => setCovers((c) => (e.target.checked ? [...c, o.id] : c.filter((x) => x !== o.id)))}
                  />
                  {o.label}
                </label>
              ))}
            </div>
          </DrawerField>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <DrawerField label="Language">
            <select value={language} onChange={(e) => setLanguage(e.target.value as HelpLanguage)} className="input">
              <option value="en">English</option>
              <option value="gu">ગુજરાતી (Gujarati)</option>
              <option value="hi">हिन्दी (Hindi)</option>
            </select>
          </DrawerField>
          <DrawerField label="Visibility" group>
            <label className="flex h-[38px] cursor-pointer items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
              Hidden — only Help editors see it
            </label>
          </DrawerField>
        </div>

        {kind === "TESTING" && (
          <div className="grid gap-4 rounded-lg border border-violet-100 bg-violet-50/50 p-3 sm:grid-cols-2">
            <DrawerField label="Test result">
              <select value={testResult} onChange={(e) => setTestResult(e.target.value as TestResult | "")} className="input">
                <option value="">Not tested yet</option>
                <option value="PASSED">Passed</option>
                <option value="FAILED">Failed</option>
                <option value="NEEDS_FIX">Needs fix</option>
              </select>
            </DrawerField>
            <DrawerField label="Tested on">
              <input type="date" value={testedOn} onChange={(e) => setTestedOn(e.target.value)} className="input" />
            </DrawerField>
          </div>
        )}
        <DrawerField label="Note" hint={kind === "TESTING" ? "What was tested, and anything that failed." : "Only Help editors see this."}>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="input" />
        </DrawerField>

        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      </div>
    </Drawer>
  );
}

/** The editor's ⋯ menu on a card. */
export function TutorialMenu({
  t,
  first,
  last,
  onEdit,
  onMove,
  onChanged,
  onDeleted,
}: {
  t: HelpTutorial;
  first: boolean;
  last: boolean;
  onEdit: () => void;
  onMove: (dir: -1 | 1) => void;
  onChanged: (t: ApiTutorial) => void;
  onDeleted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  if (t.id == null) return null;
  const id = t.id;

  const run = async (fn: () => Promise<void>) => {
    setOpen(false);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "That didn't work — try again.");
    } finally {
      setBusy(false);
    }
  };

  const item = "flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40";
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={busy}
        aria-label={`Manage “${t.title}”`}
        className="flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-gray-700 shadow-md hover:bg-white disabled:opacity-60"
      >
        <MoreVertical size={16} />
      </button>
      {open && (
        <div role="menu" className="absolute top-9 right-0 z-20 w-48 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
          <button role="menuitem" className={item} onClick={() => (setOpen(false), onEdit())}>
            <Pencil size={14} /> Edit / replace video
          </button>
          <button role="menuitem" className={item} disabled={first} onClick={() => (setOpen(false), onMove(-1))}>
            <ArrowUp size={14} /> Move earlier
          </button>
          <button role="menuitem" className={item} disabled={last} onClick={() => (setOpen(false), onMove(1))}>
            <ArrowDown size={14} /> Move later
          </button>
          <button role="menuitem" className={item} onClick={() => run(async () => onChanged(await updateTutorial(id, { hidden: !t.hidden })))}>
            {t.hidden ? <Eye size={14} /> : <EyeOff size={14} />} {t.hidden ? "Show to everyone" : "Hide"}
          </button>
          <button
            role="menuitem"
            className={`${item} text-rose-600`}
            onClick={() =>
              run(async () => {
                if (!window.confirm(`Delete “${t.title}”? It goes to the Recycle Bin and can be restored from there.`)) return;
                await deleteTutorial(id);
                onDeleted();
              })
            }
          >
            <Trash2 size={14} /> Delete
          </button>
        </div>
      )}
    </div>
  );
}
