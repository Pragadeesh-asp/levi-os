import type { Metadata } from "next";
import { ActionForm } from "@/components/ActionForm";
import { DeviceConnections } from "@/components/DeviceConnections";
import { InstallPanel } from "@/components/Install";
import { Reminders } from "@/components/Reminders";
import { ConfigurationNotice, Field, PageHeader, Panel, SignedOutState } from "@/components/ui";
import { getSessionContext, isSupabaseConfigured } from "@/lib/queries";
import { aiSetupHint, isAiConfigured } from "@/lib/ai/client";
import { getAiPreferences } from "@/lib/ai/context";
import { saveAiPreferences } from "../side-quests/actions";
import { MIN_PASSWORD_LENGTH } from "@/lib/sign-in";
import { loadTalkSettings } from "@/lib/chat/talk";
import { toTime } from "@/lib/chat/talk-words";
import { STYLES, TEASES, type Style } from "@/lib/chat/voice";
import { saveDisplayName, savePassword, saveTalkSettings, saveTimeZone } from "./actions";

export const metadata: Metadata = { title: "Settings · LEVI Leveling" };

/** A short, common list for the datalist; the server validates against the full tz database. */
const COMMON_TIME_ZONES = [
  "UTC",
  "Europe/London",
  "Europe/Dublin",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Madrid",
  "Europe/Rome",
  "Europe/Amsterdam",
  "Europe/Stockholm",
  "Europe/Warsaw",
  "Europe/Kyiv",
  "Europe/Moscow",
  "Africa/Lagos",
  "Africa/Nairobi",
  "Africa/Cairo",
  "Africa/Johannesburg",
  "Asia/Kolkata",
  "Asia/Karachi",
  "Asia/Dhaka",
  "Asia/Dubai",
  "Asia/Riyadh",
  "Asia/Singapore",
  "Asia/Hong_Kong",
  "Asia/Shanghai",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Australia/Perth",
  "Australia/Sydney",
  "Pacific/Auckland",
  "America/Sao_Paulo",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Toronto",
  "America/Mexico_City",
];

