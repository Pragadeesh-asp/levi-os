"use server";

import { revalidatePath } from "next/cache";
import { failure, success, type ActionResult } from "@/lib/action-result";
import { revalidateStats, runAchievementSweep } from "@/lib/auth";
import { LIST_KINDS } from "@/lib/lists";
import { rupees } from "@/lib/money";
import { getSavingsGoals } from "@/lib/money-queries";
import { getSessionContext } from "@/lib/queries";
import { parseQuickAdd, QUICK_KINDS, type QuickKind } from "@/lib/quick-add";

/** Saves one quick-add line. The line is read again here: the browser only showed a preview. */
export async function quickAdd(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const session = await getSessionContext();
    if (!session) throw new Error("Sign in first.");
    const { supabase, today } = session;
    const chosen = QUICK_KINDS.find((kind) => kind === formData.get("kind")) as QuickKind | undefined;
    const item = parseQuickAdd(String(formData.get("line") ?? ""), today, chosen);
    if (!item) throw new Error("Type something to add.");

    if (item.kind === "expense" || item.kind === "income") {
      if (!item.amountMinor) throw new Error("Add an amount, like “coffee 80”.");
      const note = item.text.slice(0, 200) || null;
      const { error } = await supabase
        .from("money_entries")
        .insert({ kind: item.kind, amount_minor: item.amountMinor, category: item.category, note, entry_date: item.date });
      if (error) throw new Error(error.message);
      revalidatePath("/money");
      revalidatePath("/dashboard");
      return success(`${rupees(item.amountMinor)} ${item.kind === "income" ? "income" : "spent"} saved under ${item.category}.`);
    }

    if (item.kind === "saving") {
      if (!item.amountMinor) throw new Error("Add an amount, like “save 500 for laptop”.");
      const open = (await getSavingsGoals(supabase)).filter((goal) => goal.saved_minor < goal.target_minor);
      const name = item.text.toLowerCase();
      const matches = name ? open.filter((goal) => goal.name.toLowerCase().includes(name) || name.includes(goal.name.toLowerCase())) : open;
      const goal = matches.find((entry) => entry.name.toLowerCase() === name) ?? (matches.length === 1 ? matches[0] : null);
      if (!goal) {
        throw new Error(matches.length > 1 ? `Which goal? ${matches.map((entry) => entry.name).join(", ")}.` : `There is no open savings goal${name ? ` called “${item.text}”` : ""}. Make one on the Money page.`);
      }
      const { data: xp, error } = await supabase.rpc("add_saving", { p_goal_id: goal.id, p_amount_minor: item.amountMinor });
      if (error) throw new Error(error.message);
      revalidatePath("/money");
      revalidatePath("/dashboard");
      if (!xp) return success(`${rupees(item.amountMinor)} saved for ${goal.name}.`);
      revalidateStats();
      return success(`${rupees(item.amountMinor)} saved. ${goal.name} reached! +${xp} XP.`, await runAchievementSweep(supabase));
    }

    const title = item.text.slice(0, 200);
    if (!title) throw new Error("Add a name for it.");
    if (item.kind === "mission") {
      const { error } = await supabase.rpc("create_mission", { p_mission_date: item.date, p_title: title });
      if (error) throw new Error(error.message);
      revalidateStats();
      return success(`“${title}” planned for ${item.date === today ? "today" : item.date}.`);
    }

    const { error } = await supabase.from("list_items").insert({ kind: item.kind, title, price_minor: item.kind === "buy" ? item.amountMinor : null });
    if (error) throw new Error(error.message);
    revalidatePath("/lists");
    revalidatePath("/dashboard");
    return success(`“${title}” added to ${LIST_KINDS[item.kind].label.toLowerCase()}.`);
  } catch (error) {
    return failure(error, "It could not be added.");
  }
}
