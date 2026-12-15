"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Levi, type Face } from "@/components/Levi";
import { STYLES, type Style } from "@/lib/chat/voice";
import { feelWord, MOVE_NAMES, toMinute, toTime, WHYS } from "@/lib/chat/talk-words";
import { buzz } from "@/lib/lively";

/** What one question offers as its answer. */
export type View =
  | { kind: "choice"; options: { label: string; value: string; main?: boolean }[]; skip?: boolean }
  | { kind: "styles"; now: Style }
  | { kind: "times"; bed: number; wake: number; labels: [string, string] }
  | { kind: "slider"; part: "body" | "mind" | "day" }
  | { kind: "reasons" }
  | { kind: "text"; hint: string; ideas?: string[]; value?: string }
  | { kind: "spent"; categories: string[] }
  | { kind: "moved" };

/** One answer. A chip in a text question gives `idea` as well as its `text`. */
export interface Answer {
  value?: string;
  idea?: string;
  text?: string;
  score?: number;
  reasons?: string[];
  bed?: number;
  wake?: number;
  amount?: number;
  km?: number | null;
  minutes?: number | null;
}

export interface Question {
  id: string;
  say: string;
  joke?: string | null;
  /** Levi is teasing here, so "Too much" is offered. */
  teasing?: boolean;
  sub?: string;
  view: View;
  /** Null when it was skipped. */
  answer: (answer: Answer | null) => void;
}

type OnAnswer = (answer: Answer | null) => void;

const faceFor = (score: number): Face => (score <= -2 ? "sad" : score < 0 ? "low" : score === 0 ? "hi" : score < 3 ? "happy" : "cheer");

function Foot({ onSkip, onNext, label = "Next" }: { onSkip: () => void; onNext?: () => void; label?: string }) {
  return (
    <div className="ask-foot">
      <button type={onNext ? "button" : "submit"} className="chat-btn primary" onClick={onNext}>{label}</button>
      <button type="button" className="ask-quiet" onClick={onSkip}>Skip</button>
    </div>
  );
}

/** A slider in the app's own ink, with Levi's face following it. */
function FeelSlider({ part, onAnswer }: { part: "body" | "mind" | "day"; onAnswer: OnAnswer }) {
  const [value, setValue] = useState(0);
  const score = Math.round(value) || 0;
  const word = feelWord(value);
  return (
    <div className="feel" style={{ "--at": `${((value + 3) / 6) * 100}%`, "--size": 1 + value / 14 } as CSSProperties}>
      <div className="feel-face" aria-hidden="true"><Levi mood={faceFor(score)} motion="still" size={92} /></div>
      <p className="feel-word" aria-hidden="true">{word}</p>
      <input
        type="range"
        min={-3}
        max={3}
        step={0.1}
        value={value}
        aria-label={part === "body" ? "How your body feels" : part === "day" ? "How the day was" : "How your mind feels"}
        aria-valuetext={word}
        onChange={(e) => {
          const next = Number(e.target.value);
          if ((Math.round(next) || 0) !== score) buzz("key");
          setValue(next);
        }}
        onKeyDown={(e) => {
          // A key press moves one whole step, not a tenth.
          const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
          if (!by) return;
          e.preventDefault();
          setValue(Math.max(-3, Math.min(3, score + by)));
        }}
      />
      <div className="feel-ends"><span>Very bad</span><span>Very good</span></div>
      <Foot onSkip={() => onAnswer(null)} onNext={() => onAnswer({ score })} label="Save" />
    </div>
  );
}