export default async function SettingsPage() {
  if (!isSupabaseConfigured()) return <ConfigurationNotice />;
  const session = await getSessionContext();
  if (!session) return <SignedOutState module="Settings" />;
  const { displayName, timeZone, today } = session;
  const prefs = await getAiPreferences(session);
  const aiReady = isAiConfigured();
  const talk = (await loadTalkSettings(session))?.settings;
  const { data: connections, error: connectionsError } = await session.supabase
    .from("device_connections")
    .select("id, label, created_at, last_used_at")
    .is("revoked_at", null)
    .order("created_at", { ascending: false });
  if (connectionsError) throw new Error(`Could not load connected devices: ${connectionsError.message}`);

  return (
    <div className="stack" style={{ gap: 18 }}>
      <PageHeader
        eyebrow="Settings"
        title="Your account, your calendar"
        description="Everything in LEVI Leveling is scoped to you and measured in your own local days."
      />

      <Panel>
        <div className="stack-sm">
          <p className="eyebrow">Identity</p>
          <h2>Display name</h2>
          <p className="muted">Used only to greet you. Leave it blank to stay anonymous on your own screens.</p>
          <ActionForm action={saveDisplayName} submitLabel="Save name" resetOnSuccess={false}>
            <Field label="Display name" htmlFor="display-name" hint="Up to 80 characters.">
              <input id="display-name" name="displayName" defaultValue={displayName ?? ""} maxLength={80} placeholder="Your name" />
            </Field>
          </ActionForm>
        </div>
      </Panel>

      <Panel>
        <div className="stack-sm">
          <p className="eyebrow">Time zone</p>
          <h2>Which day is “today”?</h2>
          <p className="muted">
            Missions, habit logs and streaks are all anchored to a local calendar date. Getting this right is what
            stops a streak breaking at the wrong midnight.
          </p>
          <div className="row">
            <span className="badge">current: {timeZone}</span>
            <span className="badge">today: {today}</span>
          </div>
          <ActionForm action={saveTimeZone} submitLabel="Save time zone" resetOnSuccess={false}>
            <Field label="IANA time zone" htmlFor="time-zone" hint="Validated against the database's own tz database, so a typo is rejected rather than silently shifting your days.">
              <input id="time-zone" name="timeZone" defaultValue={timeZone} list="tz-options" required maxLength={64} placeholder="Europe/London" />
            </Field>
            <datalist id="tz-options">
              {COMMON_TIME_ZONES.map((zone) => (
                <option value={zone} key={zone} />
              ))}
            </datalist>
          </ActionForm>
        </div>
      </Panel>

      {talk ? (
        <Panel>
          <div className="stack-sm" id="levi">
            <p className="eyebrow">Levi</p>
            <h2>How should Levi talk to you?</h2>
            <p className="muted">Teasing is never about your body, looks, family, faith, health or money trouble, and it stops when you feel bad.</p>
            <ActionForm action={saveTalkSettings} submitLabel="Save how Levi talks" resetOnSuccess={false}>
              <fieldset className="talk-styles">
                <legend>Way of talking</legend>
                {(Object.keys(STYLES) as Style[]).map((style) => (
                  <label key={style}>
                    <input type="radio" name="style" value={style} defaultChecked={talk.style === style} />
                    <span><b>{STYLES[style].name}</b>: {STYLES[style].example}</span>
                  </label>
                ))}
              </fieldset>
              <div className="field-row">
                <Field label="Teasing" htmlFor="talk-tease">
                  <select id="talk-tease" name="tease" defaultValue={String(talk.tease)}>
                    {TEASES.map((label, i) => <option key={label} value={i}>{label}</option>)}
                  </select>
                </Field>
                <Field label="English" htmlFor="talk-simple">
                  <select id="talk-simple" name="simple" defaultValue={talk.simple ? "yes" : "no"}>
                    <option value="no">Normal English</option>
                    <option value="yes">Simple words</option>
                  </select>
                </Field>
                <Field label="I usually sleep at" htmlFor="talk-bed">
                  <input id="talk-bed" name="bed" type="time" defaultValue={toTime(talk.bed)} required />
                </Field>
                <Field label="I usually wake up at" htmlFor="talk-wake">
                  <input id="talk-wake" name="wake" type="time" defaultValue={toTime(talk.wake)} required />
                </Field>
              </div>
              <label className="row" style={{ gap: 8 }}>
                <input type="checkbox" name="ai" defaultChecked={talk.ai} />
                AI help in the chat
              </label>
              <p className="muted">
                When this is on, messages Levi can&apos;t understand by itself and receipt photos go to an AI company, with your name, level and the names of your missions, habits, subjects and spending categories. Your saved mood, sleep, money and journal are not sent.
              </p>
            </ActionForm>
          </div>
        </Panel>
      ) : null}

      <Panel>
        <div className="stack-sm" id="ai">
          <p className="eyebrow">AI coach</p>
          <h2>What are you into?</h2>
          <p className="muted">
            Side quests and day plans are chosen from these, plus your quests, missions, habits and the last 14 days.
            {aiReady ? " AI is connected." : ` AI is not connected yet. ${aiSetupHint()}`}
          </p>
          <ActionForm action={saveAiPreferences} submitLabel="Save AI preferences" resetOnSuccess={false}>
            <Field label="Interests" htmlFor="ai-interests" hint="Comma-separated, up to 20 (e.g. rust, piano, running, sci-fi books).">
              <input id="ai-interests" name="interests" defaultValue={prefs?.interests.join(", ") ?? ""} maxLength={900} placeholder="rust, piano, running" />
            </Field>
            <Field label="About you" htmlFor="ai-about" hint="Optional, up to 1,000 characters: goals, constraints, what motivates you.">
              <textarea id="ai-about" name="about" rows={3} maxLength={1000} defaultValue={prefs?.about ?? ""} />
            </Field>
            <Field label="Side quests per day" htmlFor="ai-count" hint="1 to 5.">
              <input id="ai-count" name="dailyCount" type="number" min={1} max={5} defaultValue={prefs?.daily_side_quest_count ?? 3} />
            </Field>
            <label className="row" style={{ gap: 8 }}>
              <input type="checkbox" name="autoSideQuests" defaultChecked={prefs?.auto_side_quests ?? true} />
              Offer side quests automatically when I open Today
            </label>
          </ActionForm>
        </div>
      </Panel>

      <Reminders />

      <Panel>
        <div className="stack-sm" id="devices">
          <p className="eyebrow">Your devices</p>
          <h2>Install it on your phone, tablet and computers</h2>
          <InstallPanel />
        </div>
      </Panel>

      <Panel>
        <div className="stack-sm" id="password">
          <p className="eyebrow">Sign-in</p>
          <h2>Set a password</h2>
          <p className="muted">
            This is how you sign in on every device. Setting it again replaces the old one, and you don&apos;t need the
            old one to do it. Devices that are signed in stay signed in.
          </p>
          <ActionForm action={savePassword} submitLabel="Save password">
            <div className="field-row">
              <Field label="New password" htmlFor="new-password" hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}>
                <input id="new-password" name="password" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} />
              </Field>
              <Field label="Repeat it" htmlFor="repeat-password">
                <input id="repeat-password" name="repeated" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} />
              </Field>
            </div>
          </ActionForm>
        </div>
      </Panel>

      <Panel>
        <div className="row-between">
          <div className="stack-sm">
            <p className="eyebrow">Your data</p>
            <h2>Download a copy</h2>
            <p className="muted">One file with every quest, mission, habit, focus session and XP record you saved.</p>
          </div>
          <a className="button secondary" href="/settings/export" download>
            Download
          </a>
        </div>
      </Panel>

      <Panel>
        <div className="stack-sm">
          <p className="eyebrow">Connected apps</p>
          <h2>Today in Command Center</h2>
          <p className="muted">
            Shows today&apos;s missions, habits, side quests and level next to your work tasks. Read-only: Command Center
            never gets your sign-in and cannot change anything.
          </p>
          <DeviceConnections connections={connections ?? []} timeZone={timeZone} />
        </div>
      </Panel>

      <Panel>
        <div className="stack-sm">
          <p className="eyebrow">How the numbers work</p>
          <h2>Nothing here is decorative</h2>
          <ul className="muted" style={{ margin: 0, paddingLeft: "1.1rem" }}>
            <li>XP is an append-only ledger. A correction adds an adjustment row; an award is never rewritten.</li>
            <li>Levels come from one formula, implemented identically in TypeScript and in Postgres.</li>
            <li>Completing a mission, logging a habit or closing a subquest restores or removes XP instead of ever double-counting it.</li>
            <li>Dashboards render your real saved records — empty screens stay empty rather than showing sample data.</li>
          </ul>
        </div>
      </Panel>

      <Panel>
        <div className="row-between">
          <div className="stack-sm">
            <p className="eyebrow">Session</p>
            <h2>Sign out</h2>
            <p className="muted">Ends this session on this device. Your records stay untouched.</p>
          </div>
          <form action="/auth/signout" method="post">
            <button className="button secondary" type="submit">
              Sign out
            </button>
          </form>
        </div>
      </Panel>
    </div>
  );
}
