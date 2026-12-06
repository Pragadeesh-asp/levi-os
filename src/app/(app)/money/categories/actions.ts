"use server";

import { revalidatePath } from "next/cache";
import { failure, success, type ActionResult } from "@/lib/action-result";
import { requireUser } from "@/lib/auth";
import { cleanCategoryName, cleanColor, cleanIcon, cleanWords, colorFor, SUGGESTED, titleCase } from "@/lib/categories";
import { cleanId } from "@/lib/input-validation";

function refresh() {
  for (const path of ["/money", "/money/categories", "/hub/money", "/home"]) revalidatePath(path);
}

const taken = (message: string, name: string) => (/duplicate|unique/i.test(message) ? `You already have a category called ${titleCase(name)}.` : message);

export async function addCategory(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const name = cleanCategoryName(formData.get("name"));
    const { count } = await supabase.from("spending_categories").select("id", { count: "exact", head: true });
    const { error } = await supabase.from("spending_categories").insert({
      name,
      icon: cleanIcon(formData.get("icon")),
      color: cleanColor(formData.get("color")) ?? colorFor(name),
      words: cleanWords(formData.get("words"), name),
      position: Math.min(Number.isFinite(count) ? Number(count) : 0, 1000),
    });
    if (error) throw new Error(taken(error.message, name));
    refresh();
    return success(`${titleCase(name)} is on your Quick spend buttons.`);
  } catch (error) {
    return failure(error, "The category could not be added.");
  }
}

/** Adds a suggested category, or one learned from the player's spending, with its picture and words. */
export async function addSuggested(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const name = cleanCategoryName(formData.get("name"));
    const known = SUGGESTED.find((s) => s.name === name);
    const { count } = await supabase.from("spending_categories").select("id", { count: "exact", head: true });
    const { error } = await supabase
      .from("spending_categories")
      .insert({ name, icon: known?.icon ?? "tag", color: known?.color ?? colorFor(name), words: known?.words ?? [], position: Math.min(Number.isFinite(count) ? Number(count) : 0, 1000) });
    if (error) throw new Error(taken(error.message, name));
    refresh();
    return success(`${titleCase(name)} added.`);
  } catch (error) {
    return failure(error, "The category could not be added.");
  }
}

export async function updateCategory(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const id = cleanId(formData.get("id"), "A category");
    const name = cleanCategoryName(formData.get("name"));
    const { error: renameError } = await supabase.rpc("rename_spending_category", { p_id: id, p_name: name });
    if (renameError) throw new Error(renameError.message);
    const { data, error } = await supabase
      .from("spending_categories")
      .update({ icon: cleanIcon(formData.get("icon")), color: cleanColor(formData.get("color")) ?? colorFor(name), words: cleanWords(formData.get("words"), name) })
      .eq("id", id)
      .select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("That category no longer exists.");
    refresh();
    return success(`${titleCase(name)} saved. Its past spending moved with it.`);
  } catch (error) {
    return failure(error, "The category could not be saved.");
  }
}

export async function setPinned(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const id = cleanId(formData.get("id"), "A category");
    const pinned = formData.get("pinned") === "yes";
    const { error } = await supabase.from("spending_categories").update({ pinned }).eq("id", id);
    if (error) throw new Error(error.message);
    refresh();
    return success(pinned ? "It's back on Quick spend." : "Hidden from Quick spend. Chat still knows it.");
  } catch (error) {
    return failure(error, "That could not be changed.");
  }
}

export async function deleteCategory(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const id = cleanId(formData.get("id"), "A category");
    const { error } = await supabase.from("spending_categories").delete().eq("id", id);
    if (error) throw new Error(error.message);
    refresh();
    return success("Category removed. Spending you already saved keeps its name.");
  } catch (error) {
    return failure(error, "The category could not be removed.");
  }
}
