import { addDays } from "../dates";
import type { SessionContext } from "@/lib/queries";
import { DEFAULT_TALK, EVERY_QUEST, hardDays, openingFor, recentFeelings, type Talk, type TalkSettings, type Told } from "./talk-words";
import { isStyle } from "./voice";

/** The player's settings, or null when this database has no check-ins yet (the chat then works as before). */
export async function loadTalkSettings(session: SessionContext): Promise<{ settings: TalkSettings; isNew: boolean } | null> {
  const { data, error } = await session.supabase.from("levi_settings").select("*").maybeSingle();
  if (error) return null;
  if (!data) return { settings: DEFAULT_TALK, isNew: true };
  const taught = data.taught && typeof data.taught === "object" ? data.taught : {};
  return { settings: { style: isStyle(data.style) ? data.style : "friendly", tease: data.tease, simple: data.simple_words, bed: data.bed_minute, wake: data.wake_minute, ai: data.ai_help, taught }, isNew: false };
}

export async function loadTold(session: SessionContext): Promise<Told[]> {
  const { data, error } = await session.supabase
    .from("check_ins")
    .select("kind, entry_date, part, score, mission_id, created_at")
    .order("created_at", { ascending: false })
    .limit(120);
  if (error) throw new Error(`Could not read your check-ins: ${error.message}`);
  return data ?? [];
}

/** Everything the chat needs to start a check-in. */
export async function loadTalk(session: SessionContext, hour: number, missions: readonly { id: string; title: string; status: string }[]): Promise<Talk | null> {
  const loaded = await loadTalkSettings(session);
  if (!loaded) return null;
  const { today, supabase } = session;
  const told = await loadTold(session);
  const goalOf = (date: string) => told.find((t) => t.kind === "goal" && t.entry_date === date)?.mission_id ?? null;
  const open = missions.filter((m) => m.status === "planned" || m.status === "active").map((m) => m.title);
  const mine = missions.find((m) => m.id === goalOf(today));
  const oldId = goalOf(addDays(today, -1));
  const old = oldId ? (await supabase.from("daily_missions").select("title, status").eq("id", oldId).maybeSingle()).data : null;
  const now = Date.now();
  return {
    settings: loaded.settings,
    opening: openingFor(loaded.isNew, hour, today, told, now),
    recent: recentFeelings(today, told),
    lowDays: hardDays(today, told),
    goal: mine ? { title: mine.title, done: mine.status === "completed" } : null,
    oldGoal: old && (old.status === "planned" || old.status === "active") ? old.title : null,
    open,
    quests: missions.map((m) => m.title).filter((title) => EVERY_QUEST.includes(title)),
    date: today,
    part: hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening",
    seed: Math.floor(now / 60_000),
  };
}
