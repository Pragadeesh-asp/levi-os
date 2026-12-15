import type { Metadata } from "next";
import Link from "next/link";
import { faceFor, Levi } from "@/components/Levi";
import { ConfigurationNotice, Panel, SignedOutState } from "@/components/ui";
import { feelWord } from "@/lib/chat/talk-words";
import { addDays, parseDateString, startOfWeek } from "@/lib/dates";
import { averageSleep, movedWords, notice, shortTime, sumDays } from "@/lib/me";
import { getCheckIns } from "@/lib/me-queries";
import { rupees } from "@/lib/money";
import { getSessionContext, isSupabaseConfigured } from "@/lib/queries";

export const metadata: Metadata = { title: "Me · LEVI Leveling" };

const longDay = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** The last four weeks of check-ins: a face for every day, and what they have in common. */
export default async function MePage() {
  if (!isSupabaseConfigured()) return <ConfigurationNotice />;
  const session = await getSessionContext();
  if (!session) return <SignedOutState module="Me" />;
  const { today } = session;
  const from = addDays(startOfWeek(today), -21);
  const [rows, money] = await Promise.all([
    getCheckIns(session, from, today),
    session.supabase.from("money_entries").select("amount_minor").gte("entry_date", from).lte("entry_date", today).eq("kind", "expense"),
  ]);
  if (money.error) throw new Error(`Could not read your spending: ${money.error.message}`);
  const spent = (money.data ?? []).reduce((sum, row) => sum + row.amount_minor, 0);
  const days = sumDays(from, today, rows);
  const felt = days.filter((d) => d.mood !== null);
  const recent = days.slice(-7).filter((d) => d.mood !== null);
  const hard = recent.filter((d) => (d.mood ?? 0) <= -2).length >= 3;
  const lines = notice(days);
  const sleep = averageSleep(days);
  const moving = days.filter((d) => d.didMove);
  const total = moving.reduce((sum, d) => ({ meters: sum.meters + d.meters, steps: sum.steps + d.steps, moved: sum.moved + d.moved }), { meters: 0, steps: 0, moved: 0 });
  const mood = recent.length ? recent.reduce((sum, d) => sum + (d.mood ?? 0), 0) / recent.length : null;

  return (
    <div className="calm">
      <header className="calm-head">
        <Levi mood={mood === null ? "hi" : faceFor(mood)} motion="bob" size={84} />
        <div>
          <p>The last four weeks</p>
          <h1>{mood === null ? "This is where you'll see yourself" : `Your week felt ${feelWord(mood).toLowerCase()}`}</h1>
        </div>
      </header>

      <Panel>
        <h2 className="sr-only">How each day felt</h2>
        <div className="month" aria-hidden="true">
          {["M", "T", "W", "T", "F", "S", "S"].map((name, i) => <span key={i} className="month-name">{name}</span>)}
        </div>
        <ol className="month">
          {days.map((d) => {
            const label = `${longDay.format(parseDateString(d.day))}: ${d.mood === null ? "nothing told" : feelWord(d.mood).toLowerCase()}`;
            return (
              <li key={d.day} title={label} data-today={d.day === today || undefined}>
                <span className="sr-only">{label}</span>
                {d.mood === null ? <i aria-hidden="true">{Number(d.day.slice(8))}</i> : <Levi mood={faceFor(d.mood)} motion="still" />}
              </li>
            );
          })}
        </ol>
      </Panel>

      {sleep !== null || moving.length || spent ? (
        <Panel>
          <dl className="facts">
            {sleep !== null ? <div><dt>Sleep</dt><dd>{shortTime(sleep)} <small>a night</small></dd></div> : null}
            {moving.length ? <div><dt>Moved</dt><dd>{movedWords(total) === "Yes" ? `${moving.length} day${moving.length === 1 ? "" : "s"}` : movedWords(total)}</dd></div> : null}
            {spent ? <div><dt>Spent</dt><dd>{rupees(spent)}</dd></div> : null}
          </dl>
        </Panel>
      ) : null}

      <section className="calm-notes">
        <h2>What I noticed</h2>
        {hard ? <p>You&apos;ve had some hard days lately. Rest is allowed, and a person you trust can help.</p> : null}
        {lines.map((line) => <p key={line}>{line}</p>)}
        {lines.length || hard ? null : (
          <p>{felt.length < 6 ? "Tell me how you feel for about a week, and I'll tell you what your good days have in common." : "Nothing stands out yet. Your days have been quite alike."}</p>
        )}
      </section>

      <Link className="button secondary calm-link" href="/home">Tell Levi how you feel</Link>
    </div>
  );
}
