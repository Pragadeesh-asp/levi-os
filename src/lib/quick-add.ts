import { addDays, isoWeekday } from "./dates";
import { parseMinutes } from "./growth";
import { MAX_AMOUNT_MINOR } from "./money";

/**
 * Quick add: one line of plain typing becomes the right kind of record.
 *
 * Pure and predictable on purpose (no AI): the box shows what it understood before anything
 * is saved, and the person can change the kind. The server reads the line again with the
 * same function, so what was shown is what is saved.
 */
export const QUICK_KINDS = ["expense", "income", "saving", "buy", "watch", "read", "visit", "journal", "study", "mission"] as const;
export type QuickKind = (typeof QUICK_KINDS)[number];

export const QUICK_LABELS: Record<QuickKind, string> = {
  expense: "Spending",
  income: "Income",
  saving: "Savings",
  buy: "To buy",
  watch: "To watch",
  read: "To read",
  visit: "Visit",
  journal: "Journal",
  study: "Studied",
  mission: "Mission",
};

export interface QuickAdd {
  kind: QuickKind;
  /** The note, title or goal name, with the amount, date and leading verb removed. */
  text: string;
  amountMinor: number | null;
  date: string;
  category: string;
  /** Which part of the day's journal a line belongs to. */
  field: "grateful" | "learned" | "body";
  /** Study time. */
  minutes: number | null;
}

const NUMBER = String.raw`(\d[\d,]*(?:\.\d{1,2})?)\s*(k|lakhs?|lacs?|l)?`;
const SYMBOL_AMOUNT = new RegExp(String.raw`(?:₹|\b(?:rs\.?|inr)(?=[\s\d]))\s*${NUMBER}(?![\w.])`, "i");
const WORD_AMOUNT = new RegExp(String.raw`(?<![\w.])${NUMBER}\s*(?:₹|rupees?\b|rs\b\.?|inr\b|bucks\b)`, "i");
const LAST_NUMBER = new RegExp(String.raw`(?:^|\s)${NUMBER}$`, "i");
/** "spent 200 on lunch": the number right after a money word. */
const NUMBER_AFTER_VERB = new RegExp(String.raw`(?<=^(?:spent|spend|paid|pay|got|earned|received|income|saved?|saving)\s)${NUMBER}(?=\s|$)`, "i");
const FIRST_NUMBER = new RegExp(String.raw`^\+?${NUMBER}(?=\s|$)`, "i");

const DAY_NAMES = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const DAY_AT_END = new RegExp(String.raw`(?:^|\s+)(?:on\s+)?(today|tonight|tomorrow|tmrw|yesterday|${DAY_NAMES.join("|")})$`, "i");

/** Numbers after these words are not money: "call mom at 5", "read chapter 3". */
const NOT_MONEY_BEFORE = /\b(?:at|by|till|until|before|after|chapter|page|pages|part|day|week|level|room|season|episode|unit|no|number|version|grade|class)$/i;
/** A line that starts with one of these is something to do, unless it names rupees. */
const DOING = /^(?:call|email|mail|message|text|meet|finish|write|go|run|walk|study|review|send|fix|clean|visit|practi[cs]e|do|make|plan|submit|learn|workout|exercise|complete|prepare|ask|book|check|start|build|test|apply|register|revise|solve|draw|cook|wash|water|update|create|organi[sz]e|schedule)\b/i;

const CATEGORY_WORDS: [string, RegExp][] = [
  // The player's own categories come first, so "majorette car games" is not "games" and "petrol" is not "transport".
  ["hot wheels", /\b(?:hot ?wheels?)\b/i],
  ["majorette", /\b(?:majorr?ett?e?s?|majorr?ate)\b/i],
  ["games", /\b(?:games?|gaming|steam|playstation|ps[345]|xbox|nintendo|v-?bucks)\b/i],
  ["petrol", /\b(?:petrol|diesel|fuel)\b/i],
  ["snacks", /\b(?:snacks?|chips|biscuits?|chocolates?|candy|sweets|kurkure|samosas?|puffs?|cookies?)\b/i],
  ["groceries", /\b(?:grocer\w*|vegetables?|veggies|fruits?|milk|eggs?|rice|supermarket|bigbasket|blinkit|zepto|dmart)\b/i],
  ["food", /\b(?:coffee|tea|chai|lunch|dinner|breakfast|food|pizza|burger|biryani|dosa|idli|parotta|juice|restaurant|hotel food|cafe|swiggy|zomato|ice ?cream|meals?)\b/i],
  ["transport", /\b(?:bus|auto|taxi|cab|uber|ola|rapido|metro|parking|toll|fastag)\b/i],
  ["travel", /\b(?:flight|train|hotel|trip|irctc|travel|hostel)\b/i],
  ["rent", /\brent\b/i],
  ["bills", /\b(?:recharge|electricity|eb|water bill|gas|wifi|internet|broadband|phone bill|bill|bills|subscription|netflix|spotify|prime|insurance|emi)\b/i],
  ["health", /\b(?:medicines?|doctor|hospital|pharmacy|tablets?|dentist|gym|protein|clinic)\b/i],
  ["learning", /\b(?:books?|course|fees?|tuition|exam|stationery|pens?|notebooks?|udemy|xerox|print(?:out)?s?)\b/i],
  ["fun", /\b(?:movies?|cinema|concert|party|bowling|steam)\b/i],
  ["gifts", /\b(?:gifts?|present|donation|temple)\b/i],
  ["shopping", /\b(?:clothes|shirts?|t-?shirts?|shoes|jeans|dress|amazon|flipkart|myntra|bag|charger|headphones|earphones)\b/i],
];
const INCOME_WORDS: [string, RegExp][] = [
  ["salary", /\b(?:salary|stipend|wages?|paycheck)\b/i],
  ["refund", /\b(?:refund|cashback|returned)\b/i],
  ["freelance", /\b(?:freelance|client|project|gig)\b/i],
  ["interest", /\b(?:interest|dividend)\b/i],
  ["gift", /\b(?:gift|birthday|pocket money)\b/i],
];

