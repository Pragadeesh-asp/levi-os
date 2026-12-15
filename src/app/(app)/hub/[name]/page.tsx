import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Levi } from "@/components/Levi";
import { QuickSpend } from "@/components/QuickSpend";
import { ConfigurationNotice, SignedOutState } from "@/components/ui";
import { getSideQuests } from "@/lib/ai/context";
import { addDays } from "@/lib/dates";
import { formatMinutes } from "@/lib/growth";
import { getJournalDays, getPlaces } from "@/lib/growth-queries";
import { isScheduledOn, scheduleFromWeekdays } from "@/lib/habits";
import { rupees, spentBy } from "@/lib/money";
import { getMoneyTotals, getOpenListItems, getSavingsGoals, getSpendButtons } from "@/lib/money-queries";
import {
  getAnalyticsRange,
  getFocusSummary,
  getHabitLogsBetween,
  getHabitSummaries,
  getMissionsForDate,
  getQuestOverview,
  getSessionContext,
  isSupabaseConfigured,
  type SessionContext,
} from "@/lib/queries";
import { addEntry } from "../../money/actions";
import { GROUPS, hubFor, ICONS, SECTIONS, type HubKey } from "@/lib/sections";
import { sumDays } from "@/lib/analytics";

interface Tile {
  href: string;
  title: string;
  icon: string;
  /** What is waiting there, in a few words. */
  status: string;
  badge?: number;
}

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }): Promise<Metadata> {
  const hub = hubFor((await params).name);
  return { title: `${hub?.name ?? "Hub"} · LEVI Leveling` };
}

export function generateStaticParams() {
  return GROUPS.map((group) => ({ name: group.key }));
}

