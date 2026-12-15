"use server";

import { revalidatePath } from "next/cache";
import { ask, getAiConfig, visionModel } from "@/lib/ai/client";
import { chatMessages, parseChatReply, parseReceipt, receiptMessages, type Turn } from "@/lib/chat/ai";
import { cleanUndo, type ChatReply, type Mood, type ReceiptReply } from "@/lib/chat/cards";
import { loadChatState, runIntent, undo, type ChatState, type Done } from "@/lib/chat/levi";
import { phraseKey, readEveryday, teach } from "@/lib/chat/everyday";
import { cleanEntry, cleanReasons, followUp, moveText, placeFound, saveEntry, wholeLine, type Entry } from "@/lib/chat/record";
import { loadTalkSettings, loadTold } from "@/lib/chat/talk";
import { cleanTalk, DEFAULT_TALK, isGentle, recentFeelings, speakerOf } from "@/lib/chat/talk-words";
import { cleanIntent, understand, type ChatIntent, type Known } from "@/lib/chat/understand";
import { speak, type Speaker } from "@/lib/chat/voice";
import { addDays } from "@/lib/dates";
import { getSpendCategories } from "@/lib/money-queries";
import { getSessionContext, type SessionContext } from "@/lib/queries";

type Placed = { intent: ChatIntent } | { entry: Entry; date?: string };

const SMALL_TALK = [
  "I'm here! Tell me what you did, spent or plan, and I'll save it.",
  "Hehe, hi! Try “spent 250 on lunch” or “studied rust 45 min”.",
  "Ready when you are. What did you get done?",
];
const UNSURE = "I'm not sure what to save from that. Try “spent 250 on lunch”, “did my workout” or “remind me to call mom tomorrow”.";

function cleanHistory(raw: unknown): Turn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-8)
    .flatMap((turn) => {
      const t = turn as Partial<Turn> | null;
      return t && (t.from === "me" || t.from === "levi") && typeof t.text === "string" ? [{ from: t.from, text: t.text.slice(0, 600) }] : [];
    });
}

function combine(done: Done[], text: string, mood: Mood): ChatReply {
  const unlocked = done.flatMap((d) => d.unlocked ?? []);
  return { text, mood, cards: done.map((d) => d.card), ...(unlocked.length ? { unlocked } : {}) };
}

/** Saves what was understood, and answers in the player's own way of speaking. */
async function settle(session: SessionContext, state: ChatState, speaker: Speaker, placed: Placed[], feelings: number[]): Promise<ChatReply> {
  const done: Done[] = [];
  for (const place of placed) done.push("intent" in place ? await runIntent(session, state, place.intent) : await saveEntry(session, state, place.entry, place.date));
  const saved = placed.filter((_, i) => done[i].card.tone === "saved");
  const felt = saved.flatMap((p) => ("entry" in p && p.entry.kind === "feel" && p.entry.part !== "spend" ? [p.entry.score] : []));
  const who = { ...speaker, gentle: speaker.gentle || isGentle([...feelings, ...felt]) };
  const other = done.filter((d) => d.card.tone !== "saved").map((d) => d.say);
  const next = followUp(saved);
  const move = saved.flatMap((p) => ("entry" in p && p.entry.kind === "move" ? [p.entry] : []))[0];
  const seed = Math.floor(Date.now() / 1000);
  const own = saved.length
    ? move
      ? speak("moved", who, seed, { what: moveText(move) })
      : next?.kind === "worth"
        ? speak("spent", who, seed, { what: next.what })
        : felt.length && saved.length === felt.length
          ? speak(who.gentle ? "low" : "felt", who, seed)
          : // A single record of the app's own keeps its exact words ("30 min of Rust, saved").
            saved.length === 1 && "intent" in saved[0] && who.style === "friendly"
            ? { line: done.find((d) => d.card.tone === "saved")?.say ?? "Saved.", joke: null }
            : speak("saved", who, seed)
    : null;
  const mood: Mood = !saved.length ? done[0]?.mood ?? "think" : other.length ? "think" : who.gentle ? "happy" : done.some((d) => d.mood === "cheer") || move ? "cheer" : "happy";
  return { ...combine(done, [own?.line, own?.joke, ...other].filter(Boolean).join(" "), mood), ...(next ? { next } : {}), ...(felt.length ? { felt } : {}) };
}

const CARE = "I'm really glad you told me. You don't have to handle this alone. Please talk to someone now: a person you trust, or a helpline.";

