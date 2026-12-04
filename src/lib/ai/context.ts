import { sumDays } from "@/lib/analytics";
import { addDays, isoWeekday } from "@/lib/dates";
import { isScheduledOn, scheduleFromWeekdays } from "@/lib/habits";
import {
  getAnalyticsRange,
  getHabitLogsBetween,
  getHabitSummaries,
  getMissionsBetween,
  getPlayerStats,
  getQuestOverview,
  type SessionContext,
} from "@/lib/queries";
import type { Tables } from "@/types/database";
import { sortOpenItems } from "@/lib/lists";
import { getSubjects } from "@/lib/growth-queries";
import { getOpenListItems } from "@/lib/money-queries";
import type { PlayerContext } from "./prompts";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export async function getAiPreferences(session: SessionContext): Promise<Tables<"ai_preferences"> | null> {
  const { data, error } = await session.supabase.from("ai_preferences").select("*").eq("user_id", session.userId).maybeSingle();
  if (error) throw new Error(`Could not load AI preferences: ${error.message}`);
  return data;
}

export async function getSideQuests(session: SessionContext, limit = 40): Promise<Tables<"side_quests">[]> {
  const { data, error } = await session.supabase
    .from("side_quests")
    .select("*")
    .order("offered_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load side quests: ${error.message}`);
  return data ?? [];
}

/** Everything the AI may see, read through the player's own session (RLS applies). */
export async function buildPlayerContext(session: SessionContext): Promise<PlayerContext> {
  const { supabase, today, timeZone, displayName } = session;
  const from = addDays(today, -13);
  const [prefs, stats, quests, missions, habits, logs, range, sideQuests, lists, subjects] = await Promise.all([
    getAiPreferences(session),
    getPlayerStats(supabase),
    getQuestOverview(supabase),
    getMissionsBetween(supabase, today, addDays(today, 7)),
    getHabitSummaries(supabase, today),
    getHabitLogsBetween(supabase, today, today),
    getAnalyticsRange(supabase, from, today, timeZone),
    getSideQuests(session, 20),
    getOpenListItems(supabase),
    getSubjects(supabase),
  ]);
  const totals = sumDays(range);
  const loggedToday = new Set(logs.filter((log) => log.completed).map((log) => log.habit_id));
  return {
    displayName,
    today,
    weekday: WEEKDAYS[isoWeekday(today) - 1] ?? "",
    level: stats?.level ?? null,
    totalXp: stats?.total_xp ?? null,
    interests: prefs?.interests ?? [],
    about: prefs?.about ?? null,
    quests: quests
      .filter((q) => q.status !== "done")
      .map((q) => ({ id: q.id, title: q.title, kind: q.kind, progress: q.progress_percent, due: q.due_date })),
    missionsToday: missions.filter((m) => m.mission_date === today).map((m) => ({ title: m.title, status: m.status, priority: m.priority })),
    upcomingMissions: missions.filter((m) => m.mission_date > today && m.status !== "completed").map((m) => ({ date: m.mission_date, title: m.title })),
    habits: habits.map((h) => ({
      name: h.name,
      currentStreak: h.current_streak,
      scheduledToday: isScheduledOn(scheduleFromWeekdays(h.schedule_weekdays), today),
      loggedToday: loggedToday.has(h.habit_id),
    })),
    last14Days: {
      missionsDone: totals.missions_completed,
      missionsPlanned: totals.missions_total,
      habitsLogged: totals.habits_logged,
      habitsExpected: totals.habits_expected,
      focusMinutes: Math.round(totals.focus_seconds / 60),
      xp: totals.xp_net,
    },
    recentSideQuests: sideQuests.map((s) => ({ title: s.title, status: s.status, category: s.category })),
    learning: subjects.filter((subject) => !subject.archived_at).map((subject) => subject.name),
    readingAndWatching: sortOpenItems(lists).flatMap((item) =>
      item.kind === "buy" ? [] : [{ title: item.title, kind: item.kind, started: item.status === "active" }],
    ),
  };
}