/** Runs one status lookup; a failure shows the plain blurb instead of breaking the page. */
async function safe<T>(work: Promise<T>, fallback: T): Promise<T> {
  try {
    return await work;
  } catch {
    return fallback;
  }
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

async function tilesFor(key: HubKey, session: SessionContext): Promise<Tile[]> {
  const { supabase, today, timeZone } = session;
  const S = SECTIONS;
  if (key === "today") {
    const [missions, habits, logs, focus] = await Promise.all([
      safe(getMissionsForDate(supabase, today), []),
      safe(getHabitSummaries(supabase, today), []),
      safe(getHabitLogsBetween(supabase, today, today), []),
      safe(getFocusSummary(supabase, today, timeZone), null),
    ]);
    const open = missions.filter((m) => m.status === "planned" || m.status === "active");
    const done = new Set(logs.filter((l) => l.completed).map((l) => l.habit_id));
    const due = habits.filter((h) => isScheduledOn(scheduleFromWeekdays(h.schedule_weekdays), today) && !done.has(h.habit_id));
    const best = [...habits].sort((a, b) => b.current_streak - a.current_streak)[0];
    const focusMin = Math.round((focus?.focused_seconds ?? 0) / 60);
    return [
      { href: "/dashboard", title: "Overview", icon: S.today.icon, status: "My day, on one calm page" },
      { href: S.missions.href, title: "Missions", icon: S.missions.icon, status: open.length ? `${open.length} left · next: ${open[0].title}` : missions.length ? "All done today!" : "Nothing planned yet", badge: open.length },
      { href: S.habits.href, title: "Habits", icon: S.habits.icon, status: due.length ? `${due.map((h) => h.name).slice(0, 2).join(", ")} due` : best?.current_streak ? `${best.name}: ${best.current_streak}-day streak` : "Build a streak", badge: due.length },
      { href: S.focus.href, title: "Focus", icon: S.focus.icon, status: focusMin ? `${formatMinutes(focusMin)} today` : "Start a focus session" },
    ];
  }
  if (key === "grow") {
    const [quests, side, journal, places] = await Promise.all([
      safe(getQuestOverview(supabase), []),
      safe(getSideQuests(session, 20), []),
      safe(getJournalDays(supabase, [today]), []),
      safe(getPlaces(supabase), []),
    ]);
    const active = quests.filter((q) => q.status !== "done");
    const waiting = side.filter((s) => s.status === "offered");
    const page = journal[0];
    const written = Boolean(page && (page.grateful || page.learned || page.body || page.mood !== null));
    const top = [...active].sort((a, b) => b.progress_percent - a.progress_percent)[0];
    return [
      { href: S.quests.href, title: "Quests", icon: S.quests.icon, status: top ? `${top.title} · ${top.progress_percent}%` : "Start a big goal" },
      { href: S.side.href, title: "Side quests", icon: S.side.icon, status: waiting.length ? `${plural(waiting.length, "quest")} waiting` : "Small adventures", badge: waiting.length },
      { href: S.learning.href, title: "Learning", icon: S.learning.icon, status: "Subjects, study time and questions" },
      { href: S.journal.href, title: "Journal", icon: S.journal.icon, status: written ? "Today's page is started" : "Today's page is empty" },
      { href: S.places.href, title: "Places", icon: S.places.icon, status: places.length ? `${plural(places.filter((p) => !p.archived_at).length, "place")} to check in` : "Add places you go" },
    ];
  }
  if (key === "money") {
    const [totals, owed, goals, lists] = await Promise.all([
      safe(getMoneyTotals(supabase, today.slice(0, 7)), []),
      safe(Promise.resolve(supabase.from("money_shares").select("person, amount_minor").is("settled_on", null)).then((r) => r.data ?? []), []),
      safe(getSavingsGoals(supabase), []),
      safe(getOpenListItems(supabase), []),
    ]);
    const spent = totals.filter((t) => t.kind === "expense").reduce((sum, t) => sum + t.total_minor, 0);
    const owedTotal = owed.reduce((sum, s) => sum + s.amount_minor, 0);
    const people = new Set(owed.map((s) => s.person.toLowerCase())).size;
    const goal = goals.find((g) => g.saved_minor < g.target_minor);
    return [
      { href: S.money.href, title: "Add spending", icon: ICONS.coin, status: spent ? `${rupees(spent)} this month` : "Nothing spent this month" },
      { href: "/home?do=receipt", title: "Scan a receipt", icon: "M5 3h14v18l-2.3-1.5L14.3 21 12 19.5 9.7 21l-2.4-1.5L5 21zM9 8h6M9 12h6M9 16h3", status: "Snap it and Levi fills it in" },
      { href: "/home?do=split", title: "Split a bill", icon: "M9 7a3 3 0 1 0 0 .1M17 9a2.5 2.5 0 1 0 0 .1M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M15 14.5c3 0 6 1.8 6 5", status: "Share it with friends" },
      { href: S.owed.href, title: "Who owes you", icon: S.owed.icon, status: owedTotal ? `${rupees(owedTotal)} from ${plural(people, "person").replace("persons", "people")}` : "All square", badge: people },
      { href: `${S.money.href}#savings`, title: "Savings", icon: "M5 11a7 5 0 1 0 14 0a7 5 0 1 0-14 0M12 6V4M8 20l1-4M16 20l-1-4M15.5 9.5h.01", status: goal ? `${goal.name} · ${Math.floor((goal.saved_minor / goal.target_minor) * 100)}%` : "Save for something" },
      { href: S.lists.href, title: "Lists", icon: S.lists.icon, status: lists.length ? `${plural(lists.length, "thing")} to buy, watch or read` : "Buy, watch, read" },
    ];
  }
  const week = await safe(getAnalyticsRange(supabase, addDays(today, -6), today, timeZone), []);
  const t = sumDays(week);
  const wins = week.filter((d) => d.missions_completed + d.habits_logged > 0).length;
  return [
    { href: S.me.href, title: "Me", icon: S.me.icon, status: "How your days feel, and why" },
    { href: S.review.href, title: "Day review", icon: S.review.icon, status: "How today went, and how you felt" },
    { href: S.week.href, title: "Week", icon: S.week.icon, status: week.length ? `${wins} of 7 days had a win · ${t.xp_net} XP` : "Your last 7 days" },
  ];
}

const ASK: Record<HubKey, string> = {
  today: "finished the report",
  grow: "studied piano 20 min",
  money: "spent 250 on lunch",
  back: "how did my week go?",
};

export default async function HubPage({ params }: { params: Promise<{ name: string }> }) {
  const hub = hubFor((await params).name);
  if (!hub) notFound();
  if (!isSupabaseConfigured()) return <ConfigurationNotice />;
  const session = await getSessionContext();
  if (!session) return <SignedOutState module={hub.name} />;
  const tiles = await tilesFor(hub.key, session);
  const month = session.today.slice(0, 7);
  const [quick, buttons] = hub.key === "money" ? await Promise.all([safe(getMoneyTotals(session.supabase, month), []).then((t) => spentBy(t, month)), safe(getSpendButtons(session.supabase, month), [])]) : [null, []];
  return (
    <div className="hub-page">
      <header className="hub-head">
        <span className="hub-head-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={hub.icon} /></svg>
        </span>
        <div>
          <h1>{hub.name}</h1>
          <p className="muted">{hub.blurb}</p>
        </div>
      </header>
      {quick ? <QuickSpend action={addEntry} today={session.today} buttons={buttons} totals={quick} /> : null}
      <div className="hub-tiles">
        {tiles.map((tile) => (
          <Link key={tile.title} href={tile.href as Route} className="hub-tile">
            {tile.badge ? <span className="hub-badge" aria-label={`${tile.badge} waiting`}>{tile.badge}</span> : null}
            <span className="hub-tile-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={tile.icon} /></svg>
            </span>
            <b>{tile.title}</b>
            <span className="hub-status">{tile.status}</span>
          </Link>
        ))}
      </div>
      <Link href="/home" className="hub-ask">
        <Levi mood="hi" motion="wave" size={52} />
        <span>
          Or just tell Levi on Home, like <b>“{ASK[hub.key]}”</b>.
        </span>
      </Link>
    </div>
  );
}