/** One message to Levi: the built-in reader first, then a question back, then AI if the player allowed it. */
export async function chatTurn(message: string, history: unknown, care = false): Promise<ChatReply> {
  const session = await getSessionContext();
  if (!session) return { text: "Sign in first, then we can talk!", mood: "shy", cards: [] };
  const line = String(message ?? "").replace(/\s+/g, " ").trim().slice(0, 600);
  if (!line) return { text: "Type something and I'll take care of it.", mood: "think", cards: [] };
  if (readEveryday(line).danger) return { text: CARE, mood: "happy", cards: [], care: true };

  const [state, loaded] = await Promise.all([loadChatState(session), loadTalkSettings(session)]);
  const known = { habits: state.habits.map((h) => h.name), missions: state.context.missionsOpen, categories: state.categories };
  if (!loaded) return plainTurn(session, state, known, line, history);

  const { settings } = loaded;
  const feelings = recentFeelings(session.today, await loadTold(session).catch(() => []));
  const speaker = speakerOf(settings, session.displayName, feelings, care);
  const { items, unsure } = readEveryday(line, settings.taught);
  const whole = wholeLine(line, session.today, known, [...items, ...unsure]);
  if (whole) return settle(session, state, speaker, [{ intent: whole }], feelings);

  const placed = items.flatMap((found) => {
    const place = placeFound(found, session.today, known);
    return place ? [{ ...place, date: found.day === -1 ? addDays(session.today, -1) : session.today }] : [];
  });
  if (placed.length) return { ...(await settle(session, state, speaker, placed, feelings)), ...(unsure.length ? { unsure } : {}) };

  const question = items.some((i) => i.type === "question");
  const seed = Math.floor(Date.now() / 1000);
  if (question || unsure.some((u) => u.kind === "what")) {
    if (getAiConfig() && settings.ai) {
      try {
        // Only this message goes out, never the conversation: it may hold feelings, sleep or money.
        const { value } = await ask(chatMessages(state.context, [], line), (text) => parseChatReply(text, session.today, state.categories), { temperature: 0.4, timeoutMs: 20_000 });
        if (!value.intents.length) return { text: value.reply, mood: "happy", cards: [] };
        const reply = await settle(session, state, speaker, value.intents.map((intent) => ({ intent })), feelings);
        return value.reply ? { ...reply, text: value.reply } : reply;
      } catch {
        // The AI is down or answered badly: Levi asks instead.
      }
    } else if (question) {
      return getAiConfig() ? { text: "That one needs AI help, and it's off.", mood: "think", cards: [], askAi: true } : { text: "I can't answer that one yet. Ask me about your day, your week, your streaks or your money.", mood: "think", cards: [] };
    }
  }
  if (unsure.length) return { text: "", mood: "think", cards: [], unsure };
  const key = items.some((i) => i.type === "nothing" || i.type === "missed") ? "nothing" : items.some((i) => i.type === "hello") ? "hi" : "unsure";
  return { text: speak(key, speaker, seed).line, mood: "hi", cards: [] };
}

/** The chat for a database without check-ins yet: exactly as it was before them. */
async function plainTurn(session: SessionContext, state: ChatState, known: Known, line: string, history: unknown): Promise<ChatReply> {
  const local = understand(line, session.today, known);

  let intents: ChatIntent[] = local.intents;
  let aiReply = "";
  // The built-in reader is sure about splits and money lines; the AI handles everything else.
  if (getAiConfig() && !(local.intents[0]?.type === "split")) {
    try {
      const { value } = await ask(chatMessages(state.context, cleanHistory(history), line), (text) => parseChatReply(text, session.today, state.categories), { temperature: 0.4, timeoutMs: 20_000 });
      aiReply = value.reply;
      intents = value.intents.length || !local.intents.length ? value.intents : local.intents;
    } catch {
      // The AI is down or answered badly: the built-in reader keeps the chat working.
    }
  }

  if (!intents.length) {
    if (aiReply) return { text: aiReply, mood: "happy", cards: [] };
    return local.smallTalk ? { text: SMALL_TALK[line.length % SMALL_TALK.length], mood: "hi", cards: [] } : { text: UNSURE, mood: "think", cards: [] };
  }

  const done: Done[] = [];
  for (const intent of intents) done.push(await runIntent(session, state, intent));
  const text = aiReply || done.map((d) => d.say).join(" ");
  const mood = done.some((d) => d.card.tone === "warn") ? "think" : done.find((d) => d.mood === "cheer") ? "cheer" : done[0].mood;
  return combine(done, text, mood);
}

/** Saves one answer of a check-in. */
export async function saveCheckIn(raw: unknown, care = false): Promise<ChatReply> {
  const session = await getSessionContext();
  if (!session) return { text: "Sign in first.", mood: "shy", cards: [] };
  const entry = cleanEntry(raw);
  if (!entry) return { text: "That couldn't be saved.", mood: "think", cards: [] };
  const [state, loaded] = await Promise.all([loadChatState(session), loadTalkSettings(session)]);
  return settle(session, state, speakerOf(loaded?.settings ?? DEFAULT_TALK, session.displayName, [], care), [{ entry }], []);
}

