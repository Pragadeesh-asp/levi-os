import type { SpendCategory } from "../categories";
import type { ChatMessage } from "../ai/client";
import { extractJson } from "../ai/prompts";
import { cleanIntent, rupeesToMinor, type ChatIntent } from "./understand";

/** What Levi may know when it talks to an AI. Never money, journal text or places. */
export interface ChatContext {
  name: string | null;
  today: string;
  weekday: string;
  level: number | null;
  missionsOpen: string[];
  missionsDone: string[];
  habits: { name: string; streak: number; dueToday: boolean; doneToday: boolean }[];
  subjects: string[];
  /** The player's own spending category names. */
  categories: string[];
}

export interface Turn {
  from: "me" | "levi";
  text: string;
}

const RULES = `You are Levi, a cheerful star-shaped anime mascot inside LEVI Leveling, an app that turns real life into a game.
You talk to one player. Keep replies short (1-3 sentences), warm and a little playful, in plain English. No markdown.
Amounts are Indian rupees.

When the player tells you something they did, spent, earned, shared or plan, record it with actions.
Answer ONLY with JSON: {"reply": "...", "actions": [ ... ]}. Use an empty list when nothing should be saved.
Never invent things the player did not say. Never save chit-chat. Ask a short question instead when an amount or time is missing.

Action shapes (amounts in rupees as numbers, dates as YYYY-MM-DD, leave date out for today):
{"type":"expense","amount":250,"category":"food","what":"lunch","date":"..."}
{"type":"income","amount":5000,"category":"salary","what":"..."}
{"type":"split","total":600,"people":["Arun","Priya"],"category":"food","what":"dinner"}   (the player paid and shares the bill equally with these people; do not include the player)
{"type":"study","subject":"Rust","minutes":45}
{"type":"habit","name":"<one of their habit names>"}
{"type":"mission_done","title":"<one of their open missions>"}
{"type":"mission_add","title":"Call the bank","date":"..."}   (only when they ask to plan or be reminded of something)
{"type":"journal","field":"grateful|learned|body","text":"..."}
{"type":"list","kind":"buy|watch|read","title":"...","price":0}
{"type":"visit","place":"gym"}
{"type":"saving","goal":"laptop","amount":500}
{"type":"question","topic":"today|week|streaks|money|owed|help"}   (when they ask about their day, week, streaks, spending or who owes them; the app adds the numbers, so do not make any up)

For spending, use one of the player's own categories (listed below) whenever it fits. Otherwise use a general one: food, groceries, transport, shopping, bills, rent, health, learning, fun, gifts, travel, other.`;

export function describeChatContext(c: ChatContext): string {
  const habits = c.habits.length
    ? c.habits.map((h) => `${h.name} (streak ${h.streak}${h.dueToday ? (h.doneToday ? ", done today" : ", due today") : ""})`).join("; ")
    : "none yet";
  return [
    `Player: ${c.name ?? "unknown name"}, level ${c.level ?? 1}. Today is ${c.weekday} ${c.today}.`,
    `Open missions today: ${c.missionsOpen.length ? c.missionsOpen.join("; ") : "none"}.`,
    `Done today: ${c.missionsDone.length ? c.missionsDone.join("; ") : "nothing yet"}.`,
    `Habits: ${habits}.`,
    `Subjects they study: ${c.subjects.length ? c.subjects.join(", ") : "none yet"}.`,
    `Their spending categories: ${c.categories.length ? c.categories.join(", ") : "none of their own yet"}.`,
  ].join("\n");
}

/** The conversation for one turn: rules, what Levi knows, the last few messages and the new one. */
export function chatMessages(context: ChatContext, history: readonly Turn[], message: string): ChatMessage[] {
  return [
    { role: "system", content: `${RULES}\n\n${describeChatContext(context)}` },
    ...history.slice(-8).map((turn): ChatMessage => ({ role: turn.from === "me" ? "user" : "assistant", content: turn.text.slice(0, 600) })),
    { role: "user", content: message.slice(0, 600) },
  ];
}

export interface AiTurn {
  reply: string;
  intents: ChatIntent[];
}

export function parseChatReply(text: string, today: string, categories: readonly Pick<SpendCategory, "name" | "words">[] = []): AiTurn {
  const data = extractJson(text, "reply");
  const reply = typeof data.reply === "string" ? data.reply.replace(/\s+/g, " ").trim().slice(0, 600) : "";
  const intents = (Array.isArray(data.actions) ? data.actions : [])
    .slice(0, 6)
    .map((action) => cleanIntent(action, today, categories))
    .filter((intent): intent is ChatIntent => intent !== null);
  if (!reply && !intents.length) throw new Error("The AI gave an empty answer. Try again.");
  return { reply, intents };
}

export interface Receipt {
  merchant: string | null;
  totalMinor: number;
  category: string;
  date: string | null;
  items: { name: string; amountMinor: number | null }[];
}

export function receiptMessages(imageDataUrl: string, today: string, categories: readonly string[] = []): ChatMessage[] {
  const choices = [...new Set([...categories, "food", "groceries", "transport", "shopping", "bills", "rent", "health", "learning", "fun", "gifts", "travel", "other"])].join("|");
  return [
    {
      role: "system",
      content: `You read shop receipts and bills from photos. Today is ${today}. Amounts are Indian rupees unless the receipt says otherwise.
Answer ONLY with JSON: {"merchant": "...", "total": 0, "category": "${choices}", "date": "YYYY-MM-DD or null", "items": [{"name": "...", "amount": 0}]}.
"total" is the final amount paid, after tax and discounts. List at most 12 items. If the photo is not a receipt, answer {"total": 0}.`,
    },
    {
      role: "user",
      content: [
        { type: "text", text: "Read this receipt." },
        { type: "image_url", image_url: { url: imageDataUrl } },
      ],
    },
  ];
}

export function parseReceipt(text: string, today: string): Receipt {
  const data = extractJson(text, "total");
  const totalMinor = rupeesToMinor(data.total);
  if (!totalMinor) throw new Error("That does not look like a receipt. Try a clearer photo, or type it: “spent 250 on lunch”.");
  const words = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.replace(/\s+/g, " ").trim().slice(0, max) : null);
  const date = typeof data.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.date) && data.date <= today && data.date >= "2000-01-01" ? data.date : null;
  const items = (Array.isArray(data.items) ? data.items : []).slice(0, 12).flatMap((item) => {
    const row = item as Record<string, unknown> | null;
    const name = words(row?.name, 80);
    return name ? [{ name, amountMinor: rupeesToMinor(row?.amount) }] : [];
  });
  return { merchant: words(data.merchant, 80), totalMinor, category: words(data.category, 40)?.toLowerCase() ?? "other", date, items };
}
