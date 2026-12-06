/** What a chat turn sends back to the screen. Shared by the server actions and the chat page. */

export type Mood = "hi" | "happy" | "think" | "shy" | "cheer";

export type CardIcon = "money" | "split" | "study" | "habit" | "mission" | "journal" | "list" | "visit" | "saving" | "info" | "receipt";

/** Enough to take one saved thing back. Every undo is checked again by the database (RLS). */
export type UndoToken =
  | { kind: "money" | "study" | "list" | "mission_delete" | "mission_reopen" | "visit"; id: string }
  | { kind: "habit"; id: string; date: string };

export interface ChatCard {
  tone: "saved" | "info" | "warn";
  icon: CardIcon;
  title: string;
  rows: string[];
  xp?: number;
  undo?: UndoToken;
  link?: { href: string; label: string };
}

export interface ChatReply {
  text: string;
  mood: Mood;
  cards: ChatCard[];
  unlocked?: string[];
}

export interface ReceiptReply {
  ok: boolean;
  error?: string;
  merchant?: string | null;
  totalMinor?: number;
  category?: string;
  date?: string | null;
  items?: { name: string; amountMinor: number | null }[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Checks a token that came back from the browser. */
export function cleanUndo(raw: unknown): UndoToken | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Record<string, unknown>;
  if (typeof t.id !== "string" || !UUID.test(t.id)) return null;
  if (t.kind === "habit") return typeof t.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t.date) ? { kind: "habit", id: t.id, date: t.date } : null;
  const kinds = ["money", "study", "list", "mission_delete", "mission_reopen", "visit"] as const;
  const kind = kinds.find((k) => k === t.kind);
  return kind ? { kind, id: t.id } : null;
}
