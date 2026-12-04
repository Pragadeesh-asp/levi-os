"use server";

import type { Route } from "next";
import { redirect } from "next/navigation";
import { signInProblemMessage } from "@/lib/auth-callback";
import { explainSignInError, isAllowedEmail, notAllowedProblem, parseEmailSecret } from "@/lib/sign-in";
import { createClient } from "@/lib/supabase/server";

export interface SignInResult {
  error: string;
}

function readEmail(formData: FormData): string {
  return String(formData.get("email") ?? "").trim();
}

function notAllowed(): SignInResult {
  return { error: signInProblemMessage(notAllowedProblem()) ?? "That account can't use this LEVI Leveling." };
}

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
    return notAllowed();
  }
  redirect("/settings#password" as Route);
}

export async function signInWithPassword(_state: SignInResult | null, formData: FormData): Promise<SignInResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: readEmail(formData), password: String(formData.get("password") ?? "") });
  if (error) return { error: explainSignInError(error.code, error.message) };
  if (!isAllowedEmail(data.user.email)) {
    await supabase.auth.signOut({ scope: "local" });
    return notAllowed();
  }
  redirect("/dashboard");
}