function numberIn(form: FormData, name: string): number | null {
  const n = Number(String(form.get(name) ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function Controls({ view, onAnswer }: { view: View; onAnswer: OnAnswer }) {
  const [picked, setPicked] = useState<string[]>(view.kind === "moved" ? ["walk"] : []);
  const toggle = (value: string) => setPicked((all) => (all.includes(value) ? all.filter((v) => v !== value) : [...all, value]));
  /** `read` gives undefined while something needed is still empty: the first field gets the focus. */
  const submit = (read: (form: FormData) => Answer | undefined) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const answer = read(new FormData(event.currentTarget));
    if (answer) onAnswer(answer);
    else event.currentTarget.querySelector("input")?.focus();
  };

  switch (view.kind) {
    case "choice":
      return (
        <div className="ask-row">
          {view.options.map((o) => (
            <button key={o.value} type="button" className={o.main ? "chat-btn primary" : "chat-btn"} onClick={() => onAnswer({ value: o.value, text: o.label })}>{o.label}</button>
          ))}
          {view.skip ? <button type="button" className="ask-quiet" onClick={() => onAnswer(null)}>Skip</button> : null}
        </div>
      );
    case "styles":
      return (
        <div className="ask-styles">
          {(Object.keys(STYLES) as Style[]).map((s) => (
            <button key={s} type="button" aria-pressed={s === view.now} onClick={() => onAnswer({ value: s, text: STYLES[s].name })}>
              <b>{STYLES[s].name}</b>
              <span>{STYLES[s].example}</span>
            </button>
          ))}
        </div>
      );
    case "times":
      return (
        <form
          onSubmit={submit((form) => {
            const bed = toMinute(String(form.get("bed")));
            const wake = toMinute(String(form.get("wake")));
            return bed === null || wake === null ? undefined : { bed, wake };
          })}
        >
          <div className="ask-pair">
            <label>{view.labels[0]}<input type="time" name="bed" defaultValue={toTime(view.bed)} required /></label>
            <label>{view.labels[1]}<input type="time" name="wake" defaultValue={toTime(view.wake)} required /></label>
          </div>
          <Foot onSkip={() => onAnswer(null)} />
        </form>
      );
    case "slider":
      return <FeelSlider part={view.part} onAnswer={onAnswer} />;
    case "reasons":
      return (
        <>
          <div className="ask-row">
            {WHYS.map((w) => <button key={w} type="button" className="chip" aria-pressed={picked.includes(w)} onClick={() => toggle(w)}>{w}</button>)}
          </div>
          <Foot onSkip={() => onAnswer(null)} onNext={() => onAnswer(picked.length ? { reasons: picked } : null)} />
        </>
      );
    case "text":
      return (
        <form
          onSubmit={submit((form) => {
            const text = String(form.get("text") ?? "").replace(/\s+/g, " ").trim();
            return text ? { text } : undefined;
          })}
        >
          {view.ideas?.length ? (
            <div className="ask-row">
              {view.ideas.map((idea) => <button key={idea} type="button" className="chip" onClick={() => onAnswer({ idea, text: idea })}>{idea}</button>)}
            </div>
          ) : null}
          <input type="text" name="text" maxLength={200} placeholder={view.hint} aria-label={view.hint} defaultValue={view.value} autoComplete="off" />
          <Foot onSkip={() => onAnswer(null)} />
        </form>
      );
    case "spent":
      return (
        <form
          noValidate
          onSubmit={submit((form) => {
            const amount = numberIn(form, "amount");
            return amount ? { amount, value: picked[0] ?? "other" } : undefined;
          })}
        >
          <label>Amount in rupees<input type="number" name="amount" inputMode="decimal" min={0} step="any" placeholder="250" /></label>
          <div className="ask-row">
            {view.categories.map((c) => <button key={c} type="button" className="chip" aria-pressed={picked[0] === c} onClick={() => setPicked([c])}>{c}</button>)}
          </div>
          <Foot onSkip={() => onAnswer(null)} label="Save" />
        </form>
      );
    case "moved":
      return (
        <form noValidate onSubmit={submit((form) => ({ value: picked[0], km: numberIn(form, "km"), minutes: numberIn(form, "minutes") }))}>
          <div className="ask-row">
            {Object.entries(MOVE_NAMES).map(([key, name]) => <button key={key} type="button" className="chip" aria-pressed={picked[0] === key} onClick={() => setPicked([key])}>{name}</button>)}
          </div>
          <div className="ask-pair">
            <label>Kilometres<input type="number" name="km" inputMode="decimal" min={0} step="any" placeholder="3" /></label>
            <label>Minutes<input type="number" name="minutes" inputMode="numeric" min={0} placeholder="30" /></label>
          </div>
          <Foot onSkip={() => onAnswer(null)} label="Save" />
        </form>
      );
  }
}

/** The question Levi is asking now, as the last bubble of the chat. */
export function AskBubble({ question, focus, onLess }: { question: Question; focus: boolean; onLess?: () => void }) {
  const bubble = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // After an answer the next question takes the focus, so keys and screen readers carry on from it.
    if (focus) bubble.current?.focus({ preventScroll: true });
  }, [focus]);
  return (
    <div className="msg ask">
      <Levi mood="hi" motion="still" size={40} className="msg-av" />
      <div className="bubble" ref={bubble} tabIndex={-1} role="group" aria-label={question.say}>
        <p><b>{question.say}</b></p>
        {question.sub ? <p className="ask-sub">{question.sub}</p> : null}
        {question.joke ? <p className="ask-joke">{question.joke}</p> : null}
        <Controls view={question.view} onAnswer={question.answer} />
        {onLess ? <button type="button" className="ask-quiet ask-less" onClick={onLess}>Too much</button> : null}
      </div>
    </div>
  );
}

/** Where to get help now. Never with a joke, and nothing is asked after it. */
export function CareCard() {
  return (
    <div className="chat-card">
      <div className="chat-card-head" style={{ background: "#ffe6f1" }}>
        <span className="chat-card-icon" aria-hidden="true">♥</span>
        <b>Talk to someone now</b>
      </div>
      <ul className="chat-card-rows">
        <li><b>Tele-MANAS: 14416</b><br />Free, day and night, in many Indian languages</li>
        <li><b>In danger right now: 112</b><br />In another country, call your local emergency number</li>
      </ul>
      <div className="chat-card-foot">
        <a className="chat-btn primary" href="tel:14416">Call 14416</a>
        <a className="chat-btn" href="tel:112">Call 112</a>
      </div>
    </div>
  );
}
