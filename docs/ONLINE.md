# LEVI Leveling on every device

One installable web app serves Windows, macOS, Linux, Android, iOS and iPadOS. It has to be
online for phones and tablets to reach it. The PC launcher keeps working as before, and both
copies use the same database, so they show the same data.

## Hosting settings (Vercel project → Settings → Environment Variables)

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | same as `.env.local` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | same as `.env.local` (the publishable key only) |
| `LEVI_OWNER_EMAIL` | the email you sign in with. Without it nobody can use the online copy |
| `FREELLMAPI_API_KEY`, `FREELLMAPI_BASE_URL`, `FREELLMAPI_MODEL` | optional: any OpenAI-compatible online AI service. FreeLLMAPI on the PC cannot be reached from the internet |

`scripts/copy-hosting-settings.ps1` copies the first three to the clipboard; Vercel's first Key box accepts
the whole paste. `vercel.json` runs the app in Sydney, next to the database.

AI suggestions send your interests, quests, missions, habits and recent days to that service.

## Supabase settings (Authentication)

1. **URL Configuration:** add `https://levi-levelling.vercel.app/auth/callback` to the redirect URLs, and keep
   `http://localhost:3000/auth/callback` for the PC.
2. **Sign In / Providers:** turn off "Allow new users to sign up" once your own account exists.
   Sunshine Home does not use Supabase Auth, so this does not affect it.
3. Optional, **Email Templates → Magic Link:** add `{{ .Token }}` so the email also shows a code to type.

## Signing in on each device

- **Browser:** email link, or password.
- **Installed on iPhone or iPad:** password, or copy the link from the email and paste it into the
  app. Email links open in Safari, whose sign-in the installed app cannot see.
- Set the password in Settings after the first sign-in. Supabase's built-in mail service sends only
  a few emails an hour, so a password is the quick way to set up several devices.

## What is stored on a device

The sign-in session, the app's static files as the browser caches them, and the offline page. The
service worker (`public/sw.js`) never stores pages or records, so the app needs a connection.

## Backups

Settings → Your data → Download gives one JSON file of your own records. It is a copy to keep, not
a full database backup: it has no import, and it does not cover Sunshine Home.
