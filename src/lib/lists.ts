import type { ListFormat, ListKind, ListPriority, Tables } from "@/types/database";
import { cleanOptionalText, cleanRequiredText } from "./input-validation";
import { isHttpUrl } from "./utils";

export type ListItem = Tables<"list_items">;

export const LIST_KINDS: Record<ListKind, { label: string; noun: string; finish: string; start: string | null; formats: readonly ListFormat[]; unit: string | null }> = {
  buy: { label: "To buy", noun: "something to buy", finish: "Bought it", start: null, formats: [], unit: null },
  watch: { label: "To watch", noun: "something to watch", finish: "Watched it", start: "Start watching", formats: ["film", "series", "video"], unit: "episodes" },
  read: { label: "To read", noun: "something to read", finish: "Finished it", start: "Start reading", formats: ["book", "article"], unit: "pages" },
};

export function isListKind(value: unknown): value is ListKind {
  return value === "buy" || value === "watch" || value === "read";
}

const PRIORITY_ORDER: Record<ListPriority, number> = { high: 0, normal: 1, low: 2 };

/** What is under way first, then by priority, then the one waiting longest. */
export function sortOpenItems(items: readonly ListItem[]): ListItem[] {
  return [...items].sort(
    (a, b) =>
      Number(b.status === "active") - Number(a.status === "active") ||
      PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] ||
      a.created_at.localeCompare(b.created_at),
  );
}

export function cleanListTitle(value: FormDataEntryValue | null): string {
  return cleanRequiredText(value, "A title", 200);
}

export function cleanLink(value: FormDataEntryValue | null): string | null {
  const text = cleanOptionalText(value, "A link", 1000);
  if (text === null) return null;
  const url = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`;
  if (!isHttpUrl(url)) throw new Error("A link must be a web address, like https://example.com.");
  return url;
}

export function cleanFormat(value: FormDataEntryValue | null, kind: ListKind): ListFormat | null {
  if (!value) return null;
  const format = LIST_KINDS[kind].formats.find((entry) => entry === value);
  if (!format) throw new Error("Choose a valid type.");
  return format;
}

export function cleanPriority(value: FormDataEntryValue | null): ListPriority {
  return value === "high" || value === "low" ? value : "normal";
}

export function cleanCount(value: FormDataEntryValue | null, label: string): number | null {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return null;
  if (!/^\d{1,6}$/.test(text) || Number(text) > 100_000) throw new Error(`${label} must be a whole number up to 100,000.`);
  return Number(text);
}
