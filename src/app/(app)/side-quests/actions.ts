"use server";

import { revalidatePath } from "next/cache";
import { failure, success, type ActionResult } from "@/lib/action-result";
import { buildPlayerContext, getAiPreferences, getSideQuests } from "@/lib/ai/context";
import { AiError, chat, isAiConfigured } from "@/lib/ai/client";
import { dayPlanMessages, parseDayPlan, parseSideQuests, parseWeekReview, sideQuestMessages, weekReviewMessages, type DayPlanItem, type WeekReview } from "@/lib/ai/prompts";
import { revalidateStats, runAchievementSweep } from "@/lib/auth";
import { cleanId } from "@/lib/input-validation";
import { getSessionContext } from "@/lib/queries";
import type { AiRunKind, Json } from "@/types/database";

const SIDE_QUEST_PATHS = ["/side-quests", "/dashboard"] as const;
function revalidateSideQuests() {
  for (const path of SIDE_QUEST_PATHS) revalidatePath(path);
}

async function requireSession() {
  const session = await getSessionContext();
  if (!session) throw new Error("Sign in first.");
  return session;
}

/**
 * Runs one AI request. The run is recorded BEFORE calling the model, so the database's
 * limit (20 a day) is enforced even if the request then fails; each attempt counts once.
 */
async function runAi<T>(kind: AiRunKind, work: () => Promise<{ value: T; model: string }>): Promise<T> {
  const session = await requireSession();
  const { error: limit } = await session.supabase.rpc("record_ai_run", { p_kind: kind, p_model: null, p_ok: true, p_detail: null });
  if (limit) throw new Error(limit.message);
  const { value } = await work();
  return value;
}

async function offerNewSideQuests(count?: number): Promise<number> {
  const session = await requireSession();
  return runAi("side_quests", async () => {
    const [context, prefs] = await Promise.all([buildPlayerContext(session), getAiPreferences(session)]);
    const wanted = count ?? prefs?.daily_side_quest_count ?? 3;
    const reply = await chat(sideQuestMessages(context, wanted), { maxTokens: 1400 });
    const offers = parseSideQuests(reply.content, new Set(context.quests.map((q) => q.id)));
    const { data, error } = await session.supabase.rpc("offer_side_quests", { p_offers: offers.slice(0, wanted) as unknown as Json, p_model: reply.model });
    if (error) throw new Error(error.message);
    return { value: data ?? 0, model: reply.model };
  });
}

/** "Suggest side quests" button. */
export async function suggestSideQuests(): Promise<ActionResult> {
  try {
    if (!isAiConfigured()) throw new AiError("AI is not set up. Add FREELLMAPI_API_KEY to .env.local and restart LEVI Leveling.");
    const offered = await offerNewSideQuests();
    revalidateSideQuests();
    return offered > 0
      ? success(`${offered} new side quest${offered === 1 ? "" : "s"} for today.`)
      : success("You already have today's 5 side quests. New ones arrive tomorrow.");
  } catch (error) {
    return failure(error, "No side quests could be suggested.");
  }
}

/**
 * Automation: called once when Today opens. Offers the day's side quests if the player
 * turned this on, AI is configured, and nothing was offered today yet. Never throws.
 */
export async function autoOfferSideQuests(): Promise<{ offered: number; reason?: string }> {
  try {
    const session = await getSessionContext();
    if (!session || !isAiConfigured()) return { offered: 0, reason: "not-configured" };
    const prefs = await getAiPreferences(session);
    if (prefs && !prefs.auto_side_quests) return { offered: 0, reason: "off" };
    const recent = await getSideQuests(session, 5);
    if (recent.some((quest) => quest.offered_on === session.today)) return { offered: 0, reason: "done-today" };
    const offered = await offerNewSideQuests();
    revalidateSideQuests();
    return { offered };
  } catch (error) {
    return { offered: 0, reason: error instanceof Error ? error.message : "failed" };
  }
}

export async function acceptSideQuest(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const id = cleanId(formData.get("sideQuestId"), "A side quest");
    const { error } = await session.supabase.rpc("accept_side_quest", { p_side_quest_id: id });
    if (error) throw new Error(error.message);
    revalidateSideQuests();
    return success("Side quest accepted. Finish it before it expires.");
  } catch (error) {
    return failure(error, "The side quest could not be accepted.");
  }
}

export async function declineSideQuest(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const id = cleanId(formData.get("sideQuestId"), "A side quest");
    const { error } = await session.supabase.rpc("decline_side_quest", { p_side_quest_id: id });
    if (error) throw new Error(error.message);
    revalidateSideQuests();
    return success("Declined. The AI won't suggest it again.");
  } catch (error) {
    return failure(error, "The side quest could not be declined.");
  }
}

export async function completeSideQuest(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const id = cleanId(formData.get("sideQuestId"), "A side quest");
    const evidence = String(formData.get("evidence") ?? "").trim();
    if (!evidence) throw new Error("Say what you did — a sentence is enough.");
    const { data, error } = await session.supabase.rpc("complete_side_quest", { p_side_quest_id: id, p_evidence: evidence });
    if (error) throw new Error(error.message);
    revalidateSideQuests();
    revalidateStats();
    const unlocked = await runAchievementSweep(session.supabase);
    return success(data ? `Side quest complete: +${data} XP.` : "Already completed.", unlocked);
  } catch (error) {
    return failure(error, "The side quest could not be completed.");
  }
}

export interface PlanResult {
  ok: boolean;
  error?: string;
  items?: DayPlanItem[];
  today?: string;
}

/** "Plan my day": suggestions only; the player adds the ones they want. */
export async function planMyDay(): Promise<PlanResult> {
  try {
    const session = await requireSession();
    const items = await runAi("day_plan", async () => {
      const context = await buildPlayerContext(session);
      const reply = await chat(dayPlanMessages(context), { maxTokens: 900, temperature: 0.6 });
      return { value: parseDayPlan(reply.content), model: reply.model };
    });
    return { ok: true, items, today: session.today };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "The AI could not plan the day." };
  }
}

export interface ReviewResult {
  ok: boolean;
  error?: string;
  review?: WeekReview;
}

/** AI weekly review, from the same numbers the Week page shows. */
export async function reviewMyWeek(_state: ReviewResult | null, formData: FormData): Promise<ReviewResult> {
  try {
    const session = await requireSession();
    const week = String(formData.get("weekSummary") ?? "").slice(0, 600);
    const review = await runAi("week_review", async () => {
      const context = await buildPlayerContext(session);
      const reply = await chat(weekReviewMessages(context, week), { maxTokens: 700, temperature: 0.5 });
      return { value: parseWeekReview(reply.content), model: reply.model };
    });
    return { ok: true, review };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "The AI could not review the week." };
  }
}

export async function saveAiPreferences(_state: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const interests = String(formData.get("interests") ?? "")
      .split(/[,\n]/)
      .map((value) => value.trim())
      .filter(Boolean);
    const about = String(formData.get("about") ?? "").trim();
    const count = Number(formData.get("dailyCount") ?? 3);
    const { error } = await session.supabase.rpc("set_ai_preferences", {
      p_interests: interests,
      p_about: about || null,
      p_auto_side_quests: formData.get("autoSideQuests") === "on",
      p_daily_side_quest_count: Number.isFinite(count) ? count : 3,
    });
    if (error) throw new Error(error.message);
    revalidatePath("/settings");
    revalidateSideQuests();
    return success("AI preferences saved. Side quests will follow your interests.");
  } catch (error) {
    return failure(error, "The AI preferences could not be saved.");
  }
}