const STARTS_INCOME = /^(?:got|earned|received|income|salary|stipend|refund|cashback)\b/i;
const STARTS_EXPENSE = /^(?:spent|spend|paid|pay)\b/i;

function toMinor(digits: string, suffix: string | undefined): number | null {
  const [whole, fraction = ""] = digits.replace(/,/g, "").split(".");
  if (whole.length > 11) return null;
  const scale = !suffix ? 1 : /^k$/i.test(suffix) ? 1_000 : 100_000;
  const minor = (Number(whole) * 100 + Number(fraction.padEnd(2, "0"))) * scale;
  return Number.isSafeInteger(minor) && minor > 0 && minor <= MAX_AMOUNT_MINOR ? minor : null;
}

interface Found {
  amountMinor: number;
  rest: string;
}

function take(text: string, pattern: RegExp): Found | null {
  const match = pattern.exec(text);
  const amountMinor = match ? toMinor(match[1], match[2]) : null;
  if (!match || amountMinor === null) return null;
  return { amountMinor, rest: `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`.replace(/\s+/g, " ").trim() };
}

/** An amount the person clearly marked as rupees. */
const markedAmount = (text: string) => take(text, SYMBOL_AMOUNT) ?? take(text, WORD_AMOUNT);

/** A bare number at either end, unless the words around it say it is something else. */
function bareAmount(text: string): Found | null {
  const afterVerb = take(text, NUMBER_AFTER_VERB);
  if (afterVerb) return afterVerb;
  const last = take(text, LAST_NUMBER);
  if (last && !NOT_MONEY_BEFORE.test(last.rest)) return last;
  return last ? null : take(text, FIRST_NUMBER);
}

const tidy = (text: string) =>
  text
    .replace(/^(?:on|for|from|to|towards|in|of|:|-|\+)\s+/i, "")
    .replace(/\s+(?:on|for|from|to|in|of|-)$/i, "")
    .trim();
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const categoryOf = (text: string, words: [string, RegExp][]) => words.find(([, pattern]) => pattern.test(text))?.[0] ?? "other";

/** The player's own categories have one spelling each, so "Hotwheels" and "majorrate" add up with the rest. */
export function ownCategory(text: string): string | null {
  const found = CATEGORY_WORDS.slice(0, 5).find(([, pattern]) => pattern.test(text));
  return found ? found[0] : null;
}

