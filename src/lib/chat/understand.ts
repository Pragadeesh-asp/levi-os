import { matchByName } from "../growth";
import { MAX_AMOUNT_MINOR } from "../money";
import { matchCategory, type SpendCategory } from "../categories";
import { parseQuickAdd } from "../quick-add";

/**
 * What Levi understood from one chat message. Pure: the same words always mean the same thing,
 * and everything an AI suggests is passed through `cleanIntent` before anything is saved.
 */
export type QuestionTopic = "today" | "week" | "streaks" | "money" | "owed" | "help";
export type ListKind = "buy" | "watch" | "read";
export type JournalField = "grateful" | "learned" | "body";

export type ChatIntent =
  | { type: "expense" | "income"; amountMinor: number; category: string; note: string | null; date: string }
  | { type: "split"; totalMinor: number; people: string[]; category: string; note: string | null; date: string }
  | { type: "study"; subject: string; minutes: number; date: string }
  | { type: "habit"; name: string }
  | { type: "mission_done"; title: string }
  | { type: "mission_add"; title: string; date: string }
  | { type: "journal"; field: JournalField; text: string }
  | { type: "list"; kind: ListKind; title: string; priceMinor: number | null }
  | { type: "visit"; place: string; date: string }
  | { type: "saving"; goal: string; amountMinor: number }
  | { type: "question"; topic: QuestionTopic };

/** The names Levi can match against, so "did my workout" finds the habit called "Workout". */
export interface Known {
  habits: readonly string[];
  missions: readonly string[];
  /** The player's own spending categories, which win over the general ones. */
  categories?: readonly Cat[];
}

export interface Understood {
  intents: ChatIntent[];
  /** Small talk: nothing to save and nothing to look up. */
  smallTalk: boolean;
}

