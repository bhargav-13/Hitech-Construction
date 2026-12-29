"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight, Repeat } from "lucide-react";
import { notifyFormTouched } from "@/lib/formDirty";
import { maskTyped, parseTypedDate, toTypedDate } from "@/lib/typedDate";

export type RecurrenceRule = "NONE" | "CUSTOM" | "WEEKLY" | "MONTHLY" | "QUARTERLY" | "HALF_YEARLY" | "YEARLY";

export const RECURRENCE_OPTIONS: { value: RecurrenceRule; label: string }[] = [
  { value: "CUSTOM", label: "Custom" },
  { value: "WEEKLY", label: "Weekly" },
  { value: "MONTHLY", label: "Monthly" },
  { value: "QUARTERLY", label: "Quarterly" },
  { value: "HALF_YEARLY", label: "Half Yearly" },
  { value: "YEARLY", label: "Yearly" },
];

/** Weekday codes as the server stores them ("MON,THU"), Sunday first like the calendar. */
export const DAY_CODES = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function parseDayCodes(csv: string | null | undefined): string[] {
  return (csv ?? "")
    .split(",")
    .map((d) => d.trim().toUpperCase().slice(0, 3))
    .filter((d) => (DAY_CODES as readonly string[]).includes(d));
}

export function daysLabel(csv: string | null | undefined): string {
  return parseDayCodes(csv)
    .map((c) => DAY_SHORT[(DAY_CODES as readonly string[]).indexOf(c)])
    .join(", ");
}

/** S M T W T F S toggles over a "MON,THU" string. */
export function WeekdayPicker({
  value,
  onChange,
  tone = "accent",
}: {
  value: string | null | undefined;
  onChange: (csv: string) => void;
  tone?: "accent" | "danger";
}) {
  const on = parseDayCodes(value);
  return (
    <div className="flex gap-1">
      {DAY_CODES.map((code, i) => {
        const active = on.includes(code);
        return (
          <button
            key={code}
            type="button"
            title={DAY_SHORT[i]}
            onClick={() => {
              const next = active ? on.filter((c) => c !== code) : [...on, code];
              onChange(DAY_CODES.filter((c) => next.includes(c)).join(","));
            }}
            className={`h-7 w-7 rounded-full text-xs font-medium transition-colors duration-150 ${
              active
                ? tone === "danger"
                  ? "bg-rose-500 text-white"
                  : "bg-brand-accent text-white"
                : "border border-gray-200 text-gray-500 hover:border-brand-accent hover:text-brand-accent"
            }`}
          >
            {WEEKDAYS[i]}
          </button>
        );
      })}
    </div>
  );
}

export function recurrenceLabel(rule: RecurrenceRule | null | undefined, interval = 1): string {
  if (!rule || rule === "NONE") return "Does not repeat";
  if (rule === "CUSTOM") return interval > 1 ? `Every ${interval} days` : "Every day";
  return RECURRENCE_OPTIONS.find((o) => o.value === rule)?.label ?? "Repeats";
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const MONTHS_SHORT = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const NAV = "rounded-lg p-1.5 text-gray-400 transition-colors duration-150 hover:bg-gray-100 hover:text-gray-700";
const PICK = "cursor-pointer rounded-lg border border-gray-200 bg-white px-2 py-1 text-sm font-medium text-gray-700 outline-none hover:border-cyan-300 focus:border-cyan-500";
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

function toIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
/** Parses yyyy-MM-dd as a LOCAL date (new Date("2026-07-21") would be UTC and can shift a day). */
function fromIso(value: string): Date | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}
function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/**
 * Date field with a custom calendar popup. When `recurrence` handlers are supplied the popup also
 * offers a "Recurring Tasks" switch — turning it on reveals the repeat frequencies (Custom, Weekly,
 * Monthly, Quarterly, Half Yearly), so a due date and its repeat rule are chosen in one place.
 *
 * The popup is portaled with fixed positioning, so no parent's overflow can clip it.
 */
