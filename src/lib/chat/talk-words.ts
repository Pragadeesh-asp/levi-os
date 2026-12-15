import { addDays, daysBetween } from "../dates";
import { isStyle, type Speaker, type Style } from "./voice";

/** How Levi talks to this player, and what it may do. */
export interface TalkSettings {
  style: Style;
  tease: number;
  simple: boolean;
  bed: number;
  wake: number;
  ai: boolean;
  taught: Record<string, string>;
}
export const DEFAULT_TALK: TalkSettings = { style: "friendly", tease: 1, simple: false, bed: 1380, wake: 420, ai: false, taught: {} };

/** What the chat opens with. */
export type Opening = "first" | "morning" | "day" | "back" | "soon" | "night" | "away";

/** One check-in, as much of it as the opening needs. */
export interface Told {
  kind: string;
  entry_date: string;
  part: string | null;
  score: number | null;
  mission_id: string | null;
  created_at: string;
}

export interface Talk {
  settings: TalkSettings;
  opening: Opening;
  /** The last two feelings of today and yesterday, newest last. */
  recent: number[];
  /** Several hard days lately. */
  lowDays: boolean;
  goal: { title: string; done: boolean } | null;
  /** Yesterday's main goal, when it is still open. */
  oldGoal: string | null;
  /** Today's open missions. */
  open: string[];
  /** Small side quests already taken today. */
  quests: string[];
  date: string;
  part: "morning" | "afternoon" | "evening";
  seed: number;
}

/** Chooses the opening from the hour and what was already told. `told` is newest first. */
export function openingFor(isNew: boolean, hour: number, today: string, told: readonly Told[], now: number): Opening {
  if (isNew) return "first";
  const last = told[0];
  const mine = told.filter((t) => t.entry_date === today);
  if (last && !mine.length && daysBetween(last.entry_date, today) >= 3) return "away";
  if (hour >= 20 && !mine.some((t) => t.part === "day")) return "night";
  if (!mine.length) return hour >= 4 && hour < 14 ? "morning" : hour < 4 ? "back" : "day";
  return now - Date.parse(last.created_at) < 2 * 3600_000 ? "soon" : "back";
}

const isFeeling = (t: Told) => t.kind === "feel" && t.part !== "spend" && t.score !== null;
export const recentFeelings = (today: string, told: readonly Told[]): number[] =>
  told.filter((t) => isFeeling(t) && t.entry_date >= addDays(today, -1)).slice(0, 2).map((t) => t.score ?? 0).reverse();
export const hardDays = (today: string, told: readonly Told[]): boolean =>
  new Set(told.filter((t) => isFeeling(t) && (t.score ?? 0) <= -2 && t.entry_date >= addDays(today, -6)).map((t) => t.entry_date)).size >= 3;
/** The player feels bad right now: no jokes, calm words. */
export const isGentle = (recent: readonly number[]) => recent.slice(-2).some((score) => score <= -2);

/** Small things to do, by energy. Never more than three a day. */
export const SMALL_QUESTS = {
  low: ["Drink a glass of water", "Stretch for 2 minutes", "Send a message to a friend", "Sit outside for 5 minutes", "Play one song you love"],
  mid: ["Walk for 10 minutes", "Clean one small corner", "Read 5 pages", "Write down one idea"],
  high: ["Walk 2 km", "Study for 20 minutes", "Finish one thing you have been avoiding", "Cook something new"],
} as const;
export const EVERY_QUEST: readonly string[] = Object.values(SMALL_QUESTS).flat();
export const MAX_SMALL_QUESTS = 3;
export function smallQuest(recent: readonly number[], taken: readonly string[], turn: number): string | null {
  const mean = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : 0;
  const left = SMALL_QUESTS[mean < 0 ? "low" : mean < 1.5 ? "mid" : "high"].filter((q) => !taken.includes(q));
  return left.length ? left[turn % left.length] : null;
}

const FEEL = ["Very bad", "Bad", "A bit low", "Okay", "Quite good", "Good", "Very good"];
export const feelWord = (score: number) => FEEL[Math.max(0, Math.min(6, Math.round(score) + 3))];
export const WHYS = ["sleep", "work", "study", "family", "friends", "money", "health", "food", "weather", "something else"];
export const MOVE_NAMES: Record<string, string> = { walk: "Walk", jog: "Jog", run: "Run", cycle: "Cycling", swim: "Swimming", gym: "Gym", yoga: "Yoga", sport: "Sport", dance: "Dancing" };

export function clockWord(minute: number): string {
  const m = ((minute % 1440) + 1440) % 1440;
  return `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")} ${m < 720 ? "am" : "pm"}`;
}
export function longTime(minutes: number): string {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return [h ? `${h} hour${h === 1 ? "" : "s"}` : "", m || !h ? `${m} minute${m === 1 ? "" : "s"}` : ""].filter(Boolean).join(" ");
}
/** Bed to wake across midnight, in minutes; null when either is missing or they are the same. */
export const sleptMinutes = (bed: number | null, wake: number | null): number | null => (bed === null || wake === null ? null : (wake - bed + 1440) % 1440 || null);
export const toMinute = (time: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time);
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null;
};
export const toTime = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** The settings columns in what the browser sent, each checked; anything else is left out. */
export function cleanTalk(raw: unknown): { style?: Style; tease?: number; simple_words?: boolean; bed_minute?: number; wake_minute?: number; ai_help?: boolean } {
  const t = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const minute = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 1440;
  return {
    ...(isStyle(t.style) ? { style: t.style } : {}),
    ...(t.tease === 0 || t.tease === 1 || t.tease === 2 ? { tease: t.tease } : {}),
    ...(typeof t.simple === "boolean" ? { simple_words: t.simple } : {}),
    ...(minute(t.bed) ? { bed_minute: t.bed as number } : {}),
    ...(minute(t.wake) ? { wake_minute: t.wake as number } : {}),
    ...(typeof t.ai === "boolean" ? { ai_help: t.ai } : {}),
  };
}

export function speakerOf(settings: TalkSettings, name: string | null, recent: readonly number[], care: boolean, part = "day"): Speaker {
  return { style: settings.style, tease: settings.tease, simple: settings.simple, gentle: care || isGentle(recent), name, part };
}
