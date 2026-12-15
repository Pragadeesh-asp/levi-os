"use client";

import Link from "next/link";
import type { Route } from "next";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { chatTurn, readReceipt, saveIntent, undoChat } from "@/app/(app)/home/actions";
import { AskBubble, CareCard, type Question } from "@/components/CheckIn";
import { CheckInFlow, type Screen } from "@/components/checkin-flow";
import { Levi } from "@/components/Levi";
import { buzz } from "@/lib/lively";
import { SECTIONS, type SectionKey } from "@/lib/sections";
import type { ChatCard, ChatReply, Mood, ReceiptReply } from "@/lib/chat/cards";
import type { Talk } from "@/lib/chat/talk-words";

export interface Greeting {
  hello: string;
  summary: string;
  mood: Mood;
}

type Message =
  | { id: string; from: "me"; text: string; photo?: string }
  | { id: string; from: "levi"; text: string; mood: Mood; cards?: (ChatCard & { undone?: boolean })[]; unlocked?: string[]; care?: boolean; receipt?: ReceiptReply & { saved?: boolean } };

const STORE = "levi.chat.v1";
/** The day of a message about self-harm: no jokes and no side quests until tomorrow. */
const CARE = "levi.care";
const ICON: Record<ChatCard["icon"], string> = {
  money: "₹", split: "÷", study: "✎", habit: "🔥", mission: "◎", journal: "♥", list: "☰", visit: "⌖", saving: "★", info: "i", receipt: "🧾", sleep: "☾", move: "➜", feel: "♥", done: "✓",
};
const TINT: Record<ChatCard["icon"], string> = {
  money: "#fff3cf", split: "#fff3cf", study: "#fff8d6", habit: "#ffe9da", mission: "#ffe1e1", journal: "#ffe6f1", list: "#e8e6ff", visit: "#dff5ea", saving: "#fff3cf", info: "#e8e6ff", receipt: "#fff3cf", sleep: "#e8e6ff", move: "#dff5ea", feel: "#ffe6f1", done: "#dff5ea",
};
const QUICK: { label: string; art: SectionKey; fill?: string; send?: string; receipt?: true }[] = [
  { label: "I spent…", art: "money", fill: "spent " },
  { label: "I studied…", art: "learning", fill: "studied " },
  { label: "What's left today?", art: "today", send: "what's left today?" },
  { label: "Split a bill", art: "owed", fill: "spent  on  split with " },
  { label: "Scan a receipt", art: "lists", receipt: true },
  { label: "Habit done", art: "habits", fill: "did my " },
  { label: "Grateful for…", art: "journal", fill: "grateful for " },
  { label: "How's my week?", art: "week", send: "how did my week go?" },
];
const START_FILL: Record<string, string> = { split: "spent  on  split with ", spend: "spent ", study: "studied " };

