"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Keep in sync with the slide-out/overlay-out animation durations in globals.css. */
export const DRAWER_EXIT_MS = 220;

/** Open drawers in the order they opened; Escape goes to the last one only. */
const escapeStack: (() => void)[] = [];
let escapeListening = false;
function ensureEscapeListener() {
  if (escapeListening || typeof window === "undefined") return;
  escapeListening = true;
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && escapeStack.length) escapeStack[escapeStack.length - 1]();
  });
}

/**
 * Gives a drawer/slide-over a real close animation. Instead of unmounting immediately, callers
 * render the exit classes while `closing` is true and the actual `onClose` fires once the
 * animation has finished — so panels slide out as smoothly as they slide in.
 *
 * Also wires Escape-to-close through the same animated path.
 */
export function useDrawerDismiss(
  onClose: () => void,
  exitMs: number = DRAWER_EXIT_MS,
  /**
   * Asked before every dismissal — return false to keep the panel open. Escape used to bypass the
   * caller's own guard entirely, so a half-filled form could still be lost to a stray key press.
   */
  canClose?: () => boolean,
  /** Off while the drawer is minimized to a chip — Escape shouldn't close something you can't see. */
  escapeEnabled: boolean = true,
) {
  const [closing, setClosing] = useState(false);
  // Guards against double-fires (Escape + overlay click, or a re-render mid-exit).
  const closingRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    if (canClose && !canClose()) return;
    closingRef.current = true;
    setClosing(true);
    timerRef.current = window.setTimeout(onClose, exitMs);
  }, [onClose, exitMs, canClose]);

  // Escape closes only the top-most open panel: a detail panel opened over a ledger closes alone,
  // instead of every stacked drawer closing at once.
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;
  useEffect(() => {
    if (!escapeEnabled) return;
    const entry = () => closeRef.current();
    escapeStack.push(entry);
    ensureEscapeListener();
    return () => {
      const i = escapeStack.lastIndexOf(entry);
      if (i >= 0) escapeStack.splice(i, 1);
    };
  }, [escapeEnabled]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  return { closing, requestClose };
}
