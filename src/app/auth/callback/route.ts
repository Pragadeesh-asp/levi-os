import { NextResponse } from "next/server";
import { callbackProblem, signInProblemFromCode, type SignInProblem } from "@/lib/auth-callback";
import { isAllowedUser } from "@/lib/sign-in";
import { createClient } from "@/lib/supabase/server";

function toLogin(origin: string, problem: SignInProblem) {
  const target = new URL("/login", origin);
  target.searchParams.set("problem", problem);
  return NextResponse.redirect(target);
}

/**
 * Email-link landing point. A new account's confirmation (`?next=home`) goes to Home, a
 * forgotten-password link to the new-password form; a rejected or failed link goes back to
 * `/login` with a reason instead of failing silently.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);

  const reported = callbackProblem(url.searchParams);
  if (reported) return toLogin(url.origin, reported);

  const code = url.searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return toLogin(url.origin, signInProblemFromCode(error.code));
    if (!isAllowedUser(data.user)) {
      await supabase.auth.signOut({ scope: "local" });
      return toLogin(url.origin, "not_allowed");
    }
  }
  // A new account's confirmation link goes straight in; a forgotten-password link goes on to a new password.
  return NextResponse.redirect(new URL(url.searchParams.get("next") === "home" ? "/home" : "/settings#password", url.origin));
}