const DAY_WORD = /\s+(?:on\s+)?(today|tonight|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/i;
const SPLIT_TAIL = /[\s,]*\b(?:split|splitted|shared?|divided|splitting|sharing)\b(?:\s+(?:it|this|that|the bill|the cost|equally|evenly|50-50))*\s+(?:with|between|among|amongst)\s+(.+)$/i;
const SPLIT_HEAD = /^(?:split|share)\s+(.+?)\s+(?:with|between|among|amongst)\s+(.+)$/i;
const NOT_A_PERSON = /^(?:me|myself|i|us|you|them|everyone|all)$/i;

/** "Arun, Priya and me" → ["Arun", "Priya"]. */
export function peopleIn(text: string): string[] {
  const seen = new Set<string>();
  const people: string[] = [];
  for (const raw of text.split(/\s*(?:,|&|\+|\band\b)\s*/i)) {
    const name = raw.replace(/^(?:my\s+)?(?:friends?|bro|brother|sister|sis|roommates?|colleague)\s+/i, "").replace(/[.!]+$/, "").trim().slice(0, 60);
    if (!name || NOT_A_PERSON.test(name) || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    people.push(name.charAt(0).toUpperCase() + name.slice(1));
  }
  return people.slice(0, 20);
}

/** "spent 600 on dinner split with Arun and Priya". */
export function parseSplit(line: string, today: string, categories: readonly Cat[] = []): Extract<ChatIntent, { type: "split" }> | null {
  let rest: string;
  let who: string;
  const tail = SPLIT_TAIL.exec(line);
  const head = tail ? null : SPLIT_HEAD.exec(line);
  if (tail) {
    rest = line.slice(0, tail.index);
    who = tail[1];
  } else if (head) {
    rest = `spent ${head[1]}`;
    who = head[2];
  } else return null;
  // A day said after the names belongs to the bill: "... with Arun yesterday".
  const day = DAY_WORD.exec(who);
  if (day) {
    who = who.slice(0, day.index);
    rest = `${rest} ${day[1]}`;
  }
  const people = peopleIn(who);
  const bill = parseQuickAdd(rest, today, "expense", categories);
  if (!people.length || !bill?.amountMinor) return null;
  return { type: "split", totalMinor: bill.amountMinor, people, category: bill.category, note: bill.text ? bill.text.slice(0, 200) : null, date: bill.date };
}

const QUESTION = /\?\s*$|^(?:how|what|what's|whats|which|who|when|where|why|show|tell|list|did i|have i|am i|do i|can you|could you|give me)\b/i;
const HELLO = /^(?:hi+|hello|hey+|yo|hola|namaste|vanakkam|sup|gm|gn|good (?:morning|afternoon|evening|night)|thanks?|thank you|ty|ok|okay|cool|nice|great|awesome|lol|bye|see you)\b[\s!.,:)]*$/i;

export function questionTopic(line: string): QuestionTopic {
  if (/\b(?:owe|owes|owed|pay me back|paid back|lent)\b/i.test(line)) return "owed";
  if (/\b(?:spen[dt]|spending|money|expenses?|budget|cost|paid)\b/i.test(line)) return "money";
  if (/\bstreaks?\b/i.test(line)) return "streaks";
  if (/\b(?:week|weekly|last 7|seven days)\b/i.test(line)) return "week";
  if (/\b(?:help|what can you|how do i use|how does this work|commands?)\b/i.test(line)) return "help";
  return "today";
}

const DID = /^(?:(?:i\s+)?(?:just\s+)?(?:did|done|finished|completed|complete|logged|log|tick|ticked|checked off|check off))\s+(?:my\s+|the\s+|today'?s\s+)?/i;
const DONE_AT_END = /\s+(?:is\s+|was\s+)?(?:done|finished|completed|complete|✅|✔️?)(?:\s+(?:today|for today|now))?[\s!.]*$/i;
const PLAN = /^(?:add\s+(?:a\s+)?(?:mission|task|todo|to-?do)|(?:new\s+)?(?:mission|task|todo|to-?do)|remind me to|i need to|i have to|i must|i should|plan(?:\s+to)?)\b\s*:?\s*/i;

/** Habit and mission names compared without letter case, "my" or a trailing "done". */
function named(what: string, names: readonly string[]): string | null {
  const { match } = matchByName(names.map((name) => ({ name })), what);
  return match?.name ?? null;
}

/** Reads one message without AI. */
export function understand(input: string, today: string, known: Known): Understood {
  const line = input.replace(/\s+/g, " ").trim().slice(0, 300);
  if (!line) return { intents: [], smallTalk: true };
  if (HELLO.test(line)) return { intents: [], smallTalk: true };

  const split = parseSplit(line, today, known.categories);
  if (split) return { intents: [split], smallTalk: false };

  if (QUESTION.test(line) && !/^(?:did|done)\s+(?!i\b)/i.test(line)) return { intents: [{ type: "question", topic: questionTopic(line) }], smallTalk: false };

  // "did my workout", "workout done", "finished the report".
  const didIt = DID.test(line) || DONE_AT_END.test(line);
  if (didIt) {
    const what = line.replace(DID, "").replace(DONE_AT_END, "").replace(/[!.]+$/, "").trim();
    const habit = named(what, known.habits);
    if (habit) return { intents: [{ type: "habit", name: habit }], smallTalk: false };
    const mission = named(what, known.missions);
    if (mission) return { intents: [{ type: "mission_done", title: mission }], smallTalk: false };
  }
  // A habit named on its own: "meditation".
  const exactHabit = known.habits.find((name) => name.toLowerCase() === line.toLowerCase().replace(/[!.]+$/, ""));
  if (exactHabit) return { intents: [{ type: "habit", name: exactHabit }], smallTalk: false };

  const plan = PLAN.exec(line);
  if (plan) {
    const item = parseQuickAdd(`mission ${line.slice(plan[0].length)}`, today, "mission");
    if (item?.text) return { intents: [{ type: "mission_add", title: item.text.slice(0, 200), date: item.date }], smallTalk: false };
  }

  const item = parseQuickAdd(line, today, null, known.categories);
  if (!item) return { intents: [], smallTalk: true };
  switch (item.kind) {
    case "expense":
    case "income":
      return item.amountMinor
        ? { intents: [{ type: item.kind, amountMinor: item.amountMinor, category: item.category, note: item.text.slice(0, 200) || null, date: item.date }], smallTalk: false }
        : { intents: [], smallTalk: true };
    case "saving":
      return item.amountMinor ? { intents: [{ type: "saving", goal: item.text, amountMinor: item.amountMinor }], smallTalk: false } : { intents: [], smallTalk: true };
    case "study":
      return item.minutes ? { intents: [{ type: "study", subject: item.text, minutes: item.minutes, date: item.date }], smallTalk: false } : { intents: [], smallTalk: true };
    case "visit":
      return { intents: [{ type: "visit", place: item.text, date: item.date }], smallTalk: false };
    case "journal":
      return { intents: [{ type: "journal", field: item.field, text: item.text }], smallTalk: false };
    case "buy":
    case "watch":
    case "read":
      return { intents: [{ type: "list", kind: item.kind, title: item.text.slice(0, 200), priceMinor: item.amountMinor }], smallTalk: false };
    default:
      // Anything else is conversation: a mission is only made when asked for.
      return { intents: [], smallTalk: true };
  }
}

const text = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, max) : null;
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** A past or present date; anything else becomes today. */
const pastDate = (value: unknown, today: string): string => (typeof value === "string" && DATE.test(value) && value <= today && value >= "2000-01-01" ? value : today);
const futureOk = (value: unknown, today: string): string => (typeof value === "string" && DATE.test(value) && value >= today && value <= "2100-12-31" ? value : today);
/** Rupees from an AI (a number like 249.5) to paise. */
export function rupeesToMinor(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value.replace(/[₹,\s]|rs\.?/gi, "")) : NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  const minor = Math.round(n * 100);
  return minor >= 1 && minor <= MAX_AMOUNT_MINOR ? minor : null;
}
type Cat = Pick<SpendCategory, "name" | "words">;
/** The AI's category, matched to one of the player's own when it means the same thing. */
const category = (value: unknown, categories: readonly Cat[]): string => {
  const said = text(value, 40)?.toLowerCase() ?? "other";
  return matchCategory(said, categories) ?? said;
};

/**
 * Checks one action suggested by the AI (or sent back by the browser) and turns it into an
 * intent, or null when it is not something Levi can do. Amounts arrive in rupees.
 */
export function cleanIntent(raw: unknown, today: string, categories: readonly Cat[] = []): ChatIntent | null {
  if (!raw || typeof raw !== "object") return null;
  const a = raw as Record<string, unknown>;
  switch (a.type) {
    case "expense":
    case "income": {
      const amountMinor = rupeesToMinor(a.amount);
      return amountMinor ? { type: a.type, amountMinor, category: category(a.category, categories), note: text(a.note ?? a.what, 200), date: pastDate(a.date, today) } : null;
    }
    case "split": {
      const totalMinor = rupeesToMinor(a.total ?? a.amount);
      const people = Array.isArray(a.people) ? peopleIn(a.people.filter((p): p is string => typeof p === "string").join(", ")) : [];
      return totalMinor && people.length ? { type: "split", totalMinor, people, category: category(a.category, categories), note: text(a.note ?? a.what, 200), date: pastDate(a.date, today) } : null;
    }
    case "study": {
      const subject = text(a.subject, 80);
      const minutes = typeof a.minutes === "number" ? Math.round(a.minutes) : Number(a.minutes);
      return subject && Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440 ? { type: "study", subject, minutes, date: pastDate(a.date, today) } : null;
    }
    case "habit": {
      const name = text(a.name, 80);
      return name ? { type: "habit", name } : null;
    }
    case "mission_done": {
      const title = text(a.title, 200);
      return title ? { type: "mission_done", title } : null;
    }
    case "mission_add": {
      const title = text(a.title, 200);
      return title ? { type: "mission_add", title, date: futureOk(a.date, today) } : null;
    }
    case "journal": {
      const body = text(a.text, 2000);
      const field = a.field === "grateful" || a.field === "learned" ? a.field : "body";
      return body ? { type: "journal", field, text: body } : null;
    }
    case "list": {
      const title = text(a.title, 200);
      const kind = a.kind === "buy" || a.kind === "watch" || a.kind === "read" ? a.kind : null;
      return title && kind ? { type: "list", kind, title, priceMinor: kind === "buy" ? rupeesToMinor(a.price) : null } : null;
    }
    case "visit": {
      const place = text(a.place, 80);
      return place ? { type: "visit", place, date: pastDate(a.date, today) } : null;
    }
    case "saving": {
      const amountMinor = rupeesToMinor(a.amount);
      return amountMinor ? { type: "saving", goal: text(a.goal, 80) ?? "", amountMinor } : null;
    }
    case "question": {
      const topics: QuestionTopic[] = ["today", "week", "streaks", "money", "owed", "help"];
      return { type: "question", topic: topics.find((t) => t === a.topic) ?? "today" };
    }
    default:
      return null;
  }
}

/** The time of day for a greeting, from the local hour. */
export function partOfDay(hour: number): "morning" | "afternoon" | "evening" | "night" {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 22) return "evening";
  return "night";
}
