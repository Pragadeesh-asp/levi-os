import { answerUnsure, chatTurn, saveCheckIn, saveIntent, saveReasons, saveTalk } from "@/app/(app)/home/actions";
import type { ChatCard, ChatReply, FollowUp, Mood } from "@/lib/chat/cards";
import { readEveryday, type Found } from "@/lib/chat/everyday";
import { clockWord, feelWord, isGentle, longTime, MAX_SMALL_QUESTS, MOVE_NAMES, sleptMinutes, smallQuest, type Opening, type Talk, type TalkSettings } from "@/lib/chat/talk-words";
import { speak, TEASES, type Style, type VoiceKey } from "@/lib/chat/voice";
import type { Answer, View } from "./CheckIn";

/** What the conversation needs from the screen. */
export interface Screen {
  /** Shows a question and waits. Never settles when the player types something else instead. */
  ask: (question: { say: string; joke?: string | null; teasing?: boolean; sub?: string; view: View }, told: (answer: Answer) => string) => Promise<Answer | null>;
  reply: (reply: ChatReply) => void;
  /** Runs something on the server while Levi thinks. */
  work: <T>(job: () => Promise<T>) => Promise<T>;
  /** Cards saved along the way, shown together at the end. */
  keep: (cards: ChatCard[]) => void;
  flush: () => ChatCard[];
}

type Option = { label: string; value: string; main?: boolean };

const QUICK_SPENDS = ["food", "coffee", "groceries", "transport", "shopping", "bills", "health", "other"];
const REST = "You have told me about some hard days. Rest if you can, or talk to someone you trust.";
const said = (answer: Answer) => answer.text ?? "";
const saved = (reply: ChatReply) => reply.cards.some((card) => card.tone === "saved");
const inRupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

/** One visit's conversation with Levi: one question at a time, every one of them skippable. */
export class CheckInFlow {
  settings: TalkSettings;
  care = false;
  private recent: number[];
  private turn: number;
  private taken: string[] = [];
  private offered = false;

  constructor(
    private readonly talk: Talk,
    private readonly name: string | null,
    private readonly spends: string[],
    private readonly screen: Screen,
  ) {
    this.settings = { ...talk.settings };
    this.recent = [...talk.recent];
    this.turn = talk.seed;
  }

  private get gentle() {
    return this.care || isGentle(this.recent);
  }

  private line(key: VoiceKey, data: Record<string, string> = {}) {
    this.turn += 1;
    return speak(key, { ...this.settings, gentle: this.gentle, name: this.name, part: this.talk.part }, this.turn, data);
  }

  private say(text: string, mood: Mood, cards: ChatCard[] = []) {
    this.screen.reply({ text, mood, cards });
  }

  private async pick(key: VoiceKey, options: Option[], more: { sub?: string; skip?: boolean; data?: Record<string, string> } = {}): Promise<string | null> {
    const { line, joke, teasing } = this.line(key, more.data);
    const answer = await this.screen.ask({ say: line, joke, teasing, sub: more.sub, view: { kind: "choice", options, skip: more.skip ?? true } }, said);
    return answer?.value ?? null;
  }

  /** Saves without a bubble of its own: the cards are shown together at the end, each with Undo. */
  private async quiet(job: () => Promise<ChatReply>): Promise<string | null> {
    const reply = await this.screen.work(job);
    this.remember(reply);
    const cards = reply.cards.filter((card) => card.tone === "saved");
    if (cards.length) this.screen.keep(cards);
    else this.screen.reply(reply);
    return cards[0]?.undo?.id ?? null;
  }

  private remember(reply: ChatReply) {
    if (reply.felt) this.recent = [...this.recent, ...reply.felt].slice(-2);
  }

