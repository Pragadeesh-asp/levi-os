"use client";

import { useActionState, useState } from "react";
import { explainSignInError } from "@/lib/sign-in";
import { createClient } from "@/lib/supabase/client";
import { signInWithEmailSecret, signInWithPassword } from "./actions";

/**
 * Three ways in, so every device has one that works: the email link (same browser), the
 * code or link from that email (an installed app on a phone or tablet), or a password.
 * `notice` explains why a previous link did not sign you in.
 */
export function LoginForm({ notice }: { notice: string | null }) {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [secretState, secretAction, checking] = useActionState(signInWithEmailSecret, null);
  const [passwordState, passwordAction, signingIn] = useActionState(signInWithPassword, null);

  async function sendLink(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    try {
      const { error } = await createClient().auth.signInWithOtp({
        email,
        options: { emailRedirectTo: `${location.origin}/auth/callback`, shouldCreateUser: false },
      });
      setMessage(
        error
          ? { ok: false, text: explainSignInError(error.code, error.message) }
          : { ok: true, text: "Check your email. Open the link in this same browser, or copy it and paste it below." },
      );
    } catch {
      setMessage({ ok: false, text: "Supabase is not configured yet. Add the variables from .env.example." });
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="shell login">
      <section className="panel stack">
        <div>
          <p className="eyebrow">Sign in</p>
          <h1>Enter LEVI Leveling</h1>
        </div>
        {notice ? <p className="notice error" role="alert">{notice}</p> : null}

        <form onSubmit={sendLink} className="stack-sm">
          <div>
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" required autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <button className="button" type="submit" disabled={sending}>{sending ? "Sending…" : "Send sign-in email"}</button>
          {message ? <p className={`notice ${message.ok ? "success" : "error"}`} role={message.ok ? "status" : "alert"}>{message.text}</p> : null}
        </form>

        <details className="utility" open={message?.ok}>
          <summary>I have the email: use its code or link</summary>
          <form action={secretAction} className="stack-sm">
            <input type="hidden" name="email" value={email} />
            <p className="faint">On an iPhone or iPad, hold the link in the email, choose Copy, and paste it here. Don&apos;t open it first: it works once.</p>
            <div>
              <label htmlFor="secret">Code or link</label>
              <input id="secret" name="secret" required autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} />
            </div>
            <button className="button secondary" type="submit" disabled={checking}>{checking ? "Checking…" : "Sign in"}</button>
            {secretState ? <p className="notice error" role="alert">{secretState.error}</p> : null}
          </form>
        </details>

        <details className="utility">
          <summary>Use my password</summary>
          <form action={passwordAction} className="stack-sm">
            <input type="hidden" name="email" value={email} autoComplete="username" />
            <p className="faint">Set one in Settings after signing in once. Enter your email above first.</p>
            <div>
              <label htmlFor="password">Password</label>
              <input id="password" name="password" type="password" required autoComplete="current-password" />
            </div>
            <button className="button secondary" type="submit" disabled={signingIn || !email}>{signingIn ? "Signing in…" : "Sign in"}</button>
            {passwordState ? <p className="notice error" role="alert">{passwordState.error}</p> : null}
          </form>
        </details>
      </section>
    </main>
  );
}
