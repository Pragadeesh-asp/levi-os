"use server";

import { revalidatePath } from "next/cache";
import { failure, success, type ActionResult } from "@/lib/action-result";
import { revalidateStats, requireUser, runAchievementSweep } from "@/lib/auth";
import { cleanMissionDate, cleanOptionalText } from "@/lib/input-validation";

export async function saveJournal(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const mood = String(formData.get("mood") ?? "");
    const entry = {
      p_date: cleanMissionDate(formData.get("entryDate"), "The date"),
      p_mood: /^[1-5]$/.test(mood) ? Number(mood) : null,
      p_grateful: cleanOptionalText(formData.get("grateful"), "What you're grateful for", 2000),
      p_learned: cleanOptionalText(formData.get("learned"), "What you learned", 2000),
      p_body: cleanOptionalText(formData.get("body"), "The entry", 10_000),
      p_expected: String(formData.get("expected") ?? "") || null,
    };
    if (!entry.p_mood && !entry.p_grateful && !entry.p_learned && !entry.p_body) throw new Error("Pick a mood or write something first.");
    const { data: xp, error } = await supabase.rpc("save_journal", entry);
    if (error?.code === "40001") {
      // Loading the day again lets the form add the other device's words to what is typed here.
      revalidatePath("/journal");
      throw new Error("This day was changed on another device. Both versions are in the form now: check it and save again.");
    }
    if (error) throw new Error(error.message);
    revalidatePath("/journal");
    if (!xp) return success("Saved.");
    revalidateStats();
    return success(`Saved. +${xp} XP.`, await runAchievementSweep(supabase));
  } catch (error) {
    return failure(error, "The entry could not be saved.");
  }
}

export async function deleteJournal(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("journal_entries").delete().eq("entry_date", cleanMissionDate(formData.get("entryDate"), "The date"));
    if (error) throw new Error(error.message);
    revalidatePath("/journal");
    return success("Entry deleted.");
  } catch (error) {
    return failure(error, "The entry could not be deleted.");
  }
}
