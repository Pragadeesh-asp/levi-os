"use server";

import { ask, getAiConfig, visionModel } from "@/lib/ai/client";
import { chatMessages, parseChatReply, parseReceipt, receiptMessages, type Turn } from "@/lib/chat/ai";
import { cleanUndo, type ChatReply, type Mood, type ReceiptReply } from "@/lib/chat/cards";
import { loadChatState, runIntent, undo, type Done } from "@/lib/chat/levi";
import { cleanIntent, understand, type ChatIntent } from "@/lib/chat/understand";
import { getSpendCategories } from "@/lib/money-queries";
import { getSessionContext } from "@/lib/queries";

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

/** One message to Levi. Uses the AI when one is set up, and the built-in reader otherwise. */
export async function chatTurn(message: string, history: unknown): Promise<ChatReply> {
  const session = await getSessionContext();
  if (!session) return { text: "Sign in first, then we can talk!", mood: "shy", cards: [] };
  const line = String(message ?? "").replace(/\s+/g, " ").trim().slice(0, 600);
  if (!line) return { text: "Type something and I'll take care of it.", mood: "think", cards: [] };

  const state = await loadChatState(session);
  const known = { habits: state.habits.map((h) => h.name), missions: state.context.missionsOpen, categories: state.categories };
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

/** Saves something the screen already understood (a scanned receipt). Checked again here. */
export async function saveIntent(raw: unknown): Promise<ChatReply> {
  const session = await getSessionContext();
  if (!session) return { text: "Sign in first.", mood: "shy", cards: [] };
  const state = await loadChatState(session);
  const intent = cleanIntent(raw, session.today, state.categories);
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
