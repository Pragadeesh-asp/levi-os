"use server";

import { revalidatePath } from "next/cache";
import { failure, success, type ActionResult } from "@/lib/action-result";
import { revalidateStats, requireUser, runAchievementSweep } from "@/lib/auth";
import { isPlaceKind } from "@/lib/growth";
import { cleanId, cleanMissionDate, cleanOptionalText, cleanRequiredText } from "@/lib/input-validation";

function readPlace(formData: FormData) {
  const kind = formData.get("kind");
  const goal = String(formData.get("goal") ?? "");
  return {
    name: cleanRequiredText(formData.get("name"), "A name", 80),
    kind: isPlaceKind(kind) ? kind : ("other" as const),
    goal_per_week: /^[1-7]$/.test(goal) ? Number(goal) : null,
  };
}

export async function addPlace(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const place = readPlace(formData);
    const { error } = await supabase.from("places").insert(place);
    if (error) throw new Error(error.message);
    revalidatePath("/places");
    return success(`“${place.name}” added.`);
  } catch (error) {
    return failure(error, "The place could not be added.");
  }
}

export async function updatePlace(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("places").update(readPlace(formData)).eq("id", cleanId(formData.get("placeId"), "A place"));
    if (error) throw new Error(error.message);
    revalidatePath("/places");
    return success("Saved.");
  } catch (error) {
    return failure(error, "The place could not be saved.");
  }
}

export async function checkIn(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const date = String(formData.get("visitDate") ?? "").trim();
    const { data: xp, error } = await supabase.rpc("check_in", {
      p_place_id: cleanId(formData.get("placeId"), "A place"),
      p_date: date ? cleanMissionDate(date, "The date") : null,
      p_note: cleanOptionalText(formData.get("note"), "A note", 1000),
    });
    if (error) throw new Error(error.message);
    revalidatePath("/places");
    if (!xp) return success("Visit saved.");
    revalidateStats();
    return success(`Visit saved. +${xp} XP.`, await runAchievementSweep(supabase));
  } catch (error) {
    return failure(error, "The visit could not be saved.");
  }
}

export async function undoVisit(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase.rpc("undo_visit", { p_visit_id: cleanId(formData.get("visitId"), "A visit") });
    if (error) throw new Error(error.message);
    revalidatePath("/places");
    revalidateStats();
    return success("Visit removed.");
  } catch (error) {
    return failure(error, "The visit could not be removed.");
  }
}

export async function setPlaceHidden(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const hidden = formData.get("hidden") === "true";
    const { error } = await supabase
      .from("places")
      .update({ archived_at: hidden ? new Date().toISOString() : null })
      .eq("id", cleanId(formData.get("placeId"), "A place"));
    if (error) throw new Error(error.message);
    revalidatePath("/places");
    return success(hidden ? "Hidden. Its visits are kept." : "Back in your places.");
  } catch (error) {
    return failure(error, "The place could not be changed.");
  }
}

export async function deletePlace(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("places").delete().eq("id", cleanId(formData.get("placeId"), "A place"));
    if (error) throw new Error(error.message);
    revalidatePath("/places");
    return success("Place deleted.");
  } catch (error) {
    return failure(error, "The place could not be deleted.");
  }
}

/** Remembers or forgets where a place is. Coordinates are rounded to about ten metres. */
export async function setPlaceSpot(placeId: string, spot: { latitude: number; longitude: number } | null): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    if (spot && !(Math.abs(spot.latitude) <= 90 && Math.abs(spot.longitude) <= 180)) throw new Error("That location is not valid.");
    const round = (value: number) => Math.round(value * 10_000) / 10_000;
    const { error } = await supabase
      .from("places")
      .update({ latitude: spot ? round(spot.latitude) : null, longitude: spot ? round(spot.longitude) : null })
      .eq("id", cleanId(placeId, "A place"));
    if (error) throw new Error(error.message);
    revalidatePath("/places");
    return success(spot ? "Location saved." : "Location forgotten.");
  } catch (error) {
    return failure(error, "The location could not be saved.");
  }
}