const VISITING = /^(?:(?:i'?m|i am)\s+)?(?:at|went to|visited|visiting)\s+(?=\D)/i;
const GRATEFUL = /^(?:i'?m\s+|i am\s+|feeling\s+)?(?:grateful|thankful)\s+(?:for|that|to)\s+|^thank god for\s+/i;
const LEARNED = /^(?:today\s+)?(?:i\s+)?(?:learned|learnt|til)\b:?\s+(?:that\s+|about\s+)?/i;
const DIARY = /^(?:journal|diary|dear diary)\b[:,]?\s+/i;
const STUDIED = /^studied\s+/i;
const STUDY_TIME = /(?:^|\s)(?:for\s+)?((?:\d{1,2}\s*(?:h|hrs?|hours?)\s*)?\d{1,3}\s*(?:m|mins?|minutes?)|\d{1,2}(?:\.\d{1,2})?\s*(?:h|hrs?|hours?))(?=\s|$)/i;

function detect(text: string): QuickKind {
  if (VISITING.test(text)) return "visit";
  if (STUDIED.test(text)) return "study";
  if (/^buy\s/i.test(text)) return "buy";
  if (/^watch\s/i.test(text)) return "watch";
  if (/^read\s/i.test(text)) return "read";
  if (/^(?:mission|task|todo|to-?do)\b/i.test(text)) return "mission";
  const marked = markedAmount(text);
  const amount = marked ?? bareAmount(text);
  if (/^sav(?:e|ed|ing)\s/i.test(text) && amount) return "saving";
  if (!amount) return "mission";
  if (text.startsWith("+") || STARTS_INCOME.test(text)) return "income";
  if (marked || STARTS_EXPENSE.test(text)) return "expense";
  return DOING.test(text) ? "mission" : "expense";
}

/** "friday" means the coming one for something to do, and the last one for money. */
function resolveDay(word: string, today: string, past: boolean): string {
  const day = word.toLowerCase();
  if (day === "today" || day === "tonight") return today;
  if (day === "tomorrow" || day === "tmrw") return addDays(today, 1);
  if (day === "yesterday") return addDays(today, -1);
  const distance = (DAY_NAMES.indexOf(day) + 1 - isoWeekday(today) + 7) % 7;
  return past ? addDays(today, distance === 0 ? 0 : distance - 7) : addDays(today, distance || 7);
}

/** Reads a line. `chosen` is the kind the person picked instead of the suggested one. */
export function parseQuickAdd(input: string, today: string, chosen?: QuickKind | null): QuickAdd | null {
  const line = input.replace(/\s+/g, " ").trim().slice(0, 300);
  if (!line) return null;
  const dayMatch = DAY_AT_END.exec(line);
  const undated = dayMatch ? line.slice(0, dayMatch.index).trim() : line;
  const journal = GRATEFUL.test(line) || LEARNED.test(line) || DIARY.test(line);
  const kind = chosen ?? (journal ? "journal" : detect(undated || line));
  const base: QuickAdd = { kind, text: "", amountMinor: null, date: today, category: "other", field: "body", minutes: null };

  if (kind === "buy" || kind === "watch" || kind === "read") {
    // Days stay in the title here: "watch Freaky Friday" is a film, not a plan for Friday.
    let title = line.replace(new RegExp(`^(?:to\\s+)?${kind}\\s+`, "i"), "");
    if (kind === "buy") {
      const marked = markedAmount(title);
      const last = take(title, LAST_NUMBER);
      // Small bare numbers are usually part of the name: "iPhone 17", "Windows 11".
      const price = marked ?? (last && last.amountMinor >= 2_000 ? last : null);
      if (price && tidy(price.rest)) {
        base.amountMinor = price.amountMinor;
        title = tidy(price.rest);
      }
    }
    return { ...base, text: capital(title.trim()) };
  }

  // These have happened, so a day name means the last one.
  const happened = dayMatch && undated ? resolveDay(dayMatch[1], today, true) : today;
  const pastDate = happened > today ? today : happened;
  if (kind === "visit") return { ...base, text: (undated || line).replace(VISITING, "").replace(/^the\s+/i, ""), date: pastDate };
  if (kind === "study") {
    const time = STUDY_TIME.exec(undated);
    const subject = (time ? undated.replace(time[0], " ") : undated).replace(STUDIED, "").replace(/\s+/g, " ").trim();
    return { ...base, text: subject.replace(/\s+for$/i, ""), minutes: time ? parseMinutes(time[1]) : null, date: pastDate };
  }
  if (kind === "journal") {
    const field = GRATEFUL.test(line) ? "grateful" : LEARNED.test(line) ? "learned" : "body";
    // Days stay in the sentence: "grateful for today" means today.
    const text = line.replace(field === "grateful" ? GRATEFUL : field === "learned" ? LEARNED : DIARY, "");
    return { ...base, text: capital(text), field };
  }

  if (kind === "mission") {
    const title = undated.replace(/^(?:mission|task|todo|to-?do)\s*:?\s*/i, "");
    return { ...base, text: capital(title || line), date: dayMatch && undated ? resolveDay(dayMatch[1], today, false) : today };
  }

  const found = markedAmount(undated) ?? bareAmount(undated) ?? take(undated, FIRST_NUMBER) ?? take(undated, LAST_NUMBER);
  const words = (found?.rest ?? undated).replace(/^\+\s*/, "");
  const verb = kind === "saving" ? /^sav(?:e|ed|ing)\b\s*/i : kind === "income" ? /^(?:got|earned|received|income)\b\s*/i : /^(?:spent|spend|paid|pay)\b\s*/i;
  const text = tidy(words.replace(verb, ""));
  // Money in the future has not happened yet, so "tomorrow" is recorded as today.
  const date = dayMatch ? resolveDay(dayMatch[1], today, true) : today;
  return {
    ...base,
    text,
    amountMinor: found?.amountMinor ?? null,
    date: date > today ? today : date,
    category: kind === "saving" ? "other" : categoryOf(words, kind === "income" ? INCOME_WORDS : CATEGORY_WORDS),
  };
}