/** Saves the answer to "did you mean?", and remembers it for the next message like it. */
export async function answerUnsure(raw: string, kind: string, care = false): Promise<ChatReply> {
  const session = await getSessionContext();
  if (!session) return { text: "Sign in first.", mood: "shy", cards: [] };
  const [state, loaded] = await Promise.all([loadChatState(session), loadTalkSettings(session)]);
  const line = String(raw ?? "").slice(0, 600);
  const found = readEveryday(line).unsure[0];
  const known = { habits: state.habits.map((h) => h.name), missions: state.context.missionsOpen, categories: state.categories };
  const meant = found && (kind === "plan" ? { ...found, type: "plan" as const, text: line } : { ...found, ...teach(found, String(kind)) });
  const place = meant && meant.type !== "unsure" ? placeFound(meant, session.today, known) : null;
  if (!place) return { text: "That couldn't be saved.", mood: "think", cards: [] };
  if (loaded && !loaded.isNew && found.kind !== "what") {
    const taught = Object.fromEntries([...Object.entries(loaded.settings.taught).filter(([k]) => k !== phraseKey(line)), [phraseKey(line).slice(0, 120), String(kind)]].slice(-100));
    await session.supabase.from("levi_settings").update({ taught }).eq("user_id", session.userId);
  }
  return settle(session, state, speakerOf(loaded?.settings ?? DEFAULT_TALK, session.displayName, [], care), [place], []);
}

/** Adds the reasons to feelings just saved. */
export async function saveReasons(ids: unknown, reasons: unknown): Promise<{ ok: boolean }> {
  const session = await getSessionContext();
  const clean = Array.isArray(ids) ? ids.filter((id): id is string => cleanUndo({ kind: "check_in", id }) !== null).slice(0, 4) : [];
  if (!session || !clean.length) return { ok: false };
  const { error } = await session.supabase.from("check_ins").update({ reasons: cleanReasons(reasons) }).in("id", clean).eq("kind", "feel");
  return { ok: !error };
}

/** Saves how Levi talks. Only known values are kept. */
export async function saveTalk(raw: unknown): Promise<{ ok: boolean }> {
  const session = await getSessionContext();
  if (!session) return { ok: false };
  const patch = cleanTalk(raw);
  const { error } = await session.supabase.from("levi_settings").upsert({ user_id: session.userId, ...patch }, { onConflict: "user_id" });
  if (!error) {
    revalidatePath("/settings");
    revalidatePath("/home");
  }
  return { ok: !error };
}

/** Saves something the screen already understood (a scanned receipt). Checked again here. */
export async function saveIntent(raw: unknown): Promise<ChatReply> {
  const session = await getSessionContext();
  if (!session) return { text: "Sign in first.", mood: "shy", cards: [] };
  const state = await loadChatState(session);
  const intent = cleanIntent(raw && typeof raw === "object" && "date" in raw && raw.date === "tomorrow" ? { ...raw, date: addDays(session.today, 1) } : raw, session.today, state.categories);
  if (!intent || intent.type === "question") return { text: "That couldn't be saved.", mood: "think", cards: [] };
  const done = await runIntent(session, state, intent);
  return combine([done], done.say, done.mood);
}

export async function undoChat(raw: unknown): Promise<{ ok: boolean; error?: string }> {
  try {
    const session = await getSessionContext();
    if (!session) throw new Error("Sign in first.");
    const token = cleanUndo(raw);
    if (!token) throw new Error("That can't be undone.");
    await undo(session, token);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "It could not be undone." };
  }
}

/** Reads a receipt photo (a JPEG data URL made small by the browser) with a vision model. */
export async function readReceipt(imageDataUrl: string): Promise<ReceiptReply> {
  try {
    const session = await getSessionContext();
    if (!session) throw new Error("Sign in first.");
    const model = visionModel();
    if (!model) throw new Error("Reading receipts needs the online AI key. Until then, type it: “spent 250 on lunch”.");
    const talk = await loadTalkSettings(session);
    if (talk && !talk.settings.ai) throw new Error("Reading a receipt photo needs AI help, and it's off. Turn it on in Settings, or type it: “spent 250 on lunch”.");
    if (typeof imageDataUrl !== "string" || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(imageDataUrl)) throw new Error("That file isn't a photo.");
    if (imageDataUrl.length > 3_000_000) throw new Error("That photo is too big. Try a smaller one.");
    const categories = (await getSpendCategories(session.supabase).catch(() => [])).map((c) => c.name);
    const { value } = await ask(receiptMessages(imageDataUrl, session.today, categories), (text) => parseReceipt(text, session.today), { temperature: 0.1, timeoutMs: 45_000, model, maxTokens: 1500 });
    return { ok: true, ...value };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return { ok: false, error: message || "I couldn't read that receipt." };
  }
}
