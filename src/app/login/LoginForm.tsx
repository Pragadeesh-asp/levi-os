"use client";

import { useActionState, useEffect, useState, type FormEvent } from "react";
import { Levi } from "@/components/Levi";
import type { Mood } from "@/lib/chat/cards";
import { explainSignInError } from "@/lib/sign-in";
import { createClient } from "@/lib/supabase/client";
import { MIN_PASSWORD_LENGTH } from "@/lib/sign-in";
import { confirmSignUp, createAccount, signInWithEmailSecret, signInWithPassword } from "./actions";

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
  const [signUpState, signUpAction, creating] = useActionState(createAccount, null);
  const [confirmState, confirmAction, confirming] = useActionState(confirmSignUp, null);
  const [mode, setMode] = useState<"in" | "up">("in");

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

  const [mood, setMood] = useState<Mood>("hi");
  const [showPassword, setShowPassword] = useState(false);
  const [bubble, setBubble] = useState("Hi! I'm Levi. Welcome back!");
  const [entrance, setEntrance] = useState(0);

  // A failed sign-in: Levi stops cheering and says so.
  useEffect(() => {
    if (!signUpState) return;
    /* eslint-disable react-hooks/set-state-in-effect -- reacting to the sign-up result */
    setMood(signUpState.sent ? "cheer" : "think");
    setBubble(signUpState.sent ? "Check your email, then we start levelling!" : "Hmm, something needs fixing. Have a look?");
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [signUpState]);

  const switchTo = (next: "in" | "up") => {
    setMode(next);
    setShowPassword(false);
    setMood(next === "up" ? "cheer" : "hi");
    setBubble(next === "up" ? "A new player! I'm Levi. Let's make your account!" : "Hi! I'm Levi. Welcome back!");
  };

  useEffect(() => {
    if (!passwordState) return;
    /* eslint-disable react-hooks/set-state-in-effect -- reacting to the sign-in result */
    setMood("think");
    setBubble("Hmm, that didn't work. Check and try again?");
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [passwordState]);

  const onPasswordFocus = () => {
    setMood("shy");
    setBubble("I'm not looking, promise!");
  };
  const onPasswordBlur = () => {
    setMood("hi");
    setBubble("Ready when you are!");
  };
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!event.currentTarget.checkValidity()) return;
    setMood("cheer");
    setBubble("Yay, you're back!");
    setEntrance((n) => n + 1);
  };


  const eyeButton = (
    <button
      type="button"
      className="login-eye"
      aria-label={showPassword ? "Hide password" : "Show password"}
      aria-pressed={showPassword}
      onClick={() => {
        setShowPassword(!showPassword);
        setMood(showPassword ? "shy" : "think");
      }}
    >
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0" />
        {showPassword ? <path d="M4 4l16 16" /> : null}
      </svg>
    </button>
  );

  return (
    <main className="login-screen">
      <div className="login-stage" aria-hidden="true">
        <svg className="login-sun" viewBox="0 0 200 200">
          {Array.from({ length: 16 }, (_, i) => {
            const a = (i / 16) * Math.PI * 2;
            const p = (d: number) => `${(100 + Math.cos(a + d) * 100).toFixed(1)} ${(100 + Math.sin(a + d) * 100).toFixed(1)}`;
            return <path key={i} d={`M100 100 L${p(-0.09)} L${p(0.09)}Z`} fill={i % 2 ? "#ffd84a" : "#ff5fa8"} opacity=".55" />;
          })}
          <circle cx="100" cy="100" r="54" fill="#ffd84a" stroke="#1d1a4a" strokeWidth="4" />
        </svg>
        {Array.from({ length: 9 }, (_, i) => (
          <span key={`s${i}`} className="login-streak" style={{ top: `${8 + i * 10}%`, width: 80 + (i % 3) * 60, animationDuration: `${1.6 + (i % 4) * 0.5}s`, animationDelay: `${i * 0.37}s` }} />
        ))}
        {Array.from({ length: 12 }, (_, i) => (
          <span key={`p${i}`} className="login-petal" style={{ left: `${(i * 37) % 110}%`, animationDuration: `${6 + (i % 5)}s`, animationDelay: `${-i * 0.9}s` }} />
        ))}
        {[[12, 18], [84, 14], [18, 72], [88, 64], [70, 86], [30, 40]].map(([x, y], i) => (
          <svg key={`k${i}`} className="login-spark" viewBox="0 0 20 20" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * 0.3}s` }}>
            <path d="M10 0L12.5 7.5L20 10L12.5 12.5L10 20L7.5 12.5L0 10L7.5 7.5Z" fill="#ffd84a" />
          </svg>
        ))}
        <div className="login-hero">
          <Levi mood={mood} motion={mood === "shy" ? "bob" : "wave"} className="login-levi" />
          <p className="login-logo">LEVI LEVELING</p>
          <span className="login-tag">Level up your real life</span>
        </div>
      </div>

      <section className="login-panel">
        <p className="login-bubble" role="status">{bubble}</p>
        <div className="login-tabs" role="group" aria-label="Sign in or create an account">
          <button type="button" aria-pressed={mode === "in"} onClick={() => switchTo("in")}>Sign in</button>
          <button type="button" aria-pressed={mode === "up"} onClick={() => switchTo("up")}>New here? Create account</button>
        </div>
        <h1>{mode === "in" ? "Welcome back" : "Join LEVI Leveling"}</h1>
        {notice ? <p className="notice error" role="alert">{notice}</p> : null}

        {mode === "up" ? (
          <form action={signUpAction} className="stack-sm">
            <div className="login-field">
              <label htmlFor="new-email">Email</label>
              <div className="login-box">
                <input id="new-email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} />
              </div>
            </div>
            <div className="login-field">
              <label htmlFor="new-password">Password (at least {MIN_PASSWORD_LENGTH} characters)</label>
              <div className="login-box">
                <input id="new-password" name="password" type={showPassword ? "text" : "password"} required minLength={MIN_PASSWORD_LENGTH} maxLength={72} autoComplete="new-password" placeholder="Make it long" onFocus={onPasswordFocus} onBlur={onPasswordBlur} />
                {eyeButton}
              </div>
            </div>
            <div className="login-field">
              <label htmlFor="new-repeat">Password again</label>
              <div className="login-box">
                <input id="new-repeat" name="repeat" type={showPassword ? "text" : "password"} required minLength={MIN_PASSWORD_LENGTH} maxLength={72} autoComplete="new-password" placeholder="Same as above" onFocus={onPasswordFocus} onBlur={onPasswordBlur} />
              </div>
            </div>
            <button className="login-go" type="submit" disabled={creating}>{creating ? "CREATING…" : "START LEVELING!"}</button>
            {signUpState?.error ? <p className="notice error" role="alert">{signUpState.error}</p> : null}
            {signUpState?.sent ? <p className="notice success" role="status">{signUpState.sent}</p> : null}
            <p className="faint">Your records are yours alone: nobody else who signs up can see them.</p>
          </form>
        ) : null}
        {mode === "up" && signUpState?.sent ? (
          <form action={confirmAction} className="stack-sm">
            <input type="hidden" name="email" value={email} />
            <div className="login-field">
              <label htmlFor="signup-code">Code from the email</label>
              <div className="login-box">
                <input id="signup-code" name="code" required inputMode="numeric" autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} placeholder="123456" />
              </div>
            </div>
            <button className="button" type="submit" disabled={confirming}>{confirming ? "Checking…" : "Confirm and start"}</button>
            {confirmState ? <p className="notice error" role="alert">{confirmState.error}</p> : null}
          </form>
        ) : null}
        {mode === "in" ? (
          <>
        <form action={passwordAction} onSubmit={onSubmit} className="stack-sm">
          <div className="login-field">
            <label htmlFor="email">Email</label>
            <div className="login-box">
              <input id="email" name="email" type="email" required autoComplete="username" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} />
            </div>
          </div>
          <div className="login-field">
            <label htmlFor="password">Password</label>
            <div className="login-box">
              <input id="password" name="password" type={showPassword ? "text" : "password"} required autoComplete="current-password" placeholder="Your password" onFocus={onPasswordFocus} onBlur={onPasswordBlur} />
              {eyeButton}
            </div>
          </div>
          <button className="login-go" type="submit" disabled={signingIn}>{signingIn ? "SIGNING IN…" : "LET'S GO!"}</button>
          {passwordState ? <p className="notice error" role="alert">{passwordState.error}</p> : null}
        </form>

        <details className="utility login-forgot">
          <summary>Forgot your password? Email me a code</summary>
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
          </>
        ) : null}
      </section>

      {entrance ? (
        <div key={entrance} className="login-entrance" aria-hidden="true">
          <span className="login-flash" />
          <span className="login-wipe" />
          <span className="login-boom">LET&apos;S GO!</span>
        </div>
      ) : null}
    </main>
  );
}