  async start(opening: Opening): Promise<void> {
    switch (opening) {
      case "first":
        await this.setUp();
        return this.talk.part === "morning" ? this.morning() : this.today();
      case "morning":
        return this.morning();
      case "day":
        return this.today();
      case "night":
        return this.night();
      case "away": {
        const go = await this.pick("away", [{ label: "Start with today", value: "go", main: true }, { label: "Just looking", value: "look" }], { sub: "Nothing to catch up on. Let's just do today.", skip: false });
        return go === "go" ? this.today() : this.look();
      }
      default:
        return this.menu(opening);
    }
  }

  /** Asked once. Everything here can be changed in Settings. */
  private async setUp() {
    const { ask } = this.screen;
    const choose = (say: string, sub: string | undefined, options: Option[]) => ask({ say, sub, view: { kind: "choice", options, skip: true } }, said);
    const style = await ask({ say: "How should I talk to you?", sub: "You walked 3 km, and I say…", view: { kind: "styles", now: this.settings.style } }, said);
    if (style?.value) this.settings.style = style.value as Style;
    const tease = await choose("How much teasing is okay?", "Never about your body, looks, family, faith, health or money trouble. It stops when you feel bad.", TEASES.map((label, i) => ({ label, value: String(i) })));
    if (tease?.value) this.settings.tease = Number(tease.value);
    const words = await choose("Which English is easier for you?", undefined, [{ label: "Simple words", value: "yes" }, { label: "Normal English", value: "no" }]);
    if (words) this.settings.simple = words.value === "yes";
    const times = await ask(
      { say: "When do you usually sleep and wake up?", view: { kind: "times", bed: this.settings.bed, wake: this.settings.wake, labels: ["Sleep", "Wake up"] } },
      (a) => `${clockWord(a.bed ?? 0)} to ${clockWord(a.wake ?? 0)}`,
    );
    if (times?.bed !== undefined && times.wake !== undefined) Object.assign(this.settings, { bed: times.bed, wake: times.wake });
    const { style: voice, tease: teasing, simple, bed, wake } = this.settings;
    const { ok } = await this.screen.work(() => saveTalk({ style: voice, tease: teasing, simple, bed, wake }));
    this.say(ok ? "Got it! You can change this in Settings any time." : "I couldn't save that just now, so I'll ask again next time.", ok ? "cheer" : "shy");
  }

  private async morning() {
    const up = await this.pick("woke", [{ label: "Yes, just now", value: "now", main: true }, { label: "Earlier", value: "earlier" }, { label: "Not now", value: "later" }], { skip: false });
    if (up === "later") return this.menu("bye");
    const { line, joke, teasing } = this.line("sleep");
    const times = await this.screen.ask(
      { say: line, joke, teasing, view: { kind: "times", bed: this.settings.bed, wake: this.settings.wake, labels: ["Slept at", "Woke at"] } },
      (a) => `Slept ${clockWord(a.bed ?? 0)}, woke ${clockWord(a.wake ?? 0)}`,
    );
    if (times) {
      const { bed = null, wake = null } = times;
      const minutes = sleptMinutes(bed, wake);
      const quality = minutes ? await this.pick("slept", [{ label: "Good", value: "3" }, { label: "Okay", value: "2" }, { label: "Bad", value: "1" }], { data: { h: longTime(minutes) } }) : null;
      await this.quiet(() => saveCheckIn({ kind: "sleep", bed, wake, quality: quality ? Number(quality) : null }, this.care));
    }
    return this.today();
  }

  /** Body, mind, why, and the one main thing. */
  private async today() {
    await this.feelings();
    if (!this.talk.goal) {
      const { line, joke, teasing } = this.line("goal");
      const { oldGoal, open } = this.talk;
      const ideas = [...new Set([oldGoal, ...open].filter((title): title is string => !!title))].slice(0, 4);
      const goal = await this.screen.ask({ say: line, joke, teasing, sub: oldGoal ? `Waiting from yesterday: ${oldGoal}` : undefined, view: { kind: "text", hint: "For example: study 1 hour", ideas } }, said);
      if (goal?.text) await this.quiet(() => saveCheckIn({ kind: "goal", title: goal.text }, this.care));
    }
    const day = await this.screen.work(() => chatTurn("what's left today?", [], this.care));
    this.say(this.gentle ? this.kindly() : this.line("plan").line, "happy", [...this.screen.flush(), ...day.cards]);
  }

