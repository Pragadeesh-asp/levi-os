import { revalidatePath } from "next/cache";
import { addDays } from "../dates";
import type { SessionContext } from "@/lib/queries";
import { MAX_AMOUNT_MINOR, rupees } from "../money";
import type { FollowUp } from "./cards";
import type { Found } from "./everyday";
import type { ChatState, Done } from "./levi";
import { clockWord, feelWord, longTime, MOVE_NAMES, sleptMinutes } from "./talk-words";
import { understand, type ChatIntent } from "./understand";

/** One check-in, checked and ready to save. */
export type Entry =
  | { kind: "sleep"; bed: number | null; wake: number | null; minutes: number | null; quality: number | null }
  | { kind: "move"; activity: string; meters: number | null; steps: number | null; minutes: number | null }
  | { kind: "feel"; part: "body" | "mind" | "day" | "spend"; score: number; reasons: string[]; note: string | null }
  | { kind: "did"; note: string }
  | { kind: "goal"; title: string };

const whole = (value: unknown, min: number, max: number): number | null => {
  const n = typeof value === "number" ? Math.round(value) : NaN;
  return n >= min && n <= max ? n : null;
};
const words = (value: unknown, max: number): string | null => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max).trim() || null : null);
export const cleanReasons = (raw: unknown): string[] =>
  Array.isArray(raw) ? [...new Set(raw.flatMap((r) => words(r, 60) ?? []))].slice(0, 12) : [];

/** Checks an entry that came from the browser. */
export function cleanEntry(raw: unknown): Entry | null {
  if (!raw || typeof raw !== "object") return null;
  const e = raw as Record<string, unknown>;
  if (e.kind === "sleep") {
    const bed = whole(e.bed, 0, 1439), wake = whole(e.wake, 0, 1439);
    const minutes = whole(e.minutes, 1, 1440) ?? sleptMinutes(bed, wake);
    return bed === null && wake === null && minutes === null ? null : { kind: "sleep", bed, wake, minutes, quality: whole(e.quality, 1, 3) };
  }
  if (e.kind === "move") {
    if (typeof e.activity !== "string" || !Object.hasOwn(MOVE_NAMES, e.activity)) return null;
    return { kind: "move", activity: e.activity, meters: whole(e.meters, 1, 1_000_000), steps: whole(e.steps, 1, 200_000), minutes: whole(e.minutes, 1, 1440) };
  }
  if (e.kind === "feel") {
    const part = (["body", "mind", "day", "spend"] as const).find((p) => p === e.part), score = whole(e.score, -3, 3);
    return part && score !== null ? { kind: "feel", part, score, reasons: cleanReasons(e.reasons), note: words(e.note, 300) } : null;
  }
  if (e.kind === "did") {
    const note = words(e.note, 300);
    return note ? { kind: "did", note } : null;
  }
  const title = e.kind === "goal" ? words(e.title, 200) : null;
  return title ? { kind: "goal", title } : null;
}

export const moveText = (e: { activity: string; meters: number | null; steps: number | null; minutes: number | null }) =>
  [MOVE_NAMES[e.activity], e.meters && `${e.meters / 1000} km`, e.steps && `${e.steps.toLocaleString("en-IN")} steps`, e.minutes && `${e.minutes} min`].filter(Boolean).join(", ");

