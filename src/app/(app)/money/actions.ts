"use server";

import { revalidatePath } from "next/cache";
import { failure, success, type ActionResult } from "@/lib/action-result";
import { revalidateStats, requireUser, runAchievementSweep } from "@/lib/auth";
import { cleanId, cleanMissionDate, cleanOptionalText, cleanRequiredText } from "@/lib/input-validation";
import { cleanAmount, cleanCategory, rupees } from "@/lib/money";

function refreshMoney() {
  revalidatePath("/money");
  revalidatePath("/dashboard");
  revalidatePath("/hub/money");
}

function readEntry(formData: FormData) {
  return {
    kind: formData.get("kind") === "income" ? ("income" as const) : ("expense" as const),
    amount_minor: cleanAmount(formData.get("amount")),
    category: cleanCategory(formData.get("category")),
    note: cleanOptionalText(formData.get("note"), "A note", 200),
    entry_date: cleanMissionDate(formData.get("entryDate"), "The date"),
  };
}

export async function addEntry(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const entry = readEntry(formData);
    const { error } = await supabase.from("money_entries").insert(entry);
    if (error) throw new Error(error.message);
    refreshMoney();
    return success(`${rupees(entry.amount_minor)} ${entry.kind === "income" ? "income" : "spent"} saved under ${entry.category}, ${entry.entry_date}.`);
  } catch (error) {
    return failure(error, "The entry could not be saved.");
  }
}

export async function updateEntry(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const { data, error } = await supabase
      .from("money_entries")
      .update(readEntry(formData))
      .eq("id", cleanId(formData.get("entryId"), "An entry"))
      .select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("That entry no longer exists.");
    refreshMoney();
    return success("Entry updated.");
  } catch (error) {
    return failure(error, "The entry could not be updated.");
  }
}

export async function deleteEntry(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("money_entries").delete().eq("id", cleanId(formData.get("entryId"), "An entry"));
    if (error) throw new Error(error.message);
    refreshMoney();
    return success("Entry deleted.");
  } catch (error) {
    return failure(error, "The entry could not be deleted.");
  }
}

/** Sets a category's monthly limit; an empty amount removes it. */
export async function saveBudget(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const category = cleanCategory(cleanRequiredText(formData.get("category"), "A category", 60));
    if (!String(formData.get("limit") ?? "").trim()) {
      const { error } = await supabase.from("money_budgets").delete().eq("category", category);
      if (error) throw new Error(error.message);
      refreshMoney();
      return success(`No monthly limit for ${category}.`);
    }
    const limit = cleanAmount(formData.get("limit"), "A limit");
    const { error } = await supabase.from("money_budgets").upsert({ category, limit_minor: limit }, { onConflict: "user_id,category" });
    if (error) throw new Error(error.message);
    refreshMoney();
    return success(`${category}: up to ${rupees(limit)} a month.`);
  } catch (error) {
    return failure(error, "The limit could not be saved.");
  }
}

function readGoal(formData: FormData) {
  const date = String(formData.get("targetDate") ?? "").trim();
  return {
    name: cleanRequiredText(formData.get("name"), "A name", 120),
    target_minor: cleanAmount(formData.get("target"), "A target"),
    target_date: date ? cleanMissionDate(date, "The date") : null,
  };
}

export async function addGoal(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const goal = readGoal(formData);
    const { error } = await supabase.from("savings_goals").insert(goal);
    if (error) throw new Error(error.message);
    refreshMoney();
    return success(`Saving for “${goal.name}” started.`);
  } catch (error) {
    return failure(error, "The goal could not be created.");
  }
}

export async function updateGoal(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const { data, error } = await supabase.from("savings_goals").update(readGoal(formData)).eq("id", cleanId(formData.get("goalId"), "A goal")).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("That goal no longer exists.");
    refreshMoney();
    return success("Goal updated.");
  } catch (error) {
    return failure(error, "The goal could not be updated.");
  }
}

export async function deleteGoal(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("savings_goals").delete().eq("id", cleanId(formData.get("goalId"), "A goal"));
    if (error) throw new Error(error.message);
    refreshMoney();
    return success("Goal deleted.");
  } catch (error) {
    return failure(error, "The goal could not be deleted.");
  }
}

/** Puts money into a goal, or takes it out again. */
export async function moveSaving(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const amount = cleanAmount(formData.get("amount"));
    const out = formData.get("direction") === "out";
    const { data: xp, error } = await supabase.rpc("add_saving", {
      p_goal_id: cleanId(formData.get("goalId"), "A goal"),
      p_amount_minor: out ? -amount : amount,
    });
    if (error) throw new Error(error.message);
    refreshMoney();
    if (!xp) return success(`${rupees(amount)} ${out ? "taken out" : "saved"}.`);
    revalidateStats();
    return success(`${rupees(amount)} saved. Goal reached! +${xp} XP.`, await runAchievementSweep(supabase));
  } catch (error) {
    return failure(error, "The savings could not be changed.");
  }
}