  private kindly() {
    const { line } = this.line("low");
    return this.talk.lowDays ? `${line} ${REST}` : line;
  }

  private async feel(part: "body" | "mind" | "day", say: ReturnType<typeof speak>, more: { reasons?: string[]; note?: string; sub?: string } = {}): Promise<string | null> {
    const name = { body: "Body", mind: "Mind", day: "The day" }[part];
    const answer = await this.screen.ask({ say: say.line, joke: say.joke, teasing: say.teasing, sub: more.sub, view: { kind: "slider", part } }, (a) => `${name}: ${feelWord(a.score ?? 0).toLowerCase()}`);
    if (answer?.score === undefined) return null;
    return this.quiet(() => saveCheckIn({ kind: "feel", part, score: answer.score, reasons: more.reasons, note: more.note }, this.care));
  }

  /** Both sliders, then why. False when both were skipped. */
  private async feelings(): Promise<boolean> {
    const body = await this.feel("body", this.line("body"));
    const mind = await this.feel("mind", this.line("mind"));
    const ids = [body, mind].filter((id): id is string => id !== null);
    if (!ids.length) return false;
    const why = this.line("why");
    const picked = await this.screen.ask({ say: why.line, teasing: why.teasing, sub: "Pick as many as you like", view: { kind: "reasons" } }, (a) => (a.reasons ?? []).join(", "));
    if (picked?.reasons) await this.screen.work(() => saveReasons(ids, picked.reasons));
    return true;
  }

  private async menu(key: "back" | "soon" | "bye"): Promise<void> {
    const choice = await this.pick(
      key,
      [
        { label: "Did something", value: "did" },
        { label: "Spent", value: "spent" },
        { label: "Moved", value: "moved" },
        { label: "Feeling", value: "feeling" },
        { label: "Just looking", value: "look" },
      ],
      { skip: false },
    );
    if (choice === "did") return this.did();
    if (choice === "spent") return this.spent();
    if (choice === "moved") return this.moved();
    if (choice === "look") return this.look();
    if (!(await this.feelings())) return this.menu("bye");
    this.say(this.gentle ? this.kindly() : this.line("felt").line, "happy", this.screen.flush());
    await this.quest();
  }

  private async look() {
    return this.react(await this.screen.work(() => chatTurn("what's left today?", [], this.care)));
  }

  private async did(): Promise<void> {
    const { line, joke, teasing } = this.line("did");
    const answer = await this.screen.ask({ say: line, joke, teasing, view: { kind: "text", hint: "Or write it here", ideas: this.talk.open.slice(0, 6) } }, said);
    const text = answer?.text;
    if (!text) return this.menu("bye");
    if (answer.idea) {
      const reply = await this.screen.work(() => saveIntent({ type: "mission_done", title: text }));
      return this.react({ ...reply, next: { kind: "after", part: "mind", what: text.slice(0, 60) } });
    }
    const read = readEveryday(text);
    const known = read.danger || read.items.length > 0;
    return this.react(await this.screen.work(() => (known ? chatTurn(text, [], this.care) : saveCheckIn({ kind: "did", note: text }, this.care))), text);
  }

