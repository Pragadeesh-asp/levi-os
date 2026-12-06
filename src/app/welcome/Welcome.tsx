"use client";

import { useActionState, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Levi } from "@/components/Levi";
import { iconPath } from "@/lib/categories";
import type { Mood } from "@/lib/chat/cards";
import { finishWelcome, skipWelcome } from "./actions";

type Area = "money" | "habits" | "study" | "missions" | "journal";
type Step = "name" | "areas" | "money" | "habits" | "study" | "done";

const AREAS: { key: Area; label: string; hint: string }[] = [
  { key: "money", label: "Track my spending", hint: "Quick buttons for what you buy most" },
  { key: "habits", label: "Build habits", hint: "Streaks for the things you do daily" },
  { key: "study", label: "Study and learn", hint: "Time spent on each subject" },
  { key: "missions", label: "Daily to-dos", hint: "Missions that earn XP" },
  { key: "journal", label: "Journal and mood", hint: "A line a day, what you're grateful for" },
];
const HABIT_IDEAS = ["Workout", "Read 20 minutes", "Drink 8 glasses of water", "Meditate", "Sleep before 11", "Walk 5,000 steps", "No junk food", "Practise music", "Wake up early", "Journal"];
const SUBJECT_IDEAS = ["Maths", "Physics", "Chemistry", "Biology", "English", "Coding", "History", "A new language", "Music", "Drawing"];

const SAY: Record<Step, [Mood, string]> = {
  name: ["hi", "Hi! I'm Levi, your levelling buddy. What should I call you?"],
  areas: ["happy", "What do you want to level up? Pick as many as you like."],
  money: ["think", "What do you spend on most? These become your big buttons."],
  habits: ["cheer", "Which habits should we build? Streaks start today!"],
  study: ["think", "What are you studying? I'll keep track of your time."],
  done: ["cheer", "All set! Your LEVI is ready. Let's go!"],
};

type Idea = { value: string; label: string; icon?: string; color?: string };

/** A pick-many list of chips plus a box to add your own. */
function Chips({ id, ideas, picked, setPicked, label, placeholder, max }: { id: string; ideas: Idea[]; picked: string[]; setPicked: (next: string[]) => void; label: string; placeholder: string; max: number }) {
  const [own, setOwn] = useState("");
  const toggle = (value: string) => setPicked(picked.includes(value) ? picked.filter((p) => p !== value) : picked.length < max ? [...picked, value] : picked);
  const extra = picked.filter((p) => !ideas.some((i) => i.value === p));
  const add = () => {
    const value = own.replace(/\s+/g, " ").trim();
    if (value && !picked.some((p) => p.toLowerCase() === value.toLowerCase()) && picked.length < max) setPicked([...picked, value]);
    setOwn("");
  };
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      add();
    }
  };
  return (
    <div className="welcome-chips-wrap">
      <div className="welcome-chips" role="group" aria-label={label}>
        {[...ideas, ...extra.map((e): Idea => ({ value: e, label: e }))].map((idea) => (
          <button key={idea.value} type="button" className="welcome-chip" aria-pressed={picked.includes(idea.value)} style={idea.color ? ({ "--qs": idea.color } as CSSProperties) : undefined} onClick={() => toggle(idea.value)}>
            {idea.icon ? (
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={iconPath(idea.icon)} /></svg>
            ) : null}
            {idea.label}
          </button>
        ))}
      </div>
      <div className="welcome-own">
        <label htmlFor={`${id}-own`} className="sr-only">Add your own</label>
        <input id={`${id}-own`} value={own} maxLength={40} onChange={(e) => setOwn(e.target.value)} onKeyDown={onKey} placeholder={placeholder} autoComplete="off" />
        <button type="button" className="button secondary" onClick={add} disabled={!own.trim()}>Add</button>
      </div>
      <p className="faint">{picked.length ? `${picked.length} picked` : "Nothing picked yet: that's fine too."}</p>
    </div>
  );
}

