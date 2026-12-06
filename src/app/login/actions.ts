"use server";

import type { Route } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signInProblemMessage } from "@/lib/auth-callback";
import { cleanNewPassword, explainSignInError, isAllowedUser, parseEmailSecret } from "@/lib/sign-in";
import { createClient } from "@/lib/supabase/server";

export interface SignInResult {
  error: string;
}

function readEmail(formData: FormData): string {
  return String(formData.get("email") ?? "").trim();
}

function notAllowed(): SignInResult {
  return { error: signInProblemMessage("not_allowed") ?? "That account can't use this LEVI Leveling." };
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
  if (!isAllowedUser(data.user)) {
    await supabase.auth.signOut({ scope: "local" });
    return notAllowed();
  }
  redirect("/settings#password" as Route);
}

export interface SignUpResult {
  error?: string;
  /** Set when Supabase emailed a confirmation link instead of signing in straight away. */
  sent?: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A new account. With email confirmation on, the link in the email finishes it at /auth/callback. */
export async function createAccount(_state: SignUpResult | null, formData: FormData): Promise<SignUpResult> {
  const email = readEmail(formData);
  if (!EMAIL.test(email) || email.length > 254) return { error: "Enter your email address, like you@example.com." };
  let password: string;
  try {
    password = cleanNewPassword(formData.get("password"), formData.get("repeat"));
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Check your password." };
  }
  const head = await headers();
  const origin = head.get("origin") ?? `${head.get("x-forwarded-proto") ?? "https"}://${head.get("host")}`;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${origin}/auth/callback?next=home` } });
  if (error) {
    if (error.code === "signup_disabled") return { error: "New accounts are switched off right now." };
    return { error: explainSignInError(error.code, error.message) };
  }
  if (data.session) {
    if (!isAllowedUser(data.user)) {
      await supabase.auth.signOut({ scope: "local" });
      return notAllowed();
    }
    redirect("/home");
  }
  return {
    sent: `Almost there! We emailed ${email}. Type the code from it below (or open its link in this browser). Nothing there? Check spam. Already have an account? Sign in instead.`,
  };
}

/** The code from a new account's confirmation email, typed into the app on any device. */
export async function confirmSignUp(_state: SignInResult | null, formData: FormData): Promise<SignInResult> {
  const secret = parseEmailSecret(formData.get("code"));
  const email = readEmail(formData);
  if (!secret) return { error: "Type the code from the email, or paste its link." };
  if (secret.kind === "code" && !email) return { error: "Enter your email at the top as well." };
  const supabase = await createClient();
  const attempt = (type: "email" | "signup") =>
    secret.kind === "code" ? supabase.auth.verifyOtp({ email, token: secret.token, type }) : supabase.auth.verifyOtp({ token_hash: secret.tokenHash, type });
  let { data, error } = await attempt("signup");
  if (error) ({ data, error } = await attempt("email"));
  if (error) return { error: explainSignInError(error.code, error.message) };
  if (!isAllowedUser(data.user)) {
    await supabase.auth.signOut({ scope: "local" });
    return notAllowed();
  }
  redirect("/home");
}

export async function signInWithPassword(_state: SignInResult | null, formData: FormData): Promise<SignInResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: readEmail(formData), password: String(formData.get("password") ?? "") });
  if (error) return { error: explainSignInError(error.code, error.message) };
  if (!isAllowedUser(data.user)) {
    await supabase.auth.signOut({ scope: "local" });
    return notAllowed();
  }
  redirect("/home");
}
