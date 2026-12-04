"use server";

import { revalidatePath } from "next/cache";
import { failure, success, type ActionResult } from "@/lib/action-result";
import { revalidateStats, requireUser, runAchievementSweep } from "@/lib/auth";
import { cleanId, cleanOptionalText } from "@/lib/input-validation";
import { cleanCount, cleanFormat, cleanLink, cleanListTitle, cleanPriority, isListKind, LIST_KINDS } from "@/lib/lists";
import { cleanOptionalAmount, rupees } from "@/lib/money";
import type { ListKind } from "@/types/database";

function refreshLists() {
  revalidatePath("/lists");
  revalidatePath("/money");
  revalidatePath("/dashboard");
}

function readKind(formData: FormData): ListKind {
  const kind = formData.get("kind");
  if (!isListKind(kind)) throw new Error("Choose a list.");
  return kind;
}

function readItem(formData: FormData, kind: ListKind) {
  return {
    title: cleanListTitle(formData.get("title")),
    format: cleanFormat(formData.get("format"), kind),
    priority: cleanPriority(formData.get("priority")),
    note: cleanOptionalText(formData.get("note"), "A note", 500),
    url: cleanLink(formData.get("url")),
    price_minor: kind === "buy" ? cleanOptionalAmount(formData.get("price"), "A price") : null,
    progress_total: kind === "buy" ? null : cleanCount(formData.get("total"), "The total") || null,
  };
}

export async function addListItem(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const kind = readKind(formData);
    const item = readItem(formData, kind);
    const { error } = await supabase.from("list_items").insert({ kind, ...item });
    if (error) throw new Error(error.message);
    refreshLists();
    return success(`“${item.title}” added to ${LIST_KINDS[kind].label.toLowerCase()}.`);
  } catch (error) {
    return failure(error, "It could not be added.");
  }
}

export async function updateListItem(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const item = readItem(formData, readKind(formData));
    const current = cleanCount(formData.get("current"), "Your progress") ?? 0;
    if (item.progress_total !== null && current > item.progress_total) throw new Error(`Your progress can't be more than ${item.progress_total}.`);
    const { data, error } = await supabase
      .from("list_items")
      .update({ ...item, progress_current: current })
      .eq("id", cleanId(formData.get("itemId"), "An item"))
      .select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("That item no longer exists.");
    refreshLists();
    return success("Saved.");
  } catch (error) {
    return failure(error, "It could not be saved.");
  }
}

/** Moves an open item between "waiting" and "under way". */
export async function setListItemStarted(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const started = formData.get("started") === "true";
    const { error } = await supabase
      .from("list_items")
      .update({ status: started ? "active" : "planned" })
      .eq("id", cleanId(formData.get("itemId"), "An item"))
      .neq("status", "done");
    if (error) throw new Error(error.message);
    refreshLists();
    return success(started ? "Started." : "Back to waiting.");
  } catch (error) {
    return failure(error, "It could not be changed.");
  }
}

export async function finishListItem(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const paid = cleanOptionalAmount(formData.get("paid"), "What you paid");
    const { data: xp, error } = await supabase.rpc("finish_list_item", {
      p_item_id: cleanId(formData.get("itemId"), "An item"),
      p_takeaway: cleanOptionalText(formData.get("takeaway"), "A takeaway", 2000),
      p_paid_minor: paid,
    });
    if (error) throw new Error(error.message);
    refreshLists();
    if (xp) {
      revalidateStats();
      return success(`Finished. +${xp} XP.`, await runAchievementSweep(supabase));
    }
    return success(paid ? `Done. ${rupees(paid)} added to your spending.` : "Done.");
  } catch (error) {
    return failure(error, "It could not be finished.");
  }
}

export async function reopenListItem(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase.rpc("reopen_list_item", { p_item_id: cleanId(formData.get("itemId"), "An item") });
    if (error) throw new Error(error.message);
    refreshLists();
    return success("Back on the list.");
  } catch (error) {
    return failure(error, "It could not be put back.");
  }
}

export async function deleteListItem(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("list_items").delete().eq("id", cleanId(formData.get("itemId"), "An item"));
    if (error) throw new Error(error.message);
    refreshLists();
    return success("Deleted.");
  } catch (error) {
    return failure(error, "It could not be deleted.");
  }
}
