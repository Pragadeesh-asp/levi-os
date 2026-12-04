"use server";

import { revalidatePath } from "next/cache";
import { failure, success, type ActionResult } from "@/lib/action-result";
import { revalidateStats, requireUser, runAchievementSweep } from "@/lib/auth";
import { formatMinutes, parseMinutes } from "@/lib/growth";
import { cleanId, cleanMissionDate, cleanOptionalText, cleanRequiredText } from "@/lib/input-validation";

function refreshLearning() {
  revalidatePath("/learning");
  revalidatePath("/dashboard");
}

export async function addSubject(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const name = cleanRequiredText(formData.get("name"), "A name", 80);
    const { error } = await supabase.from("learning_subjects").insert({ name });
    if (error) throw new Error(error.message);
    refreshLearning();
    return success(`“${name}” added.`);
  } catch (error) {
    return failure(error, "The subject could not be added.");
  }
}

export async function renameSubject(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase
      .from("learning_subjects")
      .update({ name: cleanRequiredText(formData.get("name"), "A name", 80) })
      .eq("id", cleanId(formData.get("subjectId"), "A subject"));
    if (error) throw new Error(error.message);
    refreshLearning();
    return success("Saved.");
  } catch (error) {
    return failure(error, "The subject could not be saved.");
  }
}

export async function setSubjectHidden(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const hidden = formData.get("hidden") === "true";
    const { error } = await supabase
      .from("learning_subjects")
      .update({ archived_at: hidden ? new Date().toISOString() : null })
      .eq("id", cleanId(formData.get("subjectId"), "A subject"));
    if (error) throw new Error(error.message);
    refreshLearning();
    return success(hidden ? "Hidden. Everything in it is kept." : "Back in your subjects.");
  } catch (error) {
    return failure(error, "The subject could not be changed.");
  }
}

export async function logStudy(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const minutes = parseMinutes(String(formData.get("time") ?? ""));
    if (!minutes) throw new Error("Type a time like 45, 45 min or 1h 20m.");
    const { error } = await supabase.from("study_logs").insert({
      subject_id: cleanId(formData.get("subjectId"), "A subject"),
      study_date: cleanMissionDate(formData.get("studyDate"), "The date"),
      minutes,
      note: cleanOptionalText(formData.get("note"), "A note", 1000),
    });
    if (error) throw new Error(error.message);
    refreshLearning();
    return success(`${formatMinutes(minutes)} saved.`);
  } catch (error) {
    return failure(error, "The study time could not be saved.");
  }
}

export async function deleteStudyLog(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("study_logs").delete().eq("id", cleanId(formData.get("logId"), "An entry"));
    if (error) throw new Error(error.message);
    refreshLearning();
    return success("Removed.");
  } catch (error) {
    return failure(error, "It could not be removed.");
  }
}

export async function addCard(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const question = cleanRequiredText(formData.get("question"), "A question", 500);
    const { error } = await supabase.rpc("add_card", {
      p_subject_id: cleanId(formData.get("subjectId"), "A subject"),
      p_question: question,
      p_answer: cleanRequiredText(formData.get("answer"), "An answer", 2000),
    });
    if (error) throw new Error(error.message);
    refreshLearning();
    return success(`“${question.slice(0, 60)}” comes back tomorrow.`);
  } catch (error) {
    return failure(error, "The question could not be added.");
  }
}

export async function updateCard(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase
      .from("learning_cards")
      .update({ question: cleanRequiredText(formData.get("question"), "A question", 500), answer: cleanRequiredText(formData.get("answer"), "An answer", 2000) })
      .eq("id", cleanId(formData.get("cardId"), "A question"));
    if (error) throw new Error(error.message);
    refreshLearning();
    return success("Saved.");
  } catch (error) {
    return failure(error, "The question could not be saved.");
  }
}

export async function deleteCard(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("learning_cards").delete().eq("id", cleanId(formData.get("cardId"), "A question"));
    if (error) throw new Error(error.message);
    refreshLearning();
    return success("Question deleted.");
  } catch (error) {
    return failure(error, "The question could not be deleted.");
  }
}

export async function reviewCard(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const result = formData.get("result");
    if (result !== "again" && result !== "good" && result !== "easy") throw new Error("Choose how it went.");
    const { data: xp, error } = await supabase.rpc("review_card", { p_card_id: cleanId(formData.get("cardId"), "A question"), p_result: result });
    if (error) throw new Error(error.message);
    refreshLearning();
    if (!xp) return success("Saved.");
    revalidateStats();
    return success(`That was the last one for today. +${xp} XP.`, await runAchievementSweep(supabase));
  } catch (error) {
    return failure(error, "The answer could not be saved.");
  }
}
