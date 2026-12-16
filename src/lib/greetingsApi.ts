import { apiRequest } from "./api";

// Mirrors the greeting-card and celebration endpoints in payroll-service PayrollExtrasController
// (PLAN-celebrations-and-greetings.md).

export type CardType = "BIRTHDAY" | "ANNIVERSARY" | "FESTIVAL" | "GENERAL";
export type CardDesign = "CONFETTI" | "BALLOONS" | "DIYA" | "FLORAL" | "GOLD" | "PLAIN";

export const CARD_TYPES: { value: CardType; label: string }[] = [
  { value: "BIRTHDAY", label: "Birthday" },
  { value: "ANNIVERSARY", label: "Work anniversary" },
  { value: "FESTIVAL", label: "Festival" },
  { value: "GENERAL", label: "General" },
];
export const cardTypeLabel = (t: string) => CARD_TYPES.find((x) => x.value === t)?.label ?? t;

export const CELEBRATION_EMOJIS = ["🎉", "🎂", "🪔", "🏢", "🏆", "🎊", "🙏"] as const;
export const PLACEHOLDERS = ["{name}", "{first name}", "{years}", "{company}", "{date}"] as const;

export interface GreetingCard {
  id: number;
  name: string;
  type: CardType;
  title: string;
  message: string;
  signedBy: string | null;
  design: CardDesign;
  image: string | null;
  defaultCard: boolean;
  active: boolean;
  usedBy: number;
}
export interface GreetingCardInput {
  name: string;
  type: CardType;
  title: string;
  message: string;
  signedBy?: string | null;
  design: CardDesign;
  /** A data URL; "" removes the uploaded image; undefined keeps it. */
  image?: string;
  defaultCard?: boolean;
  active?: boolean;
}

export interface Celebration {
  id: number;
  title: string;
  message: string | null;
  emoji: string;
  date: string;
  repeatsYearly: boolean;
  greetingCardId: number | null;
  greetingCardName: string | null;
  /** The people it is for; empty when it is for everyone in the company. */
  recipients: { id: number; name: string }[];
}
export interface CelebrationInput {
  title: string;
  message?: string | null;
  emoji: string;
  date: string;
  repeatsYearly: boolean;
  greetingCardId?: number | null;
  /** Leave empty to send to everyone in the company. */
  recipientIds?: number[];
}
export interface UpcomingItem {
  kind: "CELEBRATION" | "BIRTHDAY" | "ANNIVERSARY";
  date: string;
  title: string;
  emoji: string;
  message: string | null;
  celebrationId: number | null;
  userId: number | null;
  years: number | null;
  cardId: number | null;
  cardName: string | null;
  /** For a celebration: the people it is for, empty for everyone. */
  recipients: { id: number; name: string }[];
}
export interface CelebrationSettings { birthdays: boolean; anniversaries: boolean }
export interface CelebrationsOverview {
  upcoming: UpcomingItem[];
  added: Celebration[];
  missingBirthDates: { id: number; name: string }[];
  settings: CelebrationSettings;
}
export interface TodayCelebrations {
  date: string;
  /** card: the celebration's card filled in for the viewer (no id — it is a preview), or null. */
  celebrations: { id: number; title: string; message: string | null; emoji: string; card: TodayCard | null; recipientCount: number; mine: boolean }[];
  /** card: the default birthday card filled in for that person, or null. */
  birthdays: { userId: number; name: string; mine: boolean; card: TodayCard | null }[];
}
/** A card shown from the banner; its uploaded picture comes only with getTodayCelebrations(true). */
export type TodayCard = Omit<Greeting, "id"> & { id: null };
export interface Greeting {
  id: number;
  occasion: "BIRTHDAY" | "ANNIVERSARY" | "CELEBRATION";
  date: string;
  title: string;
  message: string;
  signedBy: string | null;
  design: CardDesign | "IMAGE";
  cardId: number | null;
  seen: boolean;
  image: string | null;
}
export interface SentGreeting {
  id: number; userId: number; name: string; occasion: string; date: string; title: string; seen: boolean;
}

const P = "/api/v1/payroll";

export const listGreetingCards = () => apiRequest<GreetingCard[]>(`${P}/greeting-cards`);
export const createGreetingCard = (body: GreetingCardInput) =>
  apiRequest<GreetingCard>(`${P}/greeting-cards`, { method: "POST", body });
export const updateGreetingCard = (id: number, body: GreetingCardInput) =>
  apiRequest<GreetingCard>(`${P}/greeting-cards/${id}`, { method: "PUT", body });
export const setDefaultGreetingCard = (id: number) =>
  apiRequest<GreetingCard>(`${P}/greeting-cards/${id}/default`, { method: "POST" });
export const duplicateGreetingCard = (id: number) =>
  apiRequest<GreetingCard>(`${P}/greeting-cards/${id}/duplicate`, { method: "POST" });
export const deleteGreetingCard = (id: number) =>
  apiRequest<void>(`${P}/greeting-cards/${id}`, { method: "DELETE" });

export const getCelebrations = () => apiRequest<CelebrationsOverview>(`${P}/celebrations`);
export const createCelebration = (body: CelebrationInput) =>
  apiRequest<Celebration>(`${P}/celebrations`, { method: "POST", body });
export const updateCelebration = (id: number, body: CelebrationInput) =>
  apiRequest<Celebration>(`${P}/celebrations/${id}`, { method: "PUT", body });
export const deleteCelebration = (id: number) =>
  apiRequest<void>(`${P}/celebrations/${id}`, { method: "DELETE" });
export const saveCelebrationSettings = (body: CelebrationSettings) =>
  apiRequest<CelebrationSettings>(`${P}/celebrations/settings`, { method: "PUT", body });
export const getSentGreetings = () => apiRequest<SentGreeting[]>(`${P}/celebrations/sent`);

export const getTodayCelebrations = (images = false) =>
  apiRequest<TodayCelebrations>(`${P}/celebrations/today${images ? "?images=true" : ""}`);
export const getMyGreetings = (unseen = false) =>
  apiRequest<Greeting[]>(`${P}/greetings/mine${unseen ? "?unseen=true" : ""}`);
export const markGreetingSeen = (id: number) =>
  apiRequest<void>(`${P}/greetings/${id}/seen`, { method: "POST" });

/** Fills the placeholders for a preview, the same way the server does when it sends. */
export function fillPreview(text: string, name = "Hetal Mehta", years = 3, company = "Hi-Tech Construction"): string {
  const date = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  return text
    .replaceAll("{first name}", name.trim().split(/\s+/)[0])
    .replaceAll("{name}", name.trim())
    .replaceAll("{years}", `${years} ${years === 1 ? "year" : "years"}`)
    .replaceAll("{company}", company)
    .replaceAll("{date}", date);
}
