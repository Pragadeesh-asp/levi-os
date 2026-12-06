import { addDays, daysBetween, isValidDateString } from "./dates";
import { formatMoney, money, parseMoney, toDecimalString } from "./finance";

/**
 * Money as LEVI Leveling uses it: one currency, amounts in whole paise. The arithmetic and
 * exact parsing live in finance.ts; this file holds the app's own rules around them.
 */
export const CURRENCY = "INR";
export const CURRENCY_SYMBOL = "₹";
/** The same ceiling as the database: ten billion rupees. */
export const MAX_AMOUNT_MINOR = 1_000_000_000_000;

export const EXPENSE_CATEGORIES = ["food", "snacks", "petrol", "hot wheels", "majorette", "games", "groceries", "transport", "shopping", "bills", "rent", "health", "learning", "fun", "gifts", "travel", "other"] as const;
export const INCOME_CATEGORIES = ["salary", "freelance", "gift", "refund", "interest", "other"] as const;

/** ₹1,23,456 or ₹80.50: paise are shown only when there are some. */
export function rupees(amountMinor: number): string {
  return formatMoney(money(amountMinor, CURRENCY), "en-IN").replace(/\.00$/, "");
}

/** The value for an amount field, e.g. "80.50". */
export function amountInput(amountMinor: number | null): string {
  return amountMinor === null ? "" : toDecimalString(money(amountMinor, CURRENCY)).replace(/\.00$/, "");
}

/** Reads a typed amount. Throws a message that can be shown. */
export function cleanAmount(value: unknown, label = "An amount"): number {
  const text = typeof value === "string" ? value.replace(/^\s*(₹|rs\.?|inr)\s*/i, "").trim() : "";
  if (!text) throw new Error(`${label} is required.`);
  let amountMinor: number;
  try {
    amountMinor = parseMoney(text, CURRENCY).amountMinor;
  } catch {
    throw new Error(`${label} must be a number like 80 or 80.50.`);
  }
  if (amountMinor <= 0) throw new Error(`${label} must be more than zero.`);
  if (amountMinor > MAX_AMOUNT_MINOR) throw new Error(`${label} is too large.`);
  return amountMinor;
}

export function cleanOptionalAmount(value: unknown, label = "An amount"): number | null {
  return typeof value === "string" && value.trim() ? cleanAmount(value, label) : null;
}

/** Categories are stored one way only, so "Food" and "food " are the same category. */
export function cleanCategory(value: unknown): string {
  const category = typeof value === "string" ? value.replace(/\s+/g, " ").trim().toLowerCase() : "";
  if (category.length > 40) throw new Error("A category must be 40 characters or fewer.");
  return category || "other";
}

/** A `YYYY-MM` from the address bar, or the month of `today` when it is missing or wrong. */
export function cleanMonth(value: string | string[] | undefined, today: string): string {
  const month = Array.isArray(value) ? value[0] : value;
  return month && isValidDateString(`${month}-01`) && month >= "2000-01" && month <= "2100-12" ? month : today.slice(0, 7);
}

export function shiftMonth(month: string, by: number): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + by;
  return `${String(Math.floor(index / 12)).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export function monthRange(month: string): { from: string; to: string } {
  return { from: `${month}-01`, to: addDays(`${shiftMonth(month, 1)}-01`, -1) };
}

export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
}

export interface MoneyTotal {
  month: string;
  kind: "expense" | "income";
  category: string;
  total_minor: number;
  entries: number;
}

/** What was spent in each category during `month` (a `YYYY-MM`). */
export function spentBy(totals: MoneyTotal[], month: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of totals) {
    if (row.kind === "expense" && row.month.slice(0, 7) === month) out[row.category] = (out[row.category] ?? 0) + row.total_minor;
  }
  return out;
}

export interface MonthSummary {
  spent: number;
  income: number;
  left: number;
  /** Spending per category, largest first, including limited categories with nothing spent. */
  categories: { category: string; spent: number; limit: number | null; percent: number | null; over: boolean }[];
}

export function summarizeMonth(totals: readonly MoneyTotal[], budgets: readonly { category: string; limit_minor: number }[], month: string): MonthSummary {
  const rows = totals.filter((row) => row.month.slice(0, 7) === month);
  const sum = (kind: MoneyTotal["kind"]) => rows.filter((row) => row.kind === kind).reduce((total, row) => total + row.total_minor, 0);
  const limits = new Map(budgets.map((budget) => [budget.category, budget.limit_minor]));
  const spentBy = new Map<string, number>([...limits.keys()].map((category) => [category, 0]));
  for (const row of rows) if (row.kind === "expense") spentBy.set(row.category, (spentBy.get(row.category) ?? 0) + row.total_minor);
  const spent = sum("expense");
  const income = sum("income");
  return {
    spent,
    income,
    left: income - spent,
    categories: [...spentBy]
      .map(([category, amount]) => {
        const limit = limits.get(category) ?? null;
        return { category, spent: amount, limit, percent: limit ? Math.round((amount / limit) * 100) : null, over: limit !== null && amount > limit };
      })
      .sort((a, b) => b.spent - a.spent || a.category.localeCompare(b.category)),
  };
}

export interface SavingsGoal {
  id: string;
  name: string;
  target_minor: number;
  target_date: string | null;
  reached_on: string | null;
  created_at: string;
  saved_minor: number;
}

export interface GoalPlan {
  remaining: number;
  percent: number;
  status: "reached" | "no-date" | "on-track" | "behind" | "late";
  /** What to put aside each month from now to make the date, in whole rupees. */
  perMonth: number | null;
}

/**
 * On track means at least as much is saved as a steady pace from the goal's first day would
 * have saved by today.
 */
export function goalPlan(goal: SavingsGoal, today: string, startedOn: string): GoalPlan {
  const remaining = Math.max(0, goal.target_minor - goal.saved_minor);
  const percent = Math.min(100, Math.floor((goal.saved_minor / goal.target_minor) * 100));
  if (remaining === 0) return { remaining, percent: 100, status: "reached", perMonth: null };
  if (!goal.target_date) return { remaining, percent, status: "no-date", perMonth: null };
  const daysLeft = daysBetween(today, goal.target_date);
  if (daysLeft <= 0) return { remaining, percent, status: "late", perMonth: null };
  const months = Math.max(1, Math.ceil(daysLeft / 30.44));
  const perMonth = Math.ceil(remaining / months / 100) * 100;
  const total = Math.max(1, daysBetween(startedOn, goal.target_date));
  const elapsed = Math.min(total, Math.max(0, daysBetween(startedOn, today)));
  return { remaining, percent, perMonth, status: goal.saved_minor >= (goal.target_minor * elapsed) / total ? "on-track" : "behind" };
}
