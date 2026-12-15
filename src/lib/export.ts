import type { SupabaseServerClient } from "@/lib/queries";
import type { Database } from "@/types/database";

type Table = keyof Database["public"]["Tables"];

/** Every table that holds the player's own records, with the columns that order it uniquely. */
export const EXPORT_TABLES = {
  profiles: ["id"],
  quests: ["id"],
  quest_steps: ["id"],
  daily_missions: ["id"],
  habits: ["id"],
  habit_logs: ["id"],
  focus_sessions: ["id"],
  xp_ledger: ["id"],
  player_achievements: ["achievement_id"],
  action_log: ["id"],
  ai_preferences: ["user_id"],
  side_quests: ["id"],
  list_items: ["id"],
  money_entries: ["id"],
  money_budgets: ["category"],
  savings_goals: ["id"],
  savings_deposits: ["id"],
  places: ["id"],
  place_visits: ["id"],
  journal_entries: ["id"],
  learning_subjects: ["id"],
  study_logs: ["id"],
  learning_cards: ["id"],
  check_ins: ["id"],
  levi_settings: ["user_id"],
} as const satisfies Partial<Record<Table, readonly string[]>>;

export const EXPORT_PAGE = 1000;

/** Reads the whole table in pages: Supabase returns at most 1,000 rows per request. */
export async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + EXPORT_PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < EXPORT_PAGE) return rows;
  }
}

/** The signed-in player's records. Row Level Security limits every read to their own rows. */
export async function exportRecords(supabase: SupabaseServerClient): Promise<Record<string, unknown[]>> {
  const entries = await Promise.all(
    Object.entries(EXPORT_TABLES).map(async ([table, order]) => {
      const rows = await readAll<unknown>((from, to) => {
        const query = supabase.from(table as keyof typeof EXPORT_TABLES).select("*");
        return order.reduce((q, column) => q.order(column as never), query).range(from, to);
      });
      return [table, rows] as const;
    }),
  );
  return Object.fromEntries(entries);
}
