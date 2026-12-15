import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton } from "@/components/ActionForm";
import { faceFor, Levi } from "@/components/Levi";
import { ConfigurationNotice, Panel, SignedOutState } from "@/components/ui";
import { feelWord } from "@/lib/chat/talk-words";
import { parseDateString } from "@/lib/dates";
import { isScheduledOn, scheduleFromWeekdays } from "@/lib/habits";
import { movedWords, shortTime, sumDay } from "@/lib/me";
import { getCheckIns } from "@/lib/me-queries";
import { rupees } from "@/lib/money";
import { getHabitLogsBetween, getHabitSummaries, getMissionsForDate, getSessionContext, isSupabaseConfigured } from "@/lib/queries";
import { setMissionStatus } from "../missions/actions";

export const metadata: Metadata = { title: "My day · LEVI Leveling" };

const longDay = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const RESTFUL = ["", "Not restful", "Okay rest", "Good rest"];
const list = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

/** Today on one calm page: how you are, your main thing, and only what you have told. */
export default async function MyDayPage() {
  if (!isSupabaseConfigured()) return <ConfigurationNotice />;
  const session = await getSessionContext();
  if (!session) return <SignedOutState module="My day" />;
  const { supabase, today, displayName } = session;
  const [told, missions, habits, logs, money] = await Promise.all([
    getCheckIns(session, today, today),
    getMissionsForDate(supabase, today),
    getHabitSummaries(supabase, today),
    getHabitLogsBetween(supabase, today, today),
    supabase.from("money_entries").select("amount_minor").eq("entry_date", today).eq("kind", "expense"),
  ]);
  if (money.error) throw new Error(`Could not read today's spending: ${money.error.message}`);

  const day = sumDay(today, told);
  const open = missions.filter((m) => m.status === "planned" || m.status === "active");
  const chosen = told.find((t) => t.kind === "goal")?.mission_id;
  const goal = missions.find((m) => m.id === chosen) ?? open[0] ?? null;
  const goalDone = goal?.status === "completed";
  const logged = new Set(logs.filter((l) => l.completed).map((l) => l.habit_id));
  const due = habits.filter((h) => isScheduledOn(scheduleFromWeekdays(h.schedule_weekdays), today));
  const habitsDone = due.filter((h) => logged.has(h.habit_id)).length;
  const missionsDone = missions.filter((m) => m.status === "completed").length;
  const spent = (money.data ?? []).reduce((sum, row) => sum + row.amount_minor, 0);

  const facts = [
    day.slept !== null && { name: "Sleep", value: shortTime(day.slept), more: day.restful ? RESTFUL[day.restful] : "", href: "/me" as const },
    day.didMove && { name: "Moved", value: movedWords(day), more: "", href: "/me" as const },
    spent > 0 && { name: "Spent", value: rupees(spent), more: "", href: "/money" as const },
    missions.length > 0 && { name: "Missions", value: `${missionsDone} of ${missions.length}`, more: "done", href: "/missions" as const },
    due.length > 0 && { name: "Habits", value: `${habitsDone} of ${due.length}`, more: "done", href: "/habits" as const },
  ].filter((fact) => fact !== false);
  const missing = [day.slept === null && "sleep", day.mood === null && "feelings", !day.didMove && "movement"].filter((word) => word !== false);

  return (
    <div className="calm">
      <header className="calm-head">
        <Levi mood={day.mood === null ? "hi" : faceFor(day.mood)} motion="bob" size={84} />
        <div>
          <p>{longDay.format(parseDateString(today))}</p>
          <h1>{day.mood === null ? `How is your day${displayName ? `, ${displayName}` : ""}?` : `You feel ${feelWord(day.mood).toLowerCase()} today`}</h1>
        </div>
      </header>

      <Panel className="calm-goal">
        <p>{goalDone ? "Done. That was the main thing." : "Your main thing today"}</p>
        <h2 data-done={goalDone || undefined}>{goal ? goal.title : "Nothing chosen yet"}</h2>
        {goal && !goalDone && goal.status !== "skipped" ? (
          <ActionButton action={setMissionStatus} label="Done" pendingLabel="Saving…" effect="impact" fields={{ missionId: goal.id, status: "completed", outcome: goal.outcome ?? "" }} />
        ) : null}
        {goal ? null : <Link className="button secondary tiny" href="/missions">Choose one</Link>}
      </Panel>

      {facts.length || day.things.length ? (
        <Panel>
          <dl className="facts">
            {facts.map((fact) => (
              <div key={fact.name}>
                <dt>{fact.name}</dt>
                <dd><Link href={fact.href}>{fact.value}</Link> {fact.more ? <small>{fact.more}</small> : null}</dd>
              </div>
            ))}
            {day.things.length ? <div><dt>Also did</dt><dd className="facts-words">{day.things.slice(-3).join(", ")}</dd></div> : null}
          </dl>
        </Panel>
      ) : null}

      {missing.length ? (
        <p className="calm-more">Nothing about your {list(missing)} yet. <Link href="/home">Tell Levi</Link></p>
      ) : null}
      <p className="calm-more"><Link href="/dashboard/details">See all the numbers</Link></p>
    </div>
  );
}
