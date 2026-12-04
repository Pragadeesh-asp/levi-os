/**
 * Signing in on a device where the email link can't finish the job.
 *
 * An app installed on an iPhone or iPad keeps its own cookies, and email links always open
 * in Safari, so a link alone can never sign the installed app in. The login page therefore
 * also accepts what is in the email: the code, or the link itself pasted into the app.
 */

export type EmailSecret = { kind: "code"; token: string } | { kind: "link"; tokenHash: string };

/** Reads a pasted sign-in code or sign-in link. Returns null when it is neither. */
export function parseEmailSecret(input: unknown): EmailSecret | null {
  const value = typeof input === "string" ? input.trim() : "";
  const digits = value.replace(/[\s-]/g, "");
  if (/^\d{6,10}$/.test(digits)) return { kind: "code", token: digits };
  try {
    const params = new URL(value).searchParams;
    const tokenHash = params.get("token_hash") ?? params.get("token");
    return tokenHash && /^[\w-]{16,256}$/.test(tokenHash) ? { kind: "link", tokenHash } : null;
  } catch {
    return null;
  }
}

/**
 * Whether this account may use this copy of LEVI Leveling.
 * LEVI_OWNER_EMAIL holds one or more addresses, separated by commas. On a PC it may be left
 * empty; online (Vercel sets VERCEL) an empty value lets nobody in, so a forgotten setting
 * never opens the app to strangers.
 */
function ownerEmails(env: Record<string, string | undefined>): string[] {
  // Quotes survive when a value is pasted from a .env file.
  return (env.LEVI_OWNER_EMAIL ?? "").split(",").map((entry) => entry.replace(/["'\s]/g, "").toLowerCase()).filter(Boolean);
}

export function isAllowedEmail(email: string | null | undefined, env: Record<string, string | undefined> = process.env): boolean {
  const allowed = ownerEmails(env);
  if (allowed.length === 0) return !env.VERCEL;
  return Boolean(email && allowed.includes(email.trim().toLowerCase()));
}

/** Why a correct sign-in was turned away: a setting nobody filled in, or a different account. */
export function notAllowedProblem(env: Record<string, string | undefined> = process.env): "owner_missing" | "not_allowed" {
  return ownerEmails(env).length === 0 ? "owner_missing" : "not_allowed";
}

export const MIN_PASSWORD_LENGTH = 12;

export function cleanNewPassword(password: unknown, repeated: unknown): string {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (new TextEncoder().encode(password).length > 72) throw new Error("That password is too long. Use at most 72 characters.");
  if (password !== repeated) throw new Error("The two passwords don't match.");
  return password;
}

/** Plain explanations for the Supabase Auth errors people actually meet at sign-in. */
export function explainSignInError(code: string | undefined, message: string): string {
  switch (code) {
    case "otp_expired":
      return "That code or link is wrong, has expired or was already used. Check it, or send yourself a new one.";
    case "invalid_credentials":
      return "That email and password don't match. If you forgot it or never set one, use “Forgot your password” below.";
    case "over_email_send_rate_limit":
      return "An email was sent a moment ago. Check your inbox and spam, or wait a minute and try again. After several emails the wait is about an hour.";
    case "over_request_rate_limit":
      return "Too many attempts. Wait a few minutes and try again.";
    case "otp_disabled":
    case "signup_disabled":
    case "user_not_found":
      return "There is no account for that email here.";
    default:
      return message || "Sign-in didn't finish. Try again.";
  }
}
