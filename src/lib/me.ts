import { eachDate } from "./dates";

/** One check-in, as much of it as "My day" and "Me" read. */
export interface MeRow {
  kind: string;
  entry_date: string;
  part: string | null;
  score: number | null;
  minutes: number | null;
  quality: number | null;
  activity: string | null;
  meters: number | null;
  steps: number | null;
  reasons: string[];
  note: string | null;
  mission_id: string | null;
}

export interface MeDay {
  day: string;
  /** -3 to 3, or null when no feeling was told. */
  mood: number | null;
  slept: number | null;
  restful: number | null;
  meters: number;
  steps: number;
  moved: number;
  didMove: boolean;
  reasons: string[];
  things: string[];
}

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** One day's check-ins in short. How the whole day was, told at night, counts before single moments. */
export function sumDay(day: string, rows: readonly MeRow[]): MeDay {
  const mine = rows.filter((r) => r.entry_date === day);
  const feelings = mine.filter((r) => r.kind === "feel" && r.score !== null && r.part !== "spend");
  const whole = feelings.filter((r) => r.part === "day");
  const told = (whole.length ? whole : feelings).map((r) => r.score ?? 0);
  const moves = mine.filter((r) => r.kind === "move");
  const sleep = mine.find((r) => r.kind === "sleep");
  const total = (key: "meters" | "steps" | "minutes") => moves.reduce((sum, r) => sum + (r[key] ?? 0), 0);
  return {
    day,
    mood: told.length ? mean(told) : null,
    slept: sleep?.minutes ?? null,
    restful: sleep?.quality ?? null,
    meters: total("meters"),
    steps: total("steps"),
    moved: total("minutes"),
    didMove: moves.length > 0,
    reasons: [...new Set(feelings.flatMap((r) => r.reasons))],
    things: mine.filter((r) => r.kind === "did" && r.note).map((r) => r.note ?? ""),
  };
}

export const sumDays = (from: string, to: string, rows: readonly MeRow[]): MeDay[] => eachDate(from, to).map((day) => sumDay(day, rows));

/** "45 min", "7 h" or "5 h 30 min". */
export function shortTime(minutes: number): string {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return [h ? `${h} h` : "", m || !h ? `${m} min` : ""].filter(Boolean).join(" ");
}

/** "3 km · 20 min", or "Yes" when only the kind of movement was told. */
export function movedWords(day: Pick<MeDay, "meters" | "steps" | "moved">): string {
  const parts = [
    day.meters ? `${Number((day.meters / 1000).toFixed(1))} km` : "",
    day.steps ? `${day.steps.toLocaleString("en-IN")} steps` : "",
    day.moved ? shortTime(day.moved) : "",
  ].filter(Boolean);
  return parts.join(" · ") || "Yes";
}

/** Fewer days than this on either side says nothing yet. */
const ENOUGH = 3;
/** A smaller difference than this on the seven-step scale is noise. */
const CLEAR = 0.7;
const SEVEN_HOURS = 420;

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

function compare(told: readonly MeDay[], yes: (day: MeDay) => boolean, no: (day: MeDay) => boolean, on: string): string | null {
  const a = told.filter(yes), b = told.filter(no);
  if (a.length < ENOUGH || b.length < ENOUGH) return null;
  const gap = mean(a.map((d) => d.mood ?? 0)) - mean(b.map((d) => d.mood ?? 0));
  if (Math.abs(gap) < CLEAR) return null;
  return `You felt ${gap > 0 ? "better" : "less good"} on days ${on} (${days(a.length)}, against ${b.length} without).`;
}

function topReason(told: readonly MeDay[], words: (reason: string, count: number) => string): string | null {
  const counts = new Map<string, number>();
  for (const day of told) for (const reason of day.reasons) if (reason !== "something else") counts.set(reason, (counts.get(reason) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1])[0];
  return top && top[1] >= ENOUGH ? words(top[0], top[1]) : null;
}

/** What the records show, at most three plain sentences. Nothing is guessed: each needs enough days. */
export function notice(list: readonly MeDay[]): string[] {
  const told = list.filter((d) => d.mood !== null);
  return [
    compare(told, (d) => (d.slept ?? 0) >= SEVEN_HOURS, (d) => d.slept !== null && d.slept < SEVEN_HOURS, "after 7 hours of sleep or more"),
    compare(told, (d) => d.didMove, (d) => !d.didMove, "you moved"),
    topReason(told.filter((d) => (d.mood ?? 0) >= 1), (reason, n) => `On good days you often named ${reason} (${days(n)}).`),
    topReason(told.filter((d) => (d.mood ?? 0) <= -1), (reason, n) => `On harder days you often named ${reason} (${days(n)}).`),
  ].filter((line): line is string => line !== null).slice(0, 3);
}

export function averageSleep(list: readonly MeDay[]): number | null {
  const slept = list.flatMap((d) => (d.slept === null ? [] : [d.slept]));
  return slept.length ? Math.round(mean(slept)) : null;
}
