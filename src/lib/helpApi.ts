"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { apiRequest } from "./api";
import { resolveStorageUrl, uploadFile } from "./filesApi";
import { useAuthStore } from "./authStore";
import { isSuperAdminRole } from "./taskPermissions";
import { HELP_TUTORIALS, type HelpTutorial } from "./helpContent";

/**
 * Help Center videos, from /api/v1/help/tutorials. Everyone signed in watches; Super Admin, or a
 * role with Help → Edit, adds, replaces, reorders, hides and deletes them. When the server can't be
 * reached the built-in list (lib/helpContent.ts) is shown instead, so Help never goes blank.
 */

const BASE = "/api/v1/help/tutorials";

export type TutorialKind = "TUTORIAL" | "TESTING";
export type TestResult = "PASSED" | "FAILED" | "NEEDS_FIX";
export type HelpLanguage = "en" | "gu" | "hi";

export interface ApiTutorial {
  id: number;
  topicKey: string;
  kind: TutorialKind;
  title: string;
  subtitle: string | null;
  language: HelpLanguage;
  playUrl: string | null;
  videoUrl: string | null;
  videoFileId: number | null;
  videoFileName: string | null;
  thumbUrl: string | null;
  thumbSourceUrl: string | null;
  thumbFileId: number | null;
  durationSec: number | null;
  chapters: string | null;
  transcript: string | null;
  /** Operation ids (lib/helpCatalog.ts) this video teaches. */
  covers: string[];
  generated: boolean;
  hidden: boolean;
  sortOrder: number;
  testResult: TestResult | null;
  testedOn: string | null;
  note: string | null;
  updatedAt: string | null;
}

export type TutorialInput = Partial<{
  topicKey: string;
  kind: TutorialKind;
  title: string;
  subtitle: string;
  language: HelpLanguage;
  videoUrl: string;
  videoFileId: number;
  thumbUrl: string;
  thumbFileId: number;
  durationSec: number;
  covers: string[];
  hidden: boolean;
  testResult: TestResult | "";
  testedOn: string;
  note: string;
}>;

export const listTutorials = () => apiRequest<ApiTutorial[]>(BASE);
export const createTutorial = (body: TutorialInput) => apiRequest<ApiTutorial>(BASE, { method: "POST", body });
export const updateTutorial = (id: number, body: TutorialInput) => apiRequest<ApiTutorial>(`${BASE}/${id}`, { method: "PUT", body });
export const deleteTutorial = (id: number) => apiRequest<void>(`${BASE}/${id}`, { method: "DELETE" });
export const reorderTutorials = (ids: number[]) => apiRequest<ApiTutorial[]>(`${BASE}/reorder`, { method: "POST", body: { ids } });

/** Upload a video or thumbnail into the Help library; returns the file id to save on a tutorial. */
export async function uploadHelpFile(file: File, onProgress?: (pct: number) => void, signal?: AbortSignal): Promise<number> {
  const node = await uploadFile(file, { projectId: null, source: { module: "HELP", id: 0, label: "Help video" }, onProgress, signal });
  if (node.fileId == null) throw new Error("The upload didn't finish — try again.");
  return node.fileId;
}

/** Clips shipped with the app (/help/…) play from the frontend; everything else from storage or the web. */
function playable(url: string | null): string {
  if (!url) return "";
  return url.startsWith("/help/") ? url : resolveStorageUrl(url);
}

export function fromApi(t: ApiTutorial): HelpTutorial {
  return {
    key: String(t.id),
    id: t.id,
    title: t.title,
    subtitle: t.subtitle ?? "",
    topicKey: t.topicKey,
    video: playable(t.playUrl),
    thumb: t.thumbUrl ? playable(t.thumbUrl) : "",
    kind: t.kind,
    hidden: t.hidden,
    language: t.language,
    durationSec: t.durationSec,
    testResult: t.testResult,
    covers: t.covers ?? [],
    api: t,
  };
}

/** Where a card opens: the module's page, on this video. */
export function tutorialHref(t: HelpTutorial): string {
  return t.id != null ? `/help/${t.topicKey}?v=${t.id}` : `/help/${t.topicKey}`;
}

/** Super Admin, or a role with Help → Edit. */
export function useCanEditHelp(): boolean {
  const user = useAuthStore((s) => s.user);
  return isSuperAdminRole(user?.role?.name) || !!user?.permissions?.includes("HELP:EDIT");
}

/** The tutorial list, kept fresh after edits. `fallback` is true when showing the built-in list. */
export function useHelpTutorials() {
  const [items, setItems] = useState<HelpTutorial[] | null>(null);
  const [fallback, setFallback] = useState(false);

  const reload = useCallback(async () => {
    try {
      const rows = await listTutorials();
      setItems(rows.map(fromApi));
      setFallback(false);
    } catch {
      setItems(HELP_TUTORIALS);
      setFallback(true);
    }
  }, []);

  useEffect(() => {
    let live = true;
    listTutorials()
      .then((rows) => live && (setItems(rows.map(fromApi)), setFallback(false)))
      .catch(() => live && (setItems(HELP_TUTORIALS), setFallback(true)));
    return () => {
      live = false;
    };
  }, []);

  return { tutorials: items, loading: items === null, fallback, reload, setTutorials: setItems };
}

// ------------------------------------------------------------------ language

export const HELP_LANGUAGES: { key: HelpLanguage; label: string; note: string }[] = [
  { key: "en", label: "English", note: "English" },
  { key: "gu", label: "ગુજરાતી", note: "Gujarati audio, English subtitles" },
  { key: "hi", label: "हिन्दी", note: "Hindi audio, English subtitles" },
];

const LANG_KEY = "hitech_help_lang";

const LANG_EVENT = "hitech-help-lang";

function readLang(): HelpLanguage {
  const saved = localStorage.getItem(LANG_KEY);
  return saved === "gu" || saved === "hi" ? saved : "en";
}

function onLangChange(cb: () => void) {
  window.addEventListener(LANG_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(LANG_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** The viewer's chosen video language, remembered on this device and shared by every switch on the page. */
export function useHelpLanguage(): [HelpLanguage, (l: HelpLanguage) => void] {
  const lang = useSyncExternalStore(onLangChange, readLang, () => "en" as HelpLanguage);
  const choose = useCallback((l: HelpLanguage) => {
    localStorage.setItem(LANG_KEY, l);
    window.dispatchEvent(new Event(LANG_EVENT));
  }, []);
  return [lang, choose];
}

/**
 * One video per lesson, in the chosen language. Versions of the same lesson share module and title;
 * when a lesson has no version in that language, its English one (or whatever exists) is shown, so
 * nothing disappears while translations are being made. Order follows the list.
 */
export function pickLanguage(list: HelpTutorial[], lang: HelpLanguage): HelpTutorial[] {
  const lessonOf = (t: HelpTutorial) => `${t.topicKey}\u0000${t.title}`;
  const best = new Map<string, HelpTutorial>();
  const rank = (t: HelpTutorial) => (t.language === lang ? 0 : (t.language ?? "en") === "en" ? 1 : 2);
  for (const t of list) {
    const k = lessonOf(t);
    const cur = best.get(k);
    if (!cur || rank(t) < rank(cur)) best.set(k, t);
  }
  const seen = new Set<string>();
  const out: HelpTutorial[] = [];
  for (const t of list) {
    const k = lessonOf(t);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(best.get(k)!);
  }
  return out;
}
