# LEVI Leveling

Your day, your habits, your money and your mood in one calm place, with Levi to talk to. It works in a browser, as a Windows app and as an Android app, and shows the same data everywhere.

## Get it

| Where | How |
| --- | --- |
| **Windows 10 or 11** | Download `LEVI-Leveling-0.3.0-Windows-x64-Setup.exe` from the [latest release](https://github.com/Pragadeesh-asp/levi-os/releases/latest) and run it |
| **Android 8 or newer** | Download `LEVI-Leveling-0.3.0-Android.apk` from the [same page](https://github.com/Pragadeesh-asp/levi-os/releases/latest) on your phone and open it |
| **Any browser** | Open [levi-levelling.vercel.app](https://levi-levelling.vercel.app) |
| **iPhone, iPad, Mac, Linux** | Open the website, then add it to the Home Screen or Dock |

The Windows file is not code-signed, so SmartScreen may warn about an unknown publisher. Android asks once whether your browser may install apps. Compare the file with `SHA256SUMS.txt` if you want to be sure. [More about the apps](docs/APPS.md).

The website is one person's own copy, so only its owner can sign in there. To use LEVI Leveling yourself, [set up your own copy](#your-own-copy).

## What it does

- **Home:** talk to Levi. Type "coffee 80" or "read 20 pages" and it is saved. A short check-in in the morning and at night, and you choose how Levi talks to you.
- **My day:** the few things that matter today, and nothing else.
- **Me:** what you are good at, what is hard right now, and how you are doing.
- **More, when you want it:** missions, habits, quests, focus sessions, places, journal, learning, money, and lists of things to buy, watch and read.
- **Reminders:** one in the morning and one at night, in the Android app. Both are off until you turn them on.

Every number comes from something you saved. XP is a list that is only added to, and levels and streaks are counted from it.

## Privacy

Your records are kept in your own Supabase database, and only you can read them. Journal, mood and money are never shared with other apps. If you add an AI service, Levi's suggestions use it; what is sent is listed in [docs/ONLINE.md](docs/ONLINE.md). There are no statistics and no ads.

## Your own copy

1. Copy `.env.example` to `.env.local` and fill in your Supabase address and its **publishable** key. Never use a service-role key.
2. Apply the files in `supabase/migrations/` to an empty Supabase project, in the order of their names.
3. Put your own account in `OWNER_ID` in `src/lib/sign-in.ts`, or your email in `LEVI_OWNER_EMAIL`.
4. Run `npm install`, then `npm run dev`. To put it online, see [docs/ONLINE.md](docs/ONLINE.md).

## Check a change

GitHub runs the same five checks for every change:

```bash
npm run lint
npm run typecheck
npm test
npm run db:test   # needs Docker: builds the database from nothing and tests its rules
npm run build
```

The Windows and Android apps are in [`apps/`](apps). GitHub builds both, installs them on a fresh computer and a fresh phone, and checks that they work.

## Read more

- [The apps](docs/APPS.md)
- [Putting it online and signing in](docs/ONLINE.md)
- [How it is built](docs/ARCHITECTURE.md)
- [Status of each feature](docs/FEATURE_STATUS.md)

The project was first called LEVI OS, so the repository and the database still use `levi-os`.