const rupees = (minor: number) => `₹${(minor / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const newId = () => Math.random().toString(36).slice(2);

/** The small section picture on a quick button. */
function ChipArt({ art }: { art: SectionKey }) {
  return (
    <svg className="chip-art" viewBox="0 0 24 24" aria-hidden="true">
      <path d={SECTIONS[art].icon} fill={SECTIONS[art].color} />
    </svg>
  );
}

function burst(target: Element | null, word: string) {
  if (!target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const box = target.getBoundingClientRect();
  const ring = document.createElement("span");
  const text = document.createElement("span");
  ring.className = "fx-ring";
  text.className = "fx-word";
  text.textContent = word;
  for (const el of [ring, text]) {
    el.setAttribute("aria-hidden", "true");
    el.style.left = `${box.left + Math.min(box.width * 0.6, 260)}px`;
    el.style.top = `${box.top + 24}px`;
    document.body.append(el);
  }
  window.setTimeout(() => { ring.remove(); text.remove(); }, 800);
}

/** Shrinks a photo in the browser so only a small JPEG is sent: faster, cheaper and more private. */
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}

function Card({ card, onUndo }: { card: ChatCard & { undone?: boolean }; onUndo?: () => void }) {
  return (
    <div className="chat-card" data-tone={card.tone} data-undone={card.undone || undefined}>
      <div className="chat-card-head" style={{ background: TINT[card.icon] }}>
        <span className="chat-card-icon" aria-hidden="true">{ICON[card.icon]}</span>
        <b>{card.title}</b>
        {card.xp ? <span className="chat-xp">+{card.xp} XP</span> : null}
      </div>
      {card.rows.length ? (
        <ul className="chat-card-rows">
          {card.rows.map((row, i) => <li key={i}>{row}</li>)}
        </ul>
      ) : null}
      {card.undo || card.link ? (
        <div className="chat-card-foot">
          {card.undo ? (
            <button type="button" className="chat-btn" onClick={onUndo} disabled={card.undone}>
              {card.undone ? "Undone" : "Undo"}
            </button>
          ) : null}
          {card.link ? <Link className="chat-btn" href={card.link.href as Route}>{card.link.label}</Link> : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Home: a chat with Levi. Tell it what you did, spent, split or plan, and it saves each thing
 * where it belongs, showing a card with Undo. Questions get answers from the real records.
 * The conversation stays in this browser tab only (sessionStorage), never in the database.
 */
export function LeviChat({ greeting, aiOn, receiptsOn, start, talk = null, name = null, spends = [] }: { greeting: Greeting; aiOn: boolean; receiptsOn: boolean; start: "receipt" | "split" | "spend" | "study" | null; talk?: Talk | null; name?: string | null; spends?: string[] }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState(start ? START_FILL[start] ?? "" : "");
  const [mood, setMood] = useState<Mood>(greeting.mood);
  const [pending, startTransition] = useTransition();
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const friend = useRef<HTMLSpanElement>(null);
  const loaded = useRef(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const [answered, setAnswered] = useState(false);
  const [more, setMore] = useState(false);
  const [working, setWorking] = useState(false);
  const flow = useRef<CheckInFlow | null>(null);
  const kept = useRef<ChatCard[]>([]);
  const thinking = pending || working;

  useEffect(() => {
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(STORE) ?? "[]") as Message[];
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring this tab's conversation
      if (Array.isArray(saved)) setMessages(saved);
    } catch {
      // A broken or blocked store just starts a fresh chat.
    }
    loaded.current = true;
    if (start === "receipt") {
      setMessages((all) => [...all, { id: newId(), from: "levi", text: receiptsOn ? "Tap the receipt button beside the message box and pick a photo. I'll read it for you!" : "Reading receipt photos needs the online AI key. Until then, type it, like “spent 400 at Cafe Sora”.", mood: "hi" }]);
    }
    if (start) input.current?.focus();
  }, [start, receiptsOn]);

  useEffect(() => {
    if (loaded.current) {
      try {
        // Photos are not kept: only the words and cards.
        const keep = messages.slice(-40).map((m) => (m.from === "me" && m.photo ? { ...m, photo: undefined } : m));
        window.sessionStorage.setItem(STORE, JSON.stringify(keep));
      } catch {
        // Storage full or blocked: the chat still works for this visit.
      }
    }
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [messages, thinking, question]);

  const history = () => messages.filter((m) => m.text).slice(-8).map((m) => ({ from: m.from, text: m.text }));

  const showReply = (reply: ChatReply) => {
    const unlockedLine = reply.unlocked?.length ? ` Achievement unlocked: ${reply.unlocked.join(", ")}!` : "";
    setMessages((all) => [...all, { id: newId(), from: "levi", text: reply.text + unlockedLine, mood: reply.mood, cards: reply.cards, unlocked: reply.unlocked, care: reply.care }]);
    setMood(reply.mood);
    if (reply.cards.some((c) => c.tone === "saved")) {
      buzz("good");
      window.setTimeout(() => burst(log.current?.lastElementChild ?? null, reply.cards.some((c) => c.xp) ? "+XP!" : ["NICE!", "SAVED!", "DONE!"][Math.floor(Math.random() * 3)]), 60);
    }
  };

  /** Lets the conversation run; a lost connection ends it with a friendly line. */
  const run = (talking: Promise<void>) => {
    talking.catch(() => {
      setQuestion(null);
      showReply({ text: "Oops, I couldn't reach the app just now. Check your connection and try again.", mood: "shy", cards: [] });
    });
  };

  // Levi opens the conversation once for each visit. Typing something else simply leaves its question.
  useEffect(() => {
    if (!talk || flow.current) return;
    const screen: Screen = {
      ask: (asked, told) =>
        new Promise((resolve) => {
          setQuestion({
            ...asked,
            id: newId(),
            answer: (answer) => {
              buzz("tap");
              setQuestion(null);
              setAnswered(true);
              setMessages((all) => [
                ...all,
                { id: newId(), from: "levi", text: asked.sub && asked.view.kind === "choice" ? `${asked.say} ${asked.sub}` : asked.say, mood: "hi" },
                { id: newId(), from: "me", text: answer ? told(answer) : "Skip" },
              ]);
              resolve(answer);
            },
          });
        }),
      reply: showReply,
      work: async (job) => {
        setWorking(true);
        try {
          return await job();
        } finally {
          setWorking(false);
        }
      },
      keep: (cards) => void kept.current.push(...cards),
      flush: () => kept.current.splice(0),
    };
    const mine = new CheckInFlow(talk, name, spends, screen);
    try {
      mine.care = window.localStorage.getItem(CARE) === talk.date;
    } catch {
      // Blocked storage: the check-in still works.
    }
    flow.current = mine;
    if (!start) run(mine.start(talk.opening));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one conversation a visit, from what the page knew when it opened
  }, []);

  const send = (words: string) => {
    const line = words.trim();
    if (!line || thinking) return;
    if (flow.current) {
      const mine = flow.current;
      setQuestion(null);
      setAnswered(false);
      // What was saved before the question left behind still gets its card and Undo.
      const cards = kept.current.splice(0);
      setMessages((all) => [
        ...all,
        ...(cards.length ? [{ id: newId(), from: "levi" as const, text: "Saved so far:", mood: "happy" as const, cards }] : []),
        { id: newId(), from: "me", text: line },
      ]);
      setText("");
      setMood("think");
      setWorking(true);
      run(
        chatTurn(line, [], mine.care)
          .finally(() => setWorking(false))
          .then((reply) => {
            if (reply.care && talk) {
              try {
                window.localStorage.setItem(CARE, talk.date);
              } catch {
                // Remembered for this visit only.
              }
            }
            return mine.react(reply, line);
          }),
      );
      return;
    }
    setMessages((all) => [...all, { id: newId(), from: "me", text: line }]);
    setText("");
    setMood("think");
    const past = history();
    startTransition(async () => {
      try {
        showReply(await chatTurn(line, past));
      } catch {
        showReply({ text: "Oops, I couldn't reach the app just now. Check your connection and try again.", mood: "shy", cards: [] });
      }
    });
  };

  /** Levi hops beside the words with every letter. */
  const type = (words: string) => {
    setText(words);
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      friend.current?.animate([{ transform: "translateY(-7px) rotate(-6deg)" }, { transform: "none" }], { duration: 180, easing: "ease-out" });
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    send(text);
  };

  const undo = (messageId: string, index: number, card: ChatCard) => {
    if (!card.undo) return;
    const token = card.undo;
    startTransition(async () => {
      const result = await undoChat(token);
      if (result.ok) {
        setMessages((all) => all.map((m) => (m.id === messageId && m.from === "levi" && m.cards ? { ...m, cards: m.cards.map((c, i) => (i === index ? { ...c, undone: true } : c)) } : m)));
        setMood("hi");
      } else {
        setMessages((all) => [...all, { id: newId(), from: "levi", text: result.error ?? "That couldn't be undone.", mood: "shy" }]);
      }
    });
  };

  const onPhoto = async (picked: File | undefined) => {
    if (!picked) return;
    if (file.current) file.current.value = "";
    let photo: string;
    try {
      photo = await shrink(picked);
    } catch {
      setMessages((all) => [...all, { id: newId(), from: "levi", text: "I couldn't open that file. Try a JPEG or PNG photo.", mood: "shy" }]);
      return;
    }
    setMessages((all) => [...all, { id: newId(), from: "me", text: "", photo }]);
    setMood("think");
    startTransition(async () => {
      const receipt = await readReceipt(photo).catch((): ReceiptReply => ({ ok: false, error: "I couldn't reach the app just now. Try again." }));
      setMood(receipt.ok ? "happy" : "shy");
      setMessages((all) => [
        ...all,
        receipt.ok
          ? { id: newId(), from: "levi", text: "I read your receipt. Is this right?", mood: "happy", receipt }
          : { id: newId(), from: "levi", text: receipt.error ?? "I couldn't read that receipt.", mood: "shy" },
      ]);
    });
  };

  const saveReceipt = (messageId: string, receipt: ReceiptReply) => {
    if (!receipt.totalMinor) return;
    const action = { type: "expense", amount: receipt.totalMinor / 100, category: receipt.category ?? "other", what: receipt.merchant ?? "Receipt", date: receipt.date ?? undefined };
    startTransition(async () => {
      const reply = await saveIntent(action);
      if (reply.cards.some((c) => c.tone === "saved")) {
        setMessages((all) => all.map((m) => (m.id === messageId && m.from === "levi" && m.receipt ? { ...m, receipt: { ...m.receipt, saved: true } } : m)));
      }
      showReply(reply);
    });
  };

  const splitReceipt = (receipt: ReceiptReply) => {
    setText(`spent ${(receipt.totalMinor ?? 0) / 100} on ${receipt.merchant ?? "the bill"} split with `);
    input.current?.focus();
  };

  return (
    <section className="levi-chat" aria-label="Chat with Levi">
      <header className="chat-top">
        <Levi mood={mood} motion={thinking ? "bob" : "wave"} size={58} />
        <div>
          <h1 className="chat-name">Levi</h1>
          <span className="chat-status" data-ai={aiOn || undefined}>{aiOn ? "AI is on" : "Simple helper"}</span>
        </div>
        <Link href="/settings" className="chat-settings button ghost tiny">Settings</Link>
      </header>

      <div className="chat-log" ref={log} aria-live="polite">
        <div className="msg">
          <Levi mood={greeting.mood} motion="still" size={40} className="msg-av" />
          <div className="bubble">
            <p><b>{greeting.hello}</b></p>
            <p>{greeting.summary}</p>
            {talk ? null : (
              <div className="chat-chips">
                <button type="button" className="chip" onClick={() => send("what's left today?")}>What&apos;s left today?</button>
                <button type="button" className="chip" onClick={() => send("how did my week go?")}>How&apos;s my week?</button>
                <button type="button" className="chip" onClick={() => send("what can you do?")}>What can you do?</button>
              </div>
            )}
          </div>
        </div>

        {messages.map((m) =>
          m.from === "me" ? (
            <div key={m.id} className="msg me">
              <div className="bubble">
                {m.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a local data URL of the photo just picked
                  <img src={m.photo} alt="Receipt photo you sent" className="chat-photo" />
                ) : m.text ? (
                  <p>{m.text}</p>
                ) : (
                  <p className="muted">Receipt photo</p>
                )}
              </div>
            </div>
          ) : (
            <div key={m.id} className="msg">
              <Levi mood={m.mood} motion="still" size={40} className="msg-av" />
              <div className="bubble">
                {m.text ? <p>{m.text}</p> : null}
                {m.care ? <CareCard /> : null}
                {m.cards?.map((card, i) => <Card key={i} card={card} onUndo={() => undo(m.id, i, card)} />)}
                {m.receipt?.ok ? (
                  <div className="chat-card">
                    <div className="chat-card-head" style={{ background: TINT.receipt }}>
                      <span className="chat-card-icon" aria-hidden="true">{ICON.receipt}</span>
                      <b>{m.receipt.merchant ?? "Receipt"}</b>
                    </div>
                    <ul className="chat-card-rows">
                      {m.receipt.items?.map((item, i) => (
                        <li key={i} className="chat-row">
                          <span>{item.name}</span>
                          {item.amountMinor ? <b>{rupees(item.amountMinor)}</b> : null}
                        </li>
                      ))}
                      <li className="chat-row"><span>Total</span><b>{rupees(m.receipt.totalMinor ?? 0)}</b></li>
                      <li className="chat-row"><span>Category</span><b>{m.receipt.category}</b></li>
                      {m.receipt.date ? <li className="chat-row"><span>Date</span><b>{m.receipt.date}</b></li> : null}
                    </ul>
                    <div className="chat-card-foot">
                      <button type="button" className="chat-btn primary" disabled={m.receipt.saved || pending} onClick={() => saveReceipt(m.id, m.receipt!)}>
                        {m.receipt.saved ? "Saved!" : `Save ${rupees(m.receipt.totalMinor ?? 0)}`}
                      </button>
                      <button type="button" className="chat-btn" disabled={m.receipt.saved} onClick={() => splitReceipt(m.receipt!)}>Split it</button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ),
        )}

        {question && !thinking ? (
          <AskBubble
            key={question.id}
            question={question}
            focus={answered}
            onLess={question.teasing ? () => {
              setQuestion({ ...question, joke: null, teasing: false, sub: "Okay, less teasing from now on." });
              void flow.current?.less().catch(() => undefined);
            } : undefined}
          />
        ) : null}

        {thinking ? (
          <div className="msg">
            <Levi mood="think" motion="still" size={40} className="msg-av" />
            <div className="bubble"><span className="typing" role="status" aria-label="Levi is thinking"><i /><i /><i /></span></div>
          </div>
        ) : null}
      </div>

      <div className="chat-quick" role="group" aria-label="Quick buttons">
        {(more ? QUICK : QUICK.slice(0, 2)).map((q) => (
          <button
            key={q.label}
            type="button"
            className="chip"
            onClick={() => {
              if (q.receipt) file.current?.click();
              else if (q.send) send(q.send);
              else {
                setText(q.fill ?? "");
                input.current?.focus();
              }
            }}
          >
            <ChipArt art={q.art} />
            {q.label}
          </button>
        ))}
        <button type="button" className="chip chip-more" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Less" : "More"}</button>
      </div>

      <form className="chat-composer" onSubmit={onSubmit}>
        <div className="chat-box">
          <button type="button" className="chat-snap" onClick={() => file.current?.click()} aria-label="Send a receipt photo" title="Send a receipt photo">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 3h14v18l-2.3-1.5L14.3 21 12 19.5 9.7 21l-2.4-1.5L5 21zM9 8h6M9 12h6M9 16h3" /></svg>
          </button>
          <input
            ref={input}
            value={text}
            onChange={(e) => type(e.target.value)}
            placeholder="Tell me what you did, or ask anything"
            aria-label="Message to Levi"
            maxLength={600}
            autoComplete="off"
            enterKeyHint="send"
          />
          <span ref={friend} className="chat-friend"><Levi mood={thinking ? "think" : text ? "happy" : "hi"} motion="still" size={34} /></span>
        </div>
        <button className="chat-send" type="submit" aria-label="Send" disabled={thinking || !text.trim()}>
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12 20 4l-4 16-4-7zM12 13l8-9" /></svg>
        </button>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
      </form>
    </section>
  );
}
