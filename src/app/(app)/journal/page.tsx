import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton } from "@/components/ActionForm";
import { JournalForm } from "@/components/JournalForm";
import { ConfigurationNotice, EmptyState, PageHeader, Panel, SignedOutState } from "@/components/ui";
import { addDays, eachDate, isValidDateString } from "@/lib/dates";
import { moodByHabit, MOODS, onThisDay } from "@/lib/growth";
import { getJournalDays, getJournalEntries, getMoods, type JournalEntry } from "@/lib/growth-queries";
import { getHabitLogsBetween, getHabitSummaries, getSessionContext, isSupabaseConfigured } from "@/lib/queries";
import { deleteJournal } from "./actions";

export const metadata: Metadata = { title: "Journal · LEVI Leveling" };

const PAGE_SIZE = 20;
const MOOD_DAYS = 30;
const PATTERN_DAYS = 90;

function longDay(date: string): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

function EntryText({ entry }: { entry: JournalEntry }) {
  const mood = MOODS.find((option) => option.value === entry.mood);
  return (
    <div className="stack-sm journal-text">
      {mood ? (
        <p>
          <span aria-hidden="true">{mood.face}</span> {mood.label}
        </p>
      ) : null}
      {entry.grateful ? (
        <p>
          <strong>Grateful for:</strong> {entry.grateful}
        </p>
      ) : null}
      {entry.learned ? (
        <p>
          <strong>Learned:</strong> {entry.learned}
        </p>
      ) : null}
      {entry.body ? <p>{entry.body}</p> : null}
    </div>
  );
}

export default async function JournalPage({ searchParams }: { searchParams: Promise<{ day?: string | string[]; before?: string | string[] }> }) {
  if (!isSupabaseConfigured()) return <ConfigurationNotice />;
  const session = await getSessionContext();
  if (!session) return <SignedOutState module="Journal" />;
  const { supabase, today } = session;
  const params = await searchParams;
  const pick = (value: string | string[] | undefined) => (typeof value === "string" && isValidDateString(value) && value <= today && value >= "2000-01-01" ? value : null);
  const day = pick(params.day) ?? today;
  const before = pick(params.before);

  const moodFrom = addDays(today, 1 - MOOD_DAYS);
  const patternFrom = addDays(today, 1 - PATTERN_DAYS);
  const [thatDay, entries, memories, moods, habits, logs] = await Promise.all([
    getJournalDays(supabase, [day]),
    getJournalEntries(supabase, before ? addDays(before, -1) : today, PAGE_SIZE + 1),
    getJournalDays(supabase, onThisDay(today)),
    getMoods(supabase, patternFrom, today),
    getHabitSummaries(supabase, today),
    getHabitLogsBetween(supabase, patternFrom, today),
  ]);
  const entry = thatDay[0] ?? null;
  const shown = entries.slice(0, PAGE_SIZE);
  const recentMoods = eachDate(moodFrom, today).map((date) => ({ date, mood: moods.get(date) ?? null }));
  const rated = recentMoods.filter((row) => row.mood !== null);
  const links = moodByHabit(moods, habits.map((habit) => ({ id: habit.habit_id, name: habit.name })), logs);

  return (
    <div className="stack" style={{ gap: 18 }}>
      <PageHeader eyebrow="Journal" title="One minute, once a day" description="Private to you. The AI never reads it, and you can delete any entry." />
      <div className="grid-wide">
        <div className="stack" style={{ gap: 18 }}>
          <Panel>
            <div className="stack-sm">
              <div className="row-between">
                <h2>{day === today ? "Today" : longDay(day)}</h2>
                {day !== today ? (
                  <Link className="button ghost tiny" href="/journal">
                    Back to today
                  </Link>
                ) : null}
              </div>
              <JournalForm key={day} date={day} entry={entry} />
              {entry ? (
                <details className="utility">
                  <summary>Delete this entry</summary>
                  <ActionButton action={deleteJournal} label="Delete it for good" fields={{ entryDate: day }} variant="danger" pendingLabel="Deleting…" />
                </details>
              ) : null}
              <form method="get" action="/journal" className="row" style={{ alignItems: "flex-end" }}>
                <div className="field" style={{ flex: "1 1 160px" }}>
                  <label htmlFor="journal-day">Write about another day</label>
                  <input id="journal-day" type="date" name="day" max={today} defaultValue={addDays(today, -1)} required />
                </div>
                <button className="button secondary" type="submit">
                  Open
                </button>
              </form>
            </div>
          </Panel>

          <Panel>
            <h2>{before ? `Before ${before}` : "Recent days"}</h2>
            {shown.length === 0 ? (
              <div style={{ marginTop: 12 }}>
                <EmptyState title="Nothing written yet" description="Your first entry earns 10 XP. So does every day after it." />
              </div>
            ) : (
              <div className="items">
                {shown.map((row) => (
                  <article className="item" key={row.id}>
                    <div className="row-between">
                      <h3>{longDay(row.entry_date)}</h3>
                      <Link className="faint" href={`/journal?day=${row.entry_date}`}>
                        Edit
                      </Link>
                    </div>
                    <EntryText entry={row} />
                  </article>
                ))}
              </div>
            )}
            <div className="row">
              {entries.length > PAGE_SIZE ? (
                <Link className="button secondary tiny" href={`/journal?before=${shown[shown.length - 1].entry_date}`}>
                  Older
                </Link>
              ) : null}
              {before ? (
                <Link className="button ghost tiny" href="/journal">
                  Newest
                </Link>
              ) : null}
            </div>
          </Panel>
        </div>

        <div className="stack" style={{ gap: 18 }}>
          {memories.length ? (
            <Panel>
              <h2>On this day</h2>
              <div className="items">
                {memories.map((row) => (
                  <article className="item" key={row.id}>
                    <h3>{longDay(row.entry_date)}</h3>
                    <EntryText entry={row} />
                  </article>
                ))}
              </div>
            </Panel>
          ) : null}
          <Panel>
            <div className="stack-sm">
              <h2>Mood, last {MOOD_DAYS} days</h2>
              {rated.length === 0 ? (
                <p className="muted">Pick a mood and your days show up here.</p>
              ) : (
                <>
                  <ol className="trend" aria-label={`Mood for the ${MOOD_DAYS} days ending ${today}`} style={{ gap: 2 }}>
                    {recentMoods.map(({ date, mood }) => {
                      const label = MOODS.find((option) => option.value === mood)?.label ?? "no mood";
                      return (
                        <li key={date} className={mood ? "positive" : "zero"} style={{ height: `${(mood ?? 0) * 20}%` }} title={`${date}: ${label}`}>
                          <span className="sr-only">
                            {date}: {label}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                  <p className="faint">
                    {rated.length} day{rated.length === 1 ? "" : "s"} rated. Taller is better.
                  </p>
                </>
              )}
            </div>
          </Panel>
          <Panel>
            <div className="stack-sm">
              <h2>Mood and habits</h2>
              {links.length === 0 ? (
                <p className="muted">Once there are enough days to compare, this shows which habits go with your better days.</p>
              ) : (
                <>
                  {links.map((link) => (
                    <p key={link.name}>
                      On days with <strong>{link.name}</strong>, your mood is {link.withHabit.toFixed(1)} out of 5. Other days it is {link.without.toFixed(1)}.
                    </p>
                  ))}
                  <p className="faint">From the last {PATTERN_DAYS} days. It shows what goes together, not what causes it.</p>
                </>
              )}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