  private async spent(): Promise<void> {
    const categories = this.spends.length ? [...new Set([...this.spends.slice(0, 8), "other"])] : QUICK_SPENDS;
    const answer = await this.screen.ask(
      { say: this.settings.simple ? "How much money did you spend?" : "How much did you spend, and on what?", view: { kind: "spent", categories } },
      (a) => `${inRupees(a.amount ?? 0)} on ${a.value === "other" ? "something" : a.value}`,
    );
    if (!answer?.amount) return this.menu("bye");
    const what = `${inRupees(answer.amount)} on ${answer.value === "other" ? "something" : answer.value}`;
    const reply = await this.screen.work(() => saveIntent({ type: "expense", amount: answer.amount, category: answer.value }));
    const { line, joke } = this.line("spent", { what });
    return this.react({ ...reply, text: saved(reply) ? [line, joke].filter(Boolean).join(" ") : reply.text, next: { kind: "worth", part: "mind", what } });
  }

  private async moved(): Promise<void> {
    const answer = await this.screen.ask(
      { say: this.settings.simple ? "What exercise did you do?" : "How did you move?", view: { kind: "moved" } },
      (a) => [MOVE_NAMES[a.value ?? "walk"], a.km && `${a.km} km`, a.minutes && `${a.minutes} min`].filter(Boolean).join(", "),
    );
    if (!answer) return this.menu("bye");
    return this.react(await this.screen.work(() => saveCheckIn({ kind: "move", activity: answer.value, meters: answer.km ? answer.km * 1000 : null, minutes: answer.minutes }, this.care)));
  }

  /** Shows a reply, then asks whatever it leaves open. `line` is the message it answers. */
  async react(reply: ChatReply, line = ""): Promise<void> {
    this.remember(reply);
    if (reply.care) this.care = true;
    if (reply.text || reply.cards.length) this.screen.reply(reply);
    if (reply.care) return;
    if (reply.askAi && line) return this.offerAi(line);
    let next = saved(reply) ? reply.next : undefined;
    for (const found of reply.unsure ?? []) next = (await this.unsure(found)) ?? next;
    if (next) return this.after(next);
    if (reply.felt) await this.quest();
  }

  private async after(next: FollowUp): Promise<void> {
    if (next.kind === "worth") {
      const worth = await this.pick("happy", [{ label: "Yes", value: "1" }, { label: "It's okay", value: "0" }, { label: "Not really", value: "-1" }], { sub: next.what });
      if (worth) await this.quiet(() => saveCheckIn({ kind: "feel", part: "spend", score: Number(worth), note: next.what }, this.care));
    } else {
      await this.feel(next.part, this.line("after"), { reasons: [next.what] });
    }
    const cards = this.screen.flush();
    if (cards.length) this.say(this.line(this.gentle ? "low" : "felt").line, "happy", cards);
    if (!(await this.quest()) && !cards.length) this.say(this.line("bye").line, "happy");
  }

  /** One small thing that fits the energy: once a visit, three times a day at most, never on a bad one. */
  private async quest(): Promise<boolean> {
    if (this.offered || this.gentle || this.talk.quests.length + this.taken.length >= MAX_SMALL_QUESTS) return false;
    this.offered = true;
    for (let i = 0; i < 4; i += 1) {
      const quest = smallQuest(this.recent, [...this.talk.quests, ...this.taken], this.talk.seed + i);
      if (!quest) return i > 0;
      const answer = await this.pick("quest", [{ label: "Yes, add it", value: "yes", main: true }, { label: "Another", value: "other" }, { label: "No thanks", value: "no" }], { sub: quest, skip: false });
      if (answer === "other") continue;
      if (answer === "yes") {
        this.taken.push(quest);
        const reply = await this.screen.work(() => saveIntent({ type: "mission_add", title: quest }));
        this.screen.reply(saved(reply) ? { ...reply, text: this.line("questyes").line, mood: "cheer" } : reply);
      } else this.say(this.line("bye").line, "happy");
      return true;
    }
    return true;
  }