export function Welcome({ name: startName, spendIdeas }: { name: string; spendIdeas: { name: string; label: string; icon: string; color: string }[] }) {
  const [name, setName] = useState(startName);
  const [areas, setAreas] = useState<Area[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [habits, setHabits] = useState<string[]>([]);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [step, setStep] = useState<Step>("name");
  const [state, action, saving] = useActionState(finishWelcome, null);

  const flow: Step[] = ["name", "areas", ...(["money", "habits", "study"] as const).filter((a) => areas.includes(a)), "done"];
  const at = flow.indexOf(step);
  const next = () => setStep(flow[Math.min(at + 1, flow.length - 1)]);
  const back = () => setStep(flow[Math.max(at - 1, 0)]);
  const [mood, bubble] = SAY[step];

  return (
    <main className="login-screen welcome-screen">
      <div className="login-stage" aria-hidden="true">
        <div className="login-hero">
          <Levi mood={mood} motion={step === "done" ? "jump" : "wave"} className="login-levi" />
          <p className="login-logo">LEVI LEVELING</p>
          <span className="login-tag">Make it yours</span>
        </div>
      </div>

      <section className="login-panel welcome-panel">
        <p className="login-bubble" role="status">{bubble}</p>
        <ol className="welcome-steps" aria-label="Progress">
          {flow.map((s, i) => (
            <li key={s} aria-current={s === step ? "step" : undefined} className={i < at ? "done" : undefined}>
              <span className="sr-only">Step {i + 1} of {flow.length}</span>
            </li>
          ))}
        </ol>

        {step === "name" ? (
          <div className="stack-sm">
            <h1>Welcome, new player!</h1>
            <div className="login-field">
              <label htmlFor="welcome-name">Your name or nickname</label>
              <div className="login-box">
                <input id="welcome-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && next()} placeholder="What Levi calls you" autoComplete="nickname" autoFocus />
              </div>
            </div>
          </div>
        ) : null}

        {step === "areas" ? (
          <div className="stack-sm">
            <h1>What do you want to level up?</h1>
            <div className="welcome-areas" role="group" aria-label="What you want to level up">
              {AREAS.map((a) => (
                <button key={a.key} type="button" className="welcome-area" aria-pressed={areas.includes(a.key)} onClick={() => setAreas(areas.includes(a.key) ? areas.filter((x) => x !== a.key) : [...areas, a.key])}>
                  <b>{a.label}</b>
                  <span>{a.hint}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {step === "money" ? (
          <div className="stack-sm">
            <h1>What do you spend on most?</h1>
            <Chips id="spend" label="Spending categories" ideas={spendIdeas.map((s) => ({ value: s.name, label: s.label, icon: s.icon, color: s.color }))} picked={categories} setPicked={setCategories} placeholder="Your own, like Hot Wheels" max={16} />
          </div>
        ) : null}

        {step === "habits" ? (
          <div className="stack-sm">
            <h1>Habits to build</h1>
            <Chips id="habit" label="Habits" ideas={HABIT_IDEAS.map((h) => ({ value: h, label: h }))} picked={habits} setPicked={setHabits} placeholder="Your own habit" max={10} />
          </div>
        ) : null}

        {step === "study" ? (
          <div className="stack-sm">
            <h1>What are you studying?</h1>
            <Chips id="subject" label="Subjects" ideas={SUBJECT_IDEAS.map((s) => ({ value: s, label: s }))} picked={subjects} setPicked={setSubjects} placeholder="Your own subject" max={10} />
          </div>
        ) : null}

        {step === "done" ? (
          <form action={action} className="stack-sm">
            <h1>{name.trim() ? `You're all set, ${name.trim()}!` : "You're all set!"}</h1>
            <ul className="welcome-summary">
              {categories.length ? <li><b>{categories.length}</b> spending buttons</li> : null}
              {habits.length ? <li><b>{habits.length}</b> habit{habits.length === 1 ? "" : "s"} to build</li> : null}
              {subjects.length ? <li><b>{subjects.length}</b> subject{subjects.length === 1 ? "" : "s"} to study</li> : null}
              <li>Talk to Levi on Home: “spent 300 on {categories[0] ?? "lunch"}”, “did my {habits[0]?.toLowerCase() ?? "workout"}”.</li>
              <li>Change any of it later: Money → Edit buttons, Habits, Learning.</li>
            </ul>
            <input type="hidden" name="name" value={name} />
            <input type="hidden" name="timeZone" value={Intl.DateTimeFormat().resolvedOptions().timeZone} />
            {categories.map((c) => <input key={c} type="hidden" name="category" value={c} />)}
            {habits.map((h) => <input key={h} type="hidden" name="habit" value={h} />)}
            {subjects.map((s) => <input key={s} type="hidden" name="subject" value={s} />)}
            <button className="login-go" type="submit" disabled={saving}>{saving ? "SETTING UP…" : "START LEVELING!"}</button>
            {state?.error ? <p className="notice error" role="alert">{state.error}</p> : null}
          </form>
        ) : null}

        <div className="welcome-nav">
          {at > 0 ? <button type="button" className="button secondary" onClick={back}>Back</button> : <span />}
          {step !== "done" ? <button type="button" className="button" onClick={next}>Next</button> : null}
        </div>
        <form action={skipWelcome}>
          <button type="submit" className="button ghost tiny">Skip for now</button>
        </form>
      </section>
    </main>
  );
}