/** Saves one check-in. A day keeps one sleep and one main goal: the newest replaces the one before. */
export async function saveEntry(session: SessionContext, state: ChatState, entry: Entry, date = session.today): Promise<Done & { id?: string }> {
  const { supabase } = session;
  const fail = (message: string): Done => ({ card: { tone: "warn", icon: "info", title: "That didn't save.", rows: [message] }, say: "That didn't save.", mood: "think" });
  const day = date === session.today ? [] : ["Day: yesterday"];
  let row: { title: string; rows: string[]; icon: Done["card"]["icon"] };
  let insert: Record<string, unknown>;
  if (entry.kind === "sleep") {
    const minutes = entry.minutes;
    insert = { bed_minute: entry.bed, wake_minute: entry.wake, minutes, quality: entry.quality };
    row = { icon: "sleep", title: minutes ? `Slept ${longTime(minutes)}` : "Sleep", rows: [[entry.bed !== null && `Slept ${clockWord(entry.bed)}`, entry.wake !== null && `Woke ${clockWord(entry.wake)}`].filter(Boolean).join(", "), entry.quality ? `It was ${["bad", "okay", "good"][entry.quality - 1]}` : ""] };
  } else if (entry.kind === "move") {
    insert = { activity: entry.activity, meters: entry.meters, steps: entry.steps, minutes: entry.minutes };
    row = { icon: "move", title: moveText(entry), rows: [] };
  } else if (entry.kind === "feel") {
    insert = { part: entry.part, score: entry.score, reasons: entry.reasons, note: entry.note };
    const name = { body: "Body", mind: "Mind", day: "The day", spend: "Happy with it" }[entry.part];
    row = { icon: "feel", title: entry.part === "spend" ? `${name}: ${entry.score > 0 ? "yes" : entry.score < 0 ? "not really" : "it's okay"}` : `${name}: ${feelWord(entry.score).toLowerCase()}`, rows: [entry.reasons.join(", "), entry.note ?? ""] };
  } else if (entry.kind === "did") {
    insert = { note: entry.note };
    row = { icon: "done", title: entry.note, rows: [] };
  } else {
    let missionId = state.missions.find((m) => m.title.toLowerCase() === entry.title.toLowerCase() && (m.status === "planned" || m.status === "active"))?.id;
    const made = !missionId;
    if (!missionId) {
      const { data, error } = await supabase.rpc("create_mission", { p_mission_date: session.today, p_title: entry.title });
      if (error) return fail(error.message);
      missionId = data;
    }
    const removed = await supabase.from("check_ins").delete().eq("kind", "goal").eq("entry_date", session.today);
    if (removed.error) return fail(removed.error.message);
    const { data, error } = await supabase.from("check_ins").insert({ kind: "goal", entry_date: session.today, mission_id: missionId }).select("id").single();
    if (error) return fail(error.message);
    revalidatePath("/missions");
    revalidatePath("/dashboard");
    return { card: { tone: "saved", icon: "mission", title: entry.title, rows: ["Today's main goal"], undo: made ? { kind: "mission_delete", id: missionId } : { kind: "check_in", id: data.id }, link: { href: "/missions", label: "Open Missions" } }, say: "Saved.", mood: "happy", id: data.id };
  }
  if (entry.kind === "sleep") {
    const { error } = await supabase.from("check_ins").delete().eq("kind", "sleep").eq("entry_date", date);
    if (error) return fail(error.message);
  }
  const { data, error } = await supabase.from("check_ins").insert({ ...insert, kind: entry.kind, entry_date: date }).select("id").single();
  if (error) return fail(error.message);
  return { card: { tone: "saved", icon: row.icon, title: row.title, rows: [...row.rows.filter(Boolean), ...day], undo: { kind: "check_in", id: data.id } }, say: "Saved.", mood: "happy", id: data.id };
}

