import { monthRange, shiftMonth, type MoneyTotal, type SavingsGoal } from "@/lib/money";
import type { SupabaseServerClient } from "@/lib/queries";
import type { ListItem } from "@/lib/lists";
import type { Tables } from "@/types/database";

export type MoneyEntry = Tables<"money_entries">;
export type MoneyBudget = Tables<"money_budgets">;

/** Totals per category for `months` calendar months ending with `month`. */
export async function getMoneyTotals(supabase: SupabaseServerClient, month: string, months = 1): Promise<MoneyTotal[]> {
  const { data, error } = await supabase.rpc("money_totals", {
    p_from: monthRange(shiftMonth(month, 1 - months)).from,
    p_to: monthRange(month).to,
  });
  if (error) throw new Error(`Could not load your totals: ${error.message}`);
  return data ?? [];
}

export async function getMoneyEntries(supabase: SupabaseServerClient, month: string, limit: number): Promise<MoneyEntry[]> {
  const { from, to } = monthRange(month);
  const { data, error } = await supabase
    .from("money_entries")
    .select("*")
    .gte("entry_date", from)
    .lte("entry_date", to)
    .order("entry_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load your entries: ${error.message}`);
  return data ?? [];
}

export async function getMoneyBudgets(supabase: SupabaseServerClient): Promise<MoneyBudget[]> {
  const { data, error } = await supabase.from("money_budgets").select("*").order("category");
  if (error) throw new Error(`Could not load your limits: ${error.message}`);
  return data ?? [];
}

export async function getSavingsGoals(supabase: SupabaseServerClient): Promise<SavingsGoal[]> {
  const { data, error } = await supabase.from("savings_progress").select("*").order("created_at");
  if (error) throw new Error(`Could not load your savings goals: ${error.message}`);
  return data ?? [];
}

export async function getOpenListItems(supabase: SupabaseServerClient): Promise<ListItem[]> {
  const { data, error } = await supabase.from("list_items").select("*").neq("status", "done").order("created_at").limit(1000);
  if (error) throw new Error(`Could not load your lists: ${error.message}`);
  return data ?? [];
}

export async function getFinishedListItems(supabase: SupabaseServerClient, kind: ListItem["kind"], limit: number): Promise<ListItem[]> {
  const { data, error } = await supabase
    .from("list_items")
    .select("*")
    .eq("kind", kind)
    .eq("status", "done")
    .order("finished_on", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load what you finished: ${error.message}`);
  return data ?? [];
}