  /** "Did you mean…?" The answer is remembered for the next message like it. */
  private async unsure(found: Found): Promise<FollowUp | undefined> {
    const n = found.n ?? 0;
    const meanings: Record<NonNullable<Found["kind"]>, Option[]> = {
      unit: [{ label: `${n} km`, value: "km" }, { label: `${n} minutes`, value: "min" }],
      how: ["walk", "run", "jog", "cycle"].map((how) => ({ label: `${MOVE_NAMES[how]}, ${found.km} km`, value: how })),
      number: [{ label: `I spent ${inRupees(n)}${found.note ? ` on ${found.note}` : ""}`, value: "spend" }, { label: "Something I did", value: "done" }],
      what: [{ label: "Something I did", value: "done" }, { label: "How I feel", value: "note" }, { label: "Something to do", value: "plan" }],
    };
    const options = [...meanings[found.kind ?? "what"], { label: "Don't save it", value: "no" }];
    const kind = await this.pick("unsure", options, { sub: `“${found.raw}”`, skip: false });
    if (!kind || kind === "no") return undefined;
    if (kind === "note") {
      await this.feel("mind", this.line("mind"), { reasons: found.why, note: found.raw });
      const cards = this.screen.flush();
      if (cards.length) this.say(this.line(this.gentle ? "low" : "felt").line, "happy", cards);
      return undefined;
    }
    const reply = await this.screen.work(() => answerUnsure(found.raw, kind, this.care));
    this.screen.reply(reply);
    return reply.next;
  }

  private async offerAi(line: string): Promise<void> {
    const on = await this.screen.ask(
      {
        say: "Turn on AI help?",
        sub: "Messages like this one then go to an AI company, with your name, level and the names of your missions, habits, subjects and spending categories. Your saved mood, sleep, money and journal are not sent.",
        view: { kind: "choice", options: [{ label: "Turn it on", value: "on", main: true }, { label: "Not now", value: "no" }] },
      },
      said,
    );
    if (on?.value !== "on") return;
    const { ok } = await this.screen.work(() => saveTalk({ ai: true }));
    if (!ok) return this.say("I couldn't turn that on just now.", "shy");
    this.settings.ai = true;
    return this.react(await this.screen.work(() => chatTurn(line, [], this.care)));
  }

  private async night() {
    const { goal } = this.talk;
    let key: VoiceKey = goal?.done ? "goalyes" : "day";
    let left = "";
    if (goal && !goal.done) {
      left = goal.title;
      const done = await this.pick("night", [{ label: "Yes", value: "yes", main: true }, { label: "Partly", value: "part" }, { label: "No", value: "no" }], { sub: goal.title });
      if (done === "yes") {
        left = "";
        key = "goalyes";
        await this.quiet(() => saveIntent({ type: "mission_done", title: goal.title }));
      } else if (done) key = done === "part" ? "goalpart" : "goalno";
    }
    await this.feel("day", this.line(key));
    const good = this.line("good");
    const thing = await this.screen.ask({ say: good.line, joke: good.joke, teasing: good.teasing, view: { kind: "text", hint: "Anything small counts" } }, said);
    if (thing?.text) {
      const text = thing.text;
      if (readEveryday(text).danger) return this.react(await this.screen.work(() => chatTurn(text, [], this.care)));
      await this.quiet(() => saveIntent({ type: "journal", field: "grateful", text }));
    }
    const tomorrow = this.line("tomorrow");
    const next = await this.screen.ask({ say: tomorrow.line, joke: tomorrow.joke, teasing: tomorrow.teasing, view: { kind: "text", hint: "One thing for tomorrow", value: left } }, said);
    if (next?.text) await this.quiet(() => saveIntent({ type: "mission_add", title: next.text, date: "tomorrow" }));
    const { line } = this.line("sleepwell");
    this.say(this.talk.lowDays && this.gentle ? `${line} ${REST}` : line, "happy", this.screen.flush());
  }

  /** "Too much": one step less teasing, at once and from now on. */
  async less() {
    this.settings.tease = Math.max(0, this.settings.tease - 1);
    await saveTalk({ tease: this.settings.tease });
  }
}
