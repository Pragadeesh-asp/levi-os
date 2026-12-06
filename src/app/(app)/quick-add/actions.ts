"use server";

import { revalidatePath } from "next/cache";
import { failure, success, type ActionResult } from "@/lib/action-result";
import { revalidateStats, runAchievementSweep } from "@/lib/auth";
import { formatMinutes, matchByName } from "@/lib/growth";
import { getPlaces, getSubjects } from "@/lib/growth-queries";
import { LIST_KINDS } from "@/lib/lists";
import { rupees } from "@/lib/money";
import { getSavingsGoals, getSpendCategories } from "@/lib/money-queries";
import { getSessionContext } from "@/lib/queries";
import { parseQuickAdd, QUICK_KINDS, type QuickKind } from "@/lib/quick-add";

/** Saves one quick-add line. The line is read again here: the browser only showed a preview. */
export async function quickAdd(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const session = await getSessionContext();
    if (!session) throw new Error("Sign in first.");
    const { supabase, today } = session;
    const chosen = QUICK_KINDS.find((kind) => kind === formData.get("kind")) as QuickKind | undefined;
    const item = parseQuickAdd(String(formData.get("line") ?? ""), today, chosen, (await getSpendCategories(supabase).catch(() => [])).map((c) => ({ name: c.name, words: c.words })));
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

    if (item.kind === "visit") {
      const { match, several } = matchByName((await getPlaces(supabase)).filter((place) => !place.archived_at), item.text);
      if (!match) throw new Error(several.length ? `Which place? ${several.map((place) => place.name).join(", ")}.` : `There is no place called “${item.text}” yet. Add it on the Places page.`);
      const { data: xp, error } = await supabase.rpc("check_in", { p_place_id: match.id, p_date: item.date });
      if (error) throw new Error(error.message);
      revalidatePath("/places");
      const when = item.date === today ? "" : ` on ${item.date}`;
      if (!xp) return success(`Your visit to ${match.name}${when} is saved.`);
      revalidateStats();
      return success(`Visit to ${match.name}${when} saved. +${xp} XP.`, await runAchievementSweep(supabase));
    }

    if (item.kind === "journal") {
      const { data: xp, error } = await supabase.rpc("append_journal", { p_date: today, p_field: item.field, p_text: item.text });
      if (error) throw new Error(error.message);
      revalidatePath("/journal");
      if (!xp) return success("Added to today's journal.");
      revalidateStats();
      return success(`Added to today's journal. +${xp} XP.`, await runAchievementSweep(supabase));
    }

    if (item.kind === "study") {
      if (!item.minutes) throw new Error("Add how long, like “studied rust 45 min”.");
      const subjects = (await getSubjects(supabase)).filter((subject) => !subject.archived_at);
      const { match, several } = item.text ? matchByName(subjects, item.text) : { match: subjects.length === 1 ? subjects[0] : null, several: subjects };
      if (!match) throw new Error(several.length ? `Which subject? ${several.map((subject) => subject.name).join(", ")}.` : "There is no subject like that yet. Add it on the Learning page.");
      const { error } = await supabase.from("study_logs").insert({ subject_id: match.id, study_date: item.date, minutes: item.minutes });
      if (error) throw new Error(error.message);
      revalidatePath("/learning");
      return success(`${formatMinutes(item.minutes)} of ${match.name} saved.`);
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