export function DatePicker({
  value,
  onChange,
  min,
  max,
  placeholder = "Select date",
  title = "Date",
  defaultMonth,
  disabled,
  className = "",
  recurrence,
  onRecurrenceChange,
  recurrenceInterval = 1,
  onRecurrenceIntervalChange,
  recurrenceDays,
  onRecurrenceDaysChange,
  recurrenceExcludeDays,
  onRecurrenceExcludeDaysChange,
  recurrenceUntil,
  onRecurrenceUntilChange,
}: {
  value: string;
  onChange: (v: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  /** What the date is, for screen readers. */
  title?: string;
  /** Where an empty field opens (yyyy-MM-dd) — a birth date is nowhere near today. */
  defaultMonth?: string;
  disabled?: boolean;
  className?: string;
  recurrence?: RecurrenceRule;
  onRecurrenceChange?: (r: RecurrenceRule) => void;
  recurrenceInterval?: number;
  onRecurrenceIntervalChange?: (n: number) => void;
  /** Weekly: the weekdays it falls on ("MON,THU"). */
  recurrenceDays?: string | null;
  onRecurrenceDaysChange?: (csv: string) => void;
  /** Custom: weekdays an occurrence must never land on. */
  recurrenceExcludeDays?: string | null;
  onRecurrenceExcludeDaysChange?: (csv: string) => void;
  /** Last date of the series (yyyy-MM-dd); empty = no end. */
  recurrenceUntil?: string | null;
  onRecurrenceUntilChange?: (v: string) => void;
}) {
  const supportsRecurrence = typeof onRecurrenceChange === "function";
  const rule: RecurrenceRule = recurrence ?? "NONE";

  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: -9999, left: -9999 });
  const [mounted, setMounted] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [typed, setTyped] = useState("");
  const [badTyped, setBadTyped] = useState(false);

  const selected = fromIso(value);
  const [cursor, setCursor] = useState<Date>(() => selected ?? new Date());

  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const WIDTH = 340;

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!open) return;
    setCursor(fromIso(value) ?? fromIso(defaultMonth ?? "") ?? new Date());
    setTyped(toTypedDate(value));
    setBadTyped(false);
  }, [open, value, defaultMonth]);

  useLayoutEffect(() => {
    if (!open) return;
    const b = btnRef.current?.getBoundingClientRect();
    const h = popRef.current?.offsetHeight ?? 0;
    if (!b) return;
    const spaceBelow = window.innerHeight - b.bottom;
    const openUp = h > 0 && spaceBelow < h + 12 && b.top > spaceBelow;
    const top = openUp ? b.top - h - 6 : b.bottom + 6;
    const left = Math.min(Math.max(8, b.left), Math.max(8, window.innerWidth - WIDTH - 8));
    setPos({ top: Math.max(8, top), left });
  }, [open, showRules]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (
        popRef.current && !popRef.current.contains(e.target as Node) &&
        btnRef.current && !btnRef.current.contains(e.target as Node)
      ) {
        close();
      }
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function close() {
    setOpen(false);
    setShowRules(false);
  }

  // Calendar grid: leading blanks then each day of the month.
  const cells = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    const lead = first.getDay();
    const out: (Date | null)[] = Array.from({ length: lead }, () => null);
    for (let d = 1; d <= daysInMonth; d++) out.push(new Date(cursor.getFullYear(), cursor.getMonth(), d));
    return out;
  }, [cursor]);

  const minDate = fromIso(min ?? "");
  const maxDate = fromIso(max ?? "");
  const today = new Date();
  const years = useMemo(() => {
    const now = new Date().getFullYear();
    const from = Math.min(minDate?.getFullYear() ?? now - 100, cursor.getFullYear());
    const to = Math.max(maxDate?.getFullYear() ?? now + 20, cursor.getFullYear());
    return Array.from({ length: to - from + 1 }, (_, i) => to - i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [min, max, cursor]);

  function pick(d: Date) {
    onChange(toIso(d));
    // The calendar is portalled to the document root, so nothing here bubbles to the drawer this
    // field lives in — raise the touch signal from the trigger button, which does.
    notifyFormTouched(btnRef.current);
    close();
  }

  const display = selected
    ? `${String(selected.getDate()).padStart(2, "0")} ${MONTHS_SHORT[selected.getMonth()]} ${selected.getFullYear()}`
    : "";

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={`group flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-left transition-all duration-150 ${
          open ? "border-cyan-500 ring-2 ring-cyan-500/15" : "border-gray-200 hover:border-cyan-300"
        } ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"} ${className}`}
      >
        <CalendarDays
          size={15}
          className={`shrink-0 transition-colors duration-150 ${open ? "text-brand-accent" : "text-gray-400 group-hover:text-brand-accent"}`}
        />
        <span className={`flex-1 truncate text-sm ${display ? "text-gray-700" : "text-gray-400"}`}>
          {display || placeholder}
        </span>
        {supportsRecurrence && rule !== "NONE" && (
          <span className="flex shrink-0 items-center gap-1 rounded-md bg-cyan-50 px-1.5 py-0.5 text-[10px] font-medium text-brand-accent">
            <Repeat size={9} /> {recurrenceLabel(rule, recurrenceInterval)}
          </span>
        )}
      </button>

      {open && mounted &&
        createPortal(
          <div
            ref={popRef}
            data-floating-panel=""
            style={{ position: "fixed", top: pos.top, left: pos.left, width: WIDTH }}
            className="animate-menu-pop z-50 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-2xl ring-1 ring-black/[0.04]"
          >
            {/* Recurring switch */}
            {supportsRecurrence && (
              <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                <span className="text-sm font-semibold text-gray-800">Recurring Tasks</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={rule !== "NONE"}
                  onClick={() => {
                    if (rule === "NONE") {
                      setShowRules(true);
                    } else {
                      onRecurrenceChange?.("NONE");
                      setShowRules(false);
                    }
                  }}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 ${
                    rule !== "NONE" ? "bg-brand-accent" : "bg-gray-200"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${
                      rule !== "NONE" ? "left-[22px]" : "left-0.5"
                    }`}
                  />
                </button>
              </div>
            )}

            {/* Frequency list — shown while choosing a repeat rule */}
            {showRules ? (
              <div className="animate-fade-in py-1">
                {RECURRENCE_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    onClick={() => {
                      onRecurrenceChange?.(o.value);
                      // Weekly and Custom have more to set (weekdays, interval, exclusions) — stay here.
                      if (o.value !== "WEEKLY" && o.value !== "CUSTOM" && !onRecurrenceUntilChange) setShowRules(false);
                    }}
                    className={`flex w-full items-center justify-between px-4 py-2.5 text-left text-sm transition-colors duration-150 hover:bg-gray-50 ${
                      rule === o.value ? "font-medium text-brand-accent" : "text-gray-700"
                    }`}
                  >
                    {o.label}
                    {rule === o.value && <span className="h-1.5 w-1.5 rounded-full bg-brand-accent" />}
                  </button>
                ))}
                {rule === "CUSTOM" && (
                  <div className="space-y-2 border-t border-gray-100 px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-500">Every</span>
                      <input
                        type="number"
                        min={1}
                        value={recurrenceInterval}
                        onChange={(e) => onRecurrenceIntervalChange?.(Math.max(1, Number(e.target.value) || 1))}
                        className="w-16 rounded-lg border border-gray-200 px-2 py-1 text-sm outline-none focus:border-cyan-500"
                      />
                      <span className="text-xs text-gray-500">day(s)</span>
                    </div>
                    {onRecurrenceExcludeDaysChange && (
                      <div>
                        <div className="mb-1 text-[11px] font-medium text-gray-500">Exclude weekdays</div>
                        <WeekdayPicker value={recurrenceExcludeDays} onChange={onRecurrenceExcludeDaysChange} tone="danger" />
                      </div>
                    )}
                  </div>
                )}
                {rule === "WEEKLY" && onRecurrenceDaysChange && (
                  <div className="border-t border-gray-100 px-4 py-2.5">
                    <div className="mb-1 text-[11px] font-medium text-gray-500">Repeat on</div>
                    <WeekdayPicker value={recurrenceDays} onChange={onRecurrenceDaysChange} />
                    {!parseDayCodes(recurrenceDays).length && (
                      <div className="mt-1 text-[10px] text-gray-400">None picked: repeats on the due date&apos;s weekday.</div>
                    )}
                  </div>
                )}
                {rule !== "NONE" && onRecurrenceUntilChange && (
                  <div className="flex items-center gap-2 border-t border-gray-100 px-4 py-2.5">
                    <span className="text-xs text-gray-500">Recurring end date</span>
                    <input
                      type="date"
                      value={recurrenceUntil ?? ""}
                      min={value || undefined}
                      onChange={(e) => onRecurrenceUntilChange(e.target.value)}
                      className="flex-1 rounded-lg border border-gray-200 px-2 py-1 text-sm outline-none focus:border-cyan-500"
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setShowRules(false)}
                  className="w-full border-t border-gray-100 px-4 py-2 text-center text-xs font-medium text-gray-500 transition-colors duration-150 hover:text-gray-800"
                >
                  Back to calendar
                </button>
              </div>
            ) : (
              <div className="p-4">
                {supportsRecurrence && rule !== "NONE" && (
                  <button
                    type="button"
                    onClick={() => setShowRules(true)}
                    className="mb-3 flex w-full items-center justify-between rounded-lg bg-cyan-50 px-3 py-2 text-left text-xs text-brand-accent hover:bg-cyan-100/70"
                  >
                    <span className="flex items-center gap-1.5 font-medium">
                      <Repeat size={12} />
                      {recurrenceLabel(rule, recurrenceInterval)}
                      {rule === "WEEKLY" && parseDayCodes(recurrenceDays).length > 0 && ` · ${daysLabel(recurrenceDays)}`}
                      {rule === "CUSTOM" && parseDayCodes(recurrenceExcludeDays).length > 0 && ` · not ${daysLabel(recurrenceExcludeDays)}`}
                      {recurrenceUntil ? ` · until ${recurrenceUntil}` : ""}
                    </span>
                    <span className="font-medium">Edit</span>
                  </button>
                )}
                <div className="mb-3">
                  <input
                    autoFocus
                    value={typed}
                    onChange={(e) => {
                      const next = maskTyped(e.target.value, typed);
                      setTyped(next);
                      const d = fromIso(parseTypedDate(next) ?? "");
                      setBadTyped(false);
                      if (d) setCursor(d);
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      const d = fromIso(parseTypedDate(typed) ?? "");
                      if (d && !(minDate && d < minDate) && !(maxDate && d > maxDate)) pick(d);
                      else setBadTyped(true);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    inputMode="numeric"
                    placeholder="Type DD/MM/YYYY, then Enter"
                    aria-label={title}
                    className={`w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-cyan-500 ${badTyped ? "border-rose-400" : "border-gray-200"}`}
                  />
                  {badTyped && <p className="mt-1 text-[11px] text-rose-600">{parseTypedDate(typed) ? "That date isn't allowed here." : "Type it as DD/MM/YYYY."}</p>}
                </div>

                {/* Month and year pick directly — a birth date is decades away from today's month. */}
                <div className="mb-2 flex items-center justify-between gap-1">
                  <button type="button" aria-label="Previous month" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} className={NAV}>
                    <ChevronLeft size={16} />
                  </button>
                  <div className="flex gap-1.5">
                    <select aria-label="Month" value={cursor.getMonth()} onChange={(e) => setCursor(new Date(cursor.getFullYear(), Number(e.target.value), 1))} className={PICK}>
                      {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
                    </select>
                    <select aria-label="Year" value={cursor.getFullYear()} onChange={(e) => setCursor(new Date(Number(e.target.value), cursor.getMonth(), 1))} className={PICK}>
                      {years.map((y) => <option key={y} value={y}>{y}</option>)}
                    </select>
                  </div>
                  <button type="button" aria-label="Next month" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} className={NAV}>
                    <ChevronRight size={16} />
                  </button>
                </div>

                  <>
                    <div className="grid grid-cols-7 text-center text-[11px] font-medium text-gray-400">
                      {WEEKDAYS.map((d, i) => (
                        <div key={i} className="py-1">{d}</div>
                      ))}
                    </div>
                    <div className="grid grid-cols-7 gap-y-1">
                      {cells.map((d, i) => {
                        if (!d) return <div key={`e-${i}`} />;
                        const isSel = selected ? sameDay(d, selected) : false;
                        const isToday = sameDay(d, today);
                        const blocked = (minDate && d < minDate) || (maxDate && d > maxDate);
                        return (
                          <button
                            key={toIso(d)}
                            type="button"
                            disabled={!!blocked}
                            onClick={() => pick(d)}
                            className={`mx-auto flex h-9 w-9 items-center justify-center rounded-full text-sm transition-all duration-150 ${
                              isSel
                                ? "bg-brand-accent font-semibold text-white shadow-sm"
                                : isToday
                                  ? "border border-gray-300 text-gray-800 hover:bg-gray-100"
                                  : "text-gray-700 hover:bg-cyan-50 hover:text-brand-accent"
                            } ${blocked ? "cursor-not-allowed opacity-30 hover:bg-transparent" : "active:scale-90"}`}
                          >
                            {d.getDate()}
                          </button>
                        );
                      })}
                    </div>

                    {/* Footer shortcuts */}
                    <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-2.5">
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => pick(new Date())}
                          className="rounded-md px-2 py-1 text-xs font-medium text-brand-accent transition-colors duration-150 hover:bg-cyan-50"
                        >
                          Today
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const t = new Date();
                            t.setDate(t.getDate() + 1);
                            pick(t);
                          }}
                          className="rounded-md px-2 py-1 text-xs font-medium text-gray-500 transition-colors duration-150 hover:bg-gray-100"
                        >
                          Tomorrow
                        </button>
                      </div>
                      {value && (
                        <button
                          type="button"
                          onClick={() => {
                            onChange("");
                            notifyFormTouched(btnRef.current);
                            close();
                          }}
                          className="rounded-md px-2 py-1 text-xs font-medium text-gray-400 transition-colors duration-150 hover:text-rose-600"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </>
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
}
