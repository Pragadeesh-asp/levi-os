"use server";

import { revalidatePath } from "next/cache";
import { failure, success, type ActionResult } from "@/lib/action-result";
import { cleanId } from "@/lib/input-validation";
import { rupees } from "@/lib/money";
import { getSessionContext } from "@/lib/queries";

function refresh() {
  revalidatePath("/money/owed");
  revalidatePath("/hub/money");
  revalidatePath("/home");
}

/** Marks what one person owes for one bill as paid back, or not paid after all. */
export async function setPaidBack(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const session = await getSessionContext();
    if (!session) throw new Error("Sign in first.");
    const id = cleanId(formData.get("shareId"), "The share");
    const paid = formData.get("paid") === "yes";
    const { data, error } = await session.supabase
      .from("money_shares")
      .update({ settled_on: paid ? session.today : null })
      .eq("id", id)
      .select("person, amount_minor")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("That share is gone.");
    refresh();
    return success(paid ? `${data.person} paid you back ${rupees(data.amount_minor)}.` : `${data.person} still owes you ${rupees(data.amount_minor)}.`);
  } catch (error) {
    return failure(error, "It could not be changed.");
  }
}

/** Everything one person owes, paid back at once. */
export async function settlePerson(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const session = await getSessionContext();
    if (!session) throw new Error("Sign in first.");
    const person = String(formData.get("person") ?? "").trim().slice(0, 60);
    if (!person) throw new Error("Who paid you back?");
    const { data, error } = await session.supabase
      .from("money_shares")
      .update({ settled_on: session.today })
      .eq("person", person)
      .is("settled_on", null)
      .select("amount_minor");
    if (error) throw new Error(error.message);
    refresh();
    const total = (data ?? []).reduce((sum, row) => sum + row.amount_minor, 0);
    return success(total ? `${person} is all square: ${rupees(total)} paid back.` : `${person} didn't owe you anything.`);
  } catch (error) {
    return failure(error, "It could not be changed.");
  }
}
