# LEVI Leveling on every device

One installable web app serves Windows, macOS, Linux, Android, iOS and iPadOS. It has to be
online for phones and tablets to reach it. The PC launcher keeps working as before, and both
copies use the same database, so they show the same data.

## Hosting settings (Vercel project → Settings → Environment Variables)

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | same as `.env.local` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | same as `.env.local` (the publishable key only) |
| `LEVI_OWNER_EMAIL` | optional: extra people who may sign in, by email. The owner is built in (`OWNER_ID` in `src/lib/sign-in.ts`) |
| `FREELLMAPI_API_KEY`, `FREELLMAPI_BASE_URL`, `FREELLMAPI_MODEL` | optional: any OpenAI-compatible online AI service. FreeLLMAPI on the PC cannot be reached from the internet |

`scripts/copy-hosting-settings.ps1` copies the first three to the clipboard; Vercel's first Key box accepts
the whole paste. `vercel.json` runs the app in Mumbai, next to the database. LEVI Leveling has its own Supabase project since 2026-12-15 (`scripts/deploy/move-database.ps1`).

AI suggestions send your interests, quests, missions, habits and recent days to that service.

## Supabase settings (Authentication)

1. **URL Configuration:** add `https://levi-levelling.vercel.app/auth/callback` to the redirect URLs, and keep
   `http://localhost:3000/auth/callback` for the PC.
2. **Sign In / Providers:** turn off "Allow new users to sign up" once your own account exists.
   another app does not use Supabase Auth, so this does not affect it.
3. Optional, **Email Templates → Magic Link:** "Forgot your password?" asks for a code. With the
   standard email you paste its link instead; this makes it show a code. Subject
   `Your LEVI Leveling code: {{ .Token }}`, body:

   ```html
   <h2>Your sign-in code</h2>
   <p style="font-size:32px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p>
   <p>Type it into LEVI Leveling. If you did not ask for it, ignore this email.</p>
   ```

   No link on purpose: a link and its code share one use, and mail scanners open links.

## Signing in

Email and password, the same on every device and in the installed app.

Forgotten password:
1. On a device that is still signed in: Settings → Set a password. The old one is not needed.
2. Otherwise: "Forgot your password?" on the sign-in page emails a one-time code (or a link to paste),
   then opens the new-password form. Supabase's built-in mail service sends about two emails an hour.

## What is stored on a device

The sign-in session, the app's static files as the browser caches them, and the offline page. The
service worker (`public/sw.js`) never stores pages or records, so the app needs a connection.

## Backups

Settings → Your data → Download gives one JSON file of your own records. It is a copy to keep, not
a full database backup: it has no import, and it does not cover another app.
