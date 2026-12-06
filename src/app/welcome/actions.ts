"use server";

import type { Route } from "next";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { colorFor, SUGGESTED } from "@/lib/categories";
import { cleanTimeZone } from "@/lib/input-validation";

export interface WelcomeResult {
  error: string;
}

/** Up to `max` distinct, trimmed names from repeated form fields. */
function names(formData: FormData, field: string, max: number, length: number, lower = false): string[] {
  const out: string[] = [];
  for (const value of formData.getAll(field)) {
    if (typeof value !== "string") continue;
    let name = value.replace(/\s+/g, " ").trim().slice(0, length);
    if (lower) name = name.toLowerCase();
    if (name && !out.some((n) => n.toLowerCase() === name.toLowerCase())) out.push(name);
    if (out.length === max) break;
  }
  return out;
}

/**
 * Saves the welcome answers: the name Levi uses, the time zone, and the player's first
 * spending categories, habits and subjects. Anything that already exists is left alone.
 */
export async function finishWelcome(_state: WelcomeResult | null, formData: FormData): Promise<WelcomeResult> {
  try {
    const { supabase } = await requireUser();
    const name = String(formData.get("name") ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (name) {
      const { error } = await supabase.from("profiles").update({ display_name: name }).eq("id", (await supabase.auth.getUser()).data.user!.id);
      if (error) throw new Error(error.message);
    }
    try {
      const timeZone = cleanTimeZone(formData.get("timeZone"));
      await supabase.rpc("set_time_zone", { p_time_zone: timeZone });
    } catch {
      // An unknown time zone keeps the default; it can be set in Settings.
    }

    const categories = names(formData, "category", 16, 40, true);
    if (categories.length) {
      const { data: existing } = await supabase.from("spending_categories").select("name");
      const have = new Set((existing ?? []).map((c) => c.name));
      const rows = categories
        .filter((c) => !have.has(c))
        .map((c, position) => {
          const known = SUGGESTED.find((s) => s.name === c);
          return { name: c, icon: known?.icon ?? "tag", color: known?.color ?? colorFor(c), words: known?.words ?? [], position };
        });
      if (rows.length) {
        const { error } = await supabase.from("spending_categories").insert(rows);
        if (error) throw new Error(`Your spending categories could not be saved: ${error.message}`);
      }
    }

    const habits = names(formData, "habit", 10, 120);
    if (habits.length) {
      const { data: existing } = await supabase.from("habits").select("name").is("archived_at", null);
      const have = new Set((existing ?? []).map((h) => h.name.toLowerCase()));
      const rows = habits.filter((h) => !have.has(h.toLowerCase())).map((h) => ({ name: h }));
      if (rows.length) {
        const { error } = await supabase.from("habits").insert(rows);
        if (error) throw new Error(`Your habits could not be saved: ${error.message}`);
      }
    }

    const subjects = names(formData, "subject", 10, 80);
    if (subjects.length) {
      const { data: existing } = await supabase.from("learning_subjects").select("name");
      const have = new Set((existing ?? []).map((s) => s.name.toLowerCase()));
      const rows = subjects.filter((s) => !have.has(s.toLowerCase())).map((s) => ({ name: s }));
      if (rows.length) {
        const { error } = await supabase.from("learning_subjects").insert(rows);
        if (error) throw new Error(`Your subjects could not be saved: ${error.message}`);
      }
    }

    const { error } = await supabase.rpc("finish_welcome");
    if (error) throw new Error(error.message);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Your answers could not be saved. Try again." };
  }
  revalidatePath("/", "layout");
  redirect("/home" as Route);
}

/** Skips the questions: the app starts with common categories and can be set up later. */
export async function skipWelcome(): Promise<void> {
  const { supabase } = await requireUser();
  await supabase.rpc("finish_welcome");
  revalidatePath("/", "layout");
  redirect("/home" as Route);
}
