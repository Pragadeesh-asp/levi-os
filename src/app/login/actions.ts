"use server";

import type { Route } from "next";
import { redirect } from "next/navigation";
import { explainSignInError, isAllowedEmail, parseEmailSecret } from "@/lib/sign-in";
import { createClient } from "@/lib/supabase/server";

export interface SignInResult {
  error: string;
}

function readEmail(formData: FormData): string {
  return String(formData.get("email") ?? "").trim();
}

const NOT_ALLOWED = "This LEVI Leveling belongs to someone else. That account can't use it.";

/** A forgotten password: the emailed code or pasted link signs in and opens the new-password form. */
export async function signInWithEmailSecret(_state: SignInResult | null, formData: FormData): Promise<SignInResult> {
  const secret = parseEmailSecret(formData.get("secret"));
  if (!secret) return { error: "Paste the whole sign-in link from the email, or type its code." };
  const email = readEmail(formData);
  if (secret.kind === "code" && !email) return { error: "Enter your email as well when you use a code." };
  const supabase = await createClient();
  const { data, error } =
    secret.kind === "code"
      ? await supabase.auth.verifyOtp({ email, token: secret.token, type: "email" })
      : await supabase.auth.verifyOtp({ token_hash: secret.tokenHash, type: "email" });
  if (error) return { error: explainSignInError(error.code, error.message) };
  if (!isAllowedEmail(data.user?.email)) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: NOT_ALLOWED };
  }
  redirect("/settings#password" as Route);
}

export async function signInWithPassword(_state: SignInResult | null, formData: FormData): Promise<SignInResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: readEmail(formData), password: String(formData.get("password") ?? "") });
  if (error) return { error: explainSignInError(error.code, error.message) };
  if (!isAllowedEmail(data.user.email)) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: NOT_ALLOWED };
  }
  redirect("/dashboard");
}