/** Where one thing the everyday reader found belongs: a check-in, or one of the app's own records. */
export function placeFound(found: Found, today: string, known: Parameters<typeof understand>[2]): { entry: Entry } | { intent: ChatIntent } | null {
  const date = found.day === -1 ? addDays(today, -1) : today;
  switch (found.type) {
    case "spend":
    case "income": {
      const amountMinor = Math.round((found.amount ?? 0) * 100);
      if (amountMinor < 1 || amountMinor > MAX_AMOUNT_MINOR) return null;
      const note = found.note && found.note !== "something" ? found.note.slice(0, 200) : null;
      // The app's own reader names the category, from the player's categories first.
      const type = found.type === "spend" ? "expense" : "income";
      const own = understand(`${type === "expense" ? "spent" : "got"} ${found.amount} on ${note ?? "something"}`, today, known).intents[0];
      return { intent: { type, amountMinor, category: own?.type === type ? own.category : "other", note, date } };
    }
    case "sleep": {
      const entry = cleanEntry({ kind: "sleep", bed: found.bed, wake: found.wake, minutes: found.hours ? found.hours * 60 : null });
      return entry && { entry };
    }
    case "move": {
      const entry = cleanEntry({ kind: "move", activity: found.how, meters: found.km ? found.km * 1000 : null, steps: found.steps, minutes: found.minutes });
      return entry && { entry };
    }
    case "feel": {
      const entry = cleanEntry({ kind: "feel", part: found.part, score: found.score, reasons: found.why, note: found.note });
      return entry && { entry };
    }
    case "plan":
      return found.text ? { intent: { type: "mission_add", title: found.text.slice(0, 200), date: found.tomorrow ? addDays(today, 1) : today } } : null;
    case "done": {
      // "studied rust 45 min", or something on today's list, goes where the app already keeps it.
      const own = understand(found.raw, today, known).intents[0];
      if (own && (own.type === "study" || own.type === "habit" || own.type === "mission_done")) return { intent: own };
      const entry = cleanEntry({ kind: "did", note: found.text });
      return entry && { entry };
    }
    default:
      return null;
  }
}

/** Reads a whole message as one of the app's own records, when the built-in reader is sure of it. */
export function wholeLine(line: string, today: string, known: Parameters<typeof understand>[2], found: readonly Found[]): ChatIntent | null {
  const intent = understand(line, today, known).intents[0];
  if (!intent) return null;
  const moved = found.some((f) => f.type === "move" || f.type === "sleep" || f.type === "feel" || f.kind === "unit" || f.kind === "how");
  if (intent.type === "split" || intent.type === "habit" || intent.type === "mission_done" || intent.type === "saving") return intent;
  if (intent.type === "question") return intent.topic === "today" && !/\b(?:today|left|due|missions?|habits?|tasks?|to-?do|plan(?:ned)?|schedule)\b/i.test(line) ? null : intent;
  if (intent.type === "journal" || intent.type === "list") {
    // "read 20 pages" is something done, not a book for the list.
    const other = found.some((f) => f.type === "move" || f.type === "sleep" || f.type === "spend");
    return other || (intent.type === "list" && /^(?:read|watch)\s+\d/i.test(line)) ? null : intent;
  }
  if (intent.type === "visit") return moved && !/^(?:visited|visit|checked? ?in)\b/i.test(line) ? null : intent;
  // Money, study and plans: only when the message holds one thing.
  if (found.length > 1 || moved) return null;
  // "rahul 500" could be anything: Levi asks instead of guessing.
  return intent.type === "expense" && intent.category === "other" && found[0] ? null : intent;
}

/** What to ask about the thing just saved, or nothing when a feeling was told along. */
export function followUp(placed: readonly ({ entry: Entry } | { intent: ChatIntent })[]): FollowUp | undefined {
  if (placed.some((p) => "entry" in p && p.entry.kind === "feel")) return undefined;
  const entries = placed.flatMap((p) => ("entry" in p ? [p.entry] : []));
  const move = entries.find((e) => e.kind === "move");
  if (move) return { kind: "after", part: "body", what: MOVE_NAMES[move.activity].toLowerCase() };
  const did = entries.find((e) => e.kind === "did");
  if (did) return { kind: "after", part: "mind", what: did.note.slice(0, 60) };
  const spent = placed.flatMap((p) => ("intent" in p && p.intent.type === "expense" ? [p.intent] : []))[0];
  return spent ? { kind: "worth", part: "mind", what: `${rupees(spent.amountMinor)} on ${spent.note ?? spent.category}`.slice(0, 60) } : undefined;
}
