"use server";

import { revalidatePath } from "next/cache";
import { failure, success, type ActionResult } from "@/lib/action-result";
import { requireUser } from "@/lib/auth";
import { connectCode } from "@/lib/connect-code";
import { cleanTalk, toMinute } from "@/lib/chat/talk-words";
import { cleanId, cleanOptionalText, cleanTimeZone } from "@/lib/input-validation";
import { cleanNewPassword } from "@/lib/sign-in";
import { supabaseProjectUrl } from "@/lib/supabase/project-url";

/** Time zone is validated against the database's own tz database, server-side. */
export async function saveTimeZone(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const timeZone = cleanTimeZone(formData.get("timeZone"));
    const { error } = await supabase.rpc("set_time_zone", { p_time_zone: timeZone });
    if (error) throw new Error(error.message);
    revalidatePath("/settings");
    revalidatePath("/dashboard");
    revalidatePath("/missions");
    revalidatePath("/habits");
    return success(`Time zone set to ${timeZone}. Today is now computed from it.`);
  } catch (error) {
    return failure(error, "The time zone could not be saved.");
  }
}

export async function saveDisplayName(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase, userId } = await requireUser();
    const displayName = cleanOptionalText(formData.get("displayName"), "A display name", 80);
    const { error } = await supabase.from("profiles").update({ display_name: displayName }).eq("id", userId);
    if (error) throw new Error(error.message);
    revalidatePath("/settings");
    revalidatePath("/dashboard");
    return success("Display name saved.");
  } catch (error) {
    return failure(error, "The display name could not be saved.");
  }
}

/** How Levi talks, the usual sleep times, and whether the chat may use AI. */
export async function saveTalkSettings(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase, userId } = await requireUser();
    const bed = toMinute(String(formData.get("bed"))), wake = toMinute(String(formData.get("wake")));
    if (bed === null || wake === null) throw new Error("Choose when you usually sleep and wake up.");
    const patch = cleanTalk({ style: formData.get("style"), tease: Number(formData.get("tease")), simple: formData.get("simple") === "yes", bed, wake, ai: formData.get("ai") === "on" });
    const { error } = await supabase.from("levi_settings").upsert({ user_id: userId, ...patch }, { onConflict: "user_id" });
    if (error) throw new Error(error.message);
    revalidatePath("/settings");
    revalidatePath("/home");
    return success("Saved. Levi will talk this way from now on.");
  } catch (error) {
    return failure(error, "Levi's settings could not be saved.");
  }
}

export async function savePassword(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const password = cleanNewPassword(formData.get("password"), formData.get("repeated"));
    const { error } = await supabase.auth.updateUser({ password });
    if (error?.code === "reauthentication_needed") throw new Error("Sign out, sign in again with an email link, then set the password.");
    if (error) throw new Error(error.message);
    return success("Password saved. Use it on your other devices.");
  } catch (error) {
    return failure(error, "The password could not be saved.");
  }
}

export interface ConnectResult {
  code?: string;
  error?: string;
}

/** Creates a read-only device connection and returns its code once. */
export async function createDeviceConnection(_state: ConnectResult | null, formData: FormData): Promise<ConnectResult> {
  try {
    const { supabase } = await requireUser();
    const label = cleanOptionalText(formData.get("label"), "A device name", 60) ?? "Command Center";
    const { data, error } = await supabase.rpc("create_device_connection", { p_label: label });
    if (error || !data) throw new Error(error?.message ?? "No code was returned.");
    const url = supabaseProjectUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error("LEVI Leveling is not configured.");
    revalidatePath("/settings");
    return { code: connectCode(url, key, data) };
  } catch (error) {
    return { error: failure(error, "The connect code could not be created.").error };
  }
}

export async function revokeDeviceConnection(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase.rpc("revoke_device_connection", { p_id: cleanId(formData.get("connectionId"), "A connection") });
    if (error) throw new Error(error.message);
    revalidatePath("/settings");
    return success("Disconnected. Its code no longer works.");
  } catch (error) {
    return failure(error, "The device could not be disconnected.");
  }
}
