import type { PlaceKind } from "@/types/database";
import { addDays, startOfWeek } from "./dates";

/** The rules behind Places, Journal and Learning. Pure functions; the pages only display them. */

export const PLACE_KINDS: Record<PlaceKind, string> = {
  faith: "Faith",
  learning: "Learning",
  fitness: "Fitness",
  nature: "Nature",
  family: "Family and friends",
  service: "Helping others",
  other: "Other",
};

export function isPlaceKind(value: unknown): value is PlaceKind {
  return typeof value === "string" && Object.hasOwn(PLACE_KINDS, value);
}

/**
 * Weeks in a row (Monday to Sunday) that reached the goal, or had a visit when there is no
 * goal. This week counts once it gets there, but an unfinished week never breaks the streak.
 */
export function weekStreak(weeks: Readonly<Record<string, number>>, goal: number | null, today: string): number {
  const needed = goal ?? 1;
  let week = startOfWeek(today);
  let streak = 0;
  if ((weeks[week] ?? 0) >= needed) streak += 1;
  for (week = addDays(week, -7); (weeks[week] ?? 0) >= needed; week = addDays(week, -7)) streak += 1;
  return streak;
}

export interface Spot {
  id: string;
  latitude: number | null;
  longitude: number | null;
}

export const NEAR_METRES = 300;

export function metresBetween(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLon = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The closest saved place within reach, allowing for how unsure the phone is. */
export function nearestPlace<T extends Spot>(places: readonly T[], here: { latitude: number; longitude: number; accuracy?: number }): { place: T; metres: number } | null {
  let best: { place: T; metres: number } | null = null;
  for (const place of places) {
    if (place.latitude === null || place.longitude === null) continue;
    const metres = metresBetween(here, { latitude: place.latitude, longitude: place.longitude });
    if (!best || metres < best.metres) best = { place, metres };
  }
  return best && best.metres <= NEAR_METRES + Math.min(here.accuracy ?? 0, NEAR_METRES) ? best : null;
}

export const MOODS = [
  { value: 1, label: "Awful", face: "😞" },
  { value: 2, label: "Low", face: "🙁" },
  { value: 3, label: "Okay", face: "😐" },
  { value: 4, label: "Good", face: "🙂" },
  { value: 5, label: "Great", face: "😄" },
] as const;

export interface MoodLink {
  name: string;
  withHabit: number;
  without: number;
  difference: number;
}

const average = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * How mood differs between days a habit was logged and days it was not. Needs at least
 * `minimum` days of each, so a couple of good days never look like a pattern.
 */
export function moodByHabit(
  moods: ReadonlyMap<string, number>,
  habits: readonly { id: string; name: string }[],
  logs: readonly { habit_id: string; log_date: string; completed: boolean }[],
  minimum = 5,
): MoodLink[] {
  return habits
    .flatMap((habit) => {
      const done = new Set(logs.filter((log) => log.completed && log.habit_id === habit.id).map((log) => log.log_date));
      const yes: number[] = [];
      const no: number[] = [];
      for (const [day, mood] of moods) (done.has(day) ? yes : no).push(mood);
      if (yes.length < minimum || no.length < minimum) return [];
      const withHabit = average(yes);
      const without = average(no);
      return [{ name: habit.name, withHabit, without, difference: withHabit - without }];
    })
    .filter((link) => Math.abs(link.difference) >= 0.3)
    .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference))
    .slice(0, 3);
}

/** The same day one, three and six months ago, and in each of the last five years. */
export function onThisDay(today: string): string[] {
  const [year, month, day] = today.split("-").map(Number);
  const back = (months: number) => {
    const index = year * 12 + month - 1 - months;
    const date = `${String(Math.floor(index / 12)).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    return Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).getUTCDate() !== day ? null : date;
  };
  return [1, 3, 6, 12, 24, 36, 48, 60].map(back).filter((date): date is string => date !== null);
}

/**
 * Brings one written field up to date when the saved version changed while someone was typing.
 * `start` is what the form began with, `mine` what it holds now, `saved` the new saved version.
 */
export function mergeText(start: string, mine: string, saved: string): string {
  if (mine.trim() === saved || saved === start) return mine;
  if (mine === start) return saved;
  // Usually a line was added elsewhere: add just that line. Otherwise keep both, whole.
  const added = saved.startsWith(start) ? saved.slice(start.length).trim() : saved;
  return !added || mine.includes(added) ? mine : mine.trim() ? `${mine.trimEnd()}\n${added}` : added;
}

/** Reads study time: "45", "45 min", "1h", "1.5 hours", "1h 20m". Returns whole minutes or null. */
export function parseMinutes(input: string): number | null {
  const text = input.trim().toLowerCase();
  const both = /^(\d{1,2})\s*(?:h|hrs?|hours?)\s*(\d{1,2})\s*(?:m|mins?|minutes?)?$/.exec(text);
  const hours = /^(\d{1,2}(?:\.\d{1,2})?)\s*(?:h|hrs?|hours?)$/.exec(text);
  const minutes = /^(\d{1,3})\s*(?:m|mins?|minutes?)?$/.exec(text);
  const total = both ? Number(both[1]) * 60 + Number(both[2]) : hours ? Math.round(Number(hours[1]) * 60) : minutes ? Number(minutes[1]) : 0;
  return total >= 1 && total <= 960 ? total : null;
}

export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours === 0 ? `${rest} min` : rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** Finds the one thing a typed name means: exact first, then a single partial match. */
export function matchByName<T extends { name: string }>(items: readonly T[], typed: string): { match: T | null; several: T[] } {
  const name = typed.trim().toLowerCase().replace(/^the\s+/, "");
  const exact = items.find((item) => item.name.toLowerCase() === name);
  if (exact) return { match: exact, several: [] };
  const near = name ? items.filter((item) => item.name.toLowerCase().includes(name) || name.includes(item.name.toLowerCase())) : [];
  return near.length === 1 ? { match: near[0], several: [] } : { match: null, several: near };
}
