"use client";

import { useActionState, useState } from "react";
import { explainSignInError } from "@/lib/sign-in";
import { createClient } from "@/lib/supabase/client";
import { signInWithEmailSecret, signInWithPassword } from "./actions";

/**
 * Email and password on every device. "Forgot your password?" is the only thing that sends
 * email: its code, or its link pasted here, signs in once and opens the new-password form.
 * Pasting matters on an installed iPhone or iPad app, because email links open in Safari.
 * `notice` explains why a previous link did not work.
 */
export function LoginForm({ notice }: { notice: string | null }) {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [passwordState, passwordAction, signingIn] = useActionState(signInWithPassword, null);
  const [secretState, secretAction, checking] = useActionState(signInWithEmailSecret, null);

  async function sendResetEmail() {
    if (!email.trim()) {
      setMessage({ ok: false, text: "Enter your email at the top first." });
      return;
    }
    setSending(true);
    try {
      const { error } = await createClient().auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: `${location.origin}/auth/callback`, shouldCreateUser: false },
      });
      setMessage(
        error
          ? { ok: false, text: explainSignInError(error.code, error.message) }
          : { ok: true, text: "Email sent. Type its code below. If it has only a link, copy the link without opening it and paste it." },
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

        <form action={passwordAction} className="stack-sm">
          <div>
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" required autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <div>
            <label htmlFor="password">Password</label>
            <input id="password" name="password" type="password" required autoComplete="current-password" />
          </div>
          <button className="button" type="submit" disabled={signingIn}>{signingIn ? "Signing in…" : "Sign in"}</button>
          {passwordState ? <p className="notice error" role="alert">{passwordState.error}</p> : null}
        </form>

        <details className="utility">
          <summary>Forgot your password, or never set one?</summary>
          <div className="stack-sm">
            <p className="faint">
              Still signed in on another device? Set a new password there, in Settings. Otherwise get a one-time code by email.
            </p>
            <button className="button secondary" type="button" onClick={() => void sendResetEmail()} disabled={sending}>
              {sending ? "Sending…" : "Email me a code"}
            </button>
            {message ? <p className={`notice ${message.ok ? "success" : "error"}`} role={message.ok ? "status" : "alert"}>{message.text}</p> : null}
            <form action={secretAction} className="stack-sm">
              <input type="hidden" name="email" value={email} />
              <div>
                <label htmlFor="secret">Code from the email, or its link</label>
                <input id="secret" name="secret" required autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} />
              </div>
              <button className="button secondary" type="submit" disabled={checking}>{checking ? "Checking…" : "Continue to a new password"}</button>
              {secretState ? <p className="notice error" role="alert">{secretState.error}</p> : null}
            </form>
          </div>
        </details>
      </section>
    </main>
  );
}
