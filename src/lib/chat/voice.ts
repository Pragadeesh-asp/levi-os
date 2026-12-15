/**
 * Everything Levi says around a check-in, in each way of speaking. Written in advance: no AI.
 * Jokes are about sofas, alarms and excuses; never about the body, looks, family, faith, health
 * or having no money, and there are none at all while the player feels bad.
 */
export type Style = "friendly" | "genz" | "calm" | "coach" | "roast" | "straight";

/** The name of each way of speaking, and how it sounds. */
export const STYLES: Record<Style, { name: string; example: string }> = {
  friendly: { name: "Friendly", example: "Nice, 3 km! I added it to your progress. How do you feel now?" },
  genz: { name: "Gen Z", example: "3 km?? ok main character. Added. What’s the vibe now?" },
  calm: { name: "Calm", example: "3 km, saved. Take a breath. How does your body feel?" },
  coach: { name: "Coach", example: "3 km done. That counts. How are the legs?" },
  roast: { name: "Funny / roast", example: "3 km! Your sofa has reported you missing. Still alive?" },
  straight: { name: "Straight", example: "Saved: walk, 3 km. Feeling?" },
};
export const isStyle = (value: unknown): value is Style => typeof value === "string" && Object.hasOwn(STYLES, value);
export const TEASES = ["No jokes", "A little", "Go for it"] as const;

export type VoiceKey = "hello" | "woke" | "sleep" | "slept" | "body" | "mind" | "why" | "goal" | "plan" | "back" | "soon" | "did" | "saved" | "moved" | "spent" | "after" | "happy" | "felt" | "low" | "quest" | "questyes" | "bye" | "night" | "day" | "goalyes" | "goalpart" | "goalno" | "good" | "tomorrow" | "sleepwell" | "away" | "unsure" | "nothing" | "hi";

const LINES: Record<VoiceKey, Partial<Record<Style, string>> & { friendly: string }> = {
  hello: { friendly: 'Good {part}{name}!|Hey{name}, good {part}!', genz: 'gm{name}, we’re up|rise and shine{name}', calm: 'Good {part}{name}.|Hello{name}. Take your time.', coach: 'Good {part}{name}. Let’s go.|New day{name}. Ready?', roast: 'Look who’s awake{name}!|It lives! Good {part}{name}.', straight: 'Good {part}{name}.' },
  woke: { friendly: 'Did you just wake up?', genz: 'just woke up?', calm: 'Have you just woken up?', coach: 'Just up?', roast: 'Did you just wake up, or just admit it?', straight: 'Just woke up?' },
  sleep: { friendly: 'When did you sleep, and when did you wake up?', genz: 'when did you knock out, and when did you wake up?', calm: 'When did you rest, and when did you wake?', coach: 'Sleep and wake times?', roast: 'When did the phone finally leave your hand?', straight: 'Slept and woke at?' },
  slept: { friendly: '{h} of sleep. How was it?', genz: '{h}. was it good sleep or nah?', calm: '{h}. Did it feel restful?', coach: '{h}. Good quality?', roast: '{h}. Was it sleep, or just lying there with ideas?', straight: '{h}. Quality?' },
  body: { friendly: 'How does your body feel?', genz: 'body check. how we feeling?', calm: 'Notice your body. How is it?', coach: 'Body check. How is it?', roast: 'How’s the body? Has it filed any complaints?', straight: 'Body?' },
  mind: { friendly: 'And your mind?', genz: 'and the brain?', calm: 'And your mind, right now?', coach: 'And the head?', roast: 'And the brain? How many tabs open?', straight: 'Mind?' },
  why: { friendly: 'What made you feel this way?', genz: 'what’s behind the vibe?', calm: 'What is part of this feeling?', coach: 'What’s driving that?', roast: 'Who do we blame, or thank?', straight: 'Reason?' },
  goal: { friendly: 'What’s the one main thing today?', genz: 'what’s the main quest today?', calm: 'What is one thing that matters today?', coach: 'One goal for today. What is it?', roast: 'One goal. Not twelve. What is it?', straight: 'Main goal today?' },
  plan: { friendly: 'Here’s your day. Have a good one!', genz: 'today’s lineup. go get it', calm: 'This is your day. One thing at a time.', coach: 'That’s the plan. Go.', roast: 'Your day. Try to look surprised when you finish it.', straight: 'Today.' },
  back: { friendly: 'Welcome back{name}! What have you got?|Hi again{name}! What’s new?', genz: 'back already? spill|ayy{name}, what’s the update', calm: 'Welcome back{name}. What would you like to share?', coach: 'Welcome back{name}. What did you get done?', roast: 'You again! What have you got?|Welcome back{name}. Bring news or snacks?', straight: 'Welcome back. What’s new?' },
  soon: { friendly: 'Back so soon! Anything new?', genz: 'that was quick. what’s new?', calm: 'Hello again. Anything to add?', coach: 'Back already. What’s done?', roast: 'Miss me already? Anything new?', straight: 'Anything new?' },
  did: { friendly: 'What did you do?', genz: 'what did you cook?', calm: 'What did you do?', coach: 'What’s done?', roast: 'Go on, impress me. What did you do?', straight: 'Done what?' },
  saved: { friendly: 'Great, I added it to your progress!|Lovely, that’s saved!', genz: 'W. added|ok productive era. saved', calm: 'Saved. Well done.', coach: 'Good work. It counts.', roast: 'Done, and I didn’t even have to nag. Saved.|Well, well. Saved before you deny it.', straight: 'Saved.' },
  moved: { friendly: 'Nice! {what} added to your progress.', genz: '{what}?? ok main character. added', calm: '{what}, saved. Take a breath.', coach: '{what} done. That counts.', roast: '{what}! Your sofa has reported you missing. Saved.|{what}! Your shoes are in shock. Saved.', straight: 'Saved: {what}.' },
  spent: { friendly: 'Saved: {what}.', genz: '{what}, noted. money be moving', calm: '{what}, saved.', coach: '{what}, logged.', roast: '{what}. Your money had other plans. Saved.', straight: 'Saved: {what}.' },
  after: { friendly: 'How do you feel now?', genz: 'what’s the vibe now?', calm: 'How do you feel after it?', coach: 'How do you feel after that?', roast: 'Still alive? How do you feel?', straight: 'Feeling?' },
  happy: { friendly: 'Are you happy with it?', genz: 'worth it?', calm: 'Does it feel right?', coach: 'Good use of money?', roast: 'Worth it, or shall we never speak of it?', straight: 'Worth it?' },
  felt: { friendly: 'Thank you for telling me. It’s saved.', genz: 'got you. saved', calm: 'Thank you. It is saved.', coach: 'Noted. Thanks for being honest.', roast: 'Saved. Feelings, filed properly.', straight: 'Saved.' },
  low: { friendly: 'Thank you for telling me. Be gentle with yourself today.', calm: 'Thank you for telling me. Be gentle with yourself today.' },
  quest: { friendly: 'Want a small side quest?', genz: 'side quest?', calm: 'Would a small extra thing feel good?', coach: 'One more small win?', roast: 'Side quest? The sofa can wait.', straight: 'Side quest?' },
  questyes: { friendly: 'It’s in today’s missions. Tell me when it’s done!', genz: 'locked in. it’s in today’s missions', calm: 'It is in today’s missions, whenever you are ready.', coach: 'It’s in today’s missions. Go.', roast: 'In today’s missions. I’ll be watching. Lovingly.', straight: 'Added to today’s missions.' },
  bye: { friendly: 'All good! I’m here when you need me.', genz: 'bet. catch you later', calm: 'That is enough for now. I am here when you need me.', coach: 'Good. Back to it.', roast: 'Fine, go live your life. I’ll be here.', straight: 'Done.' },
  night: { friendly: 'Hi{name}. Did you get your main thing done?', genz: 'end of day check. main thing done?', calm: 'The day is ending. Did you get to your main thing?', coach: 'Main goal: done?', roast: 'Moment of truth. Main thing done?', straight: 'Main goal done?' },
  day: { friendly: 'How was the day?', genz: 'how was the day?', calm: 'How was the day?', coach: 'How was the day?', roast: 'Rate today. Be honest, I saw it.', straight: 'The day?' },
  goalyes: { friendly: 'You did it! How was the day?', genz: 'huge W. how was the day?', calm: 'Well done. How was the day?', coach: 'Goal done. Strong. How was the day?', roast: 'You actually did it! How was the day?', straight: 'Good. The day?' },
  goalpart: { friendly: 'Part of it counts too. How was the day?', genz: 'half a W is still a W. how was the day?', calm: 'A part is enough. How was the day?', coach: 'Progress is progress. How was the day?', roast: 'Half done is more than none. How was the day?', straight: 'Partly. The day?' },
  goalno: { friendly: 'No problem, it can wait for tomorrow. How was the day?', genz: 'it happens, no stress. how was the day?', calm: 'That is okay. It can wait. How was the day?', coach: 'Not today. We’ll make it smaller. How was the day?', roast: 'It waited all day, dressed up and everything. How was the day?', straight: 'Not done. The day?' },
  good: { friendly: 'One good thing from today?', genz: 'one good thing from today?', calm: 'What was one good thing today?', coach: 'Best moment today?', roast: 'One good thing today. Besides me.', straight: 'One good thing?' },
  tomorrow: { friendly: 'What matters tomorrow?', genz: 'what’s the move tomorrow?', calm: 'What matters tomorrow?', coach: 'Tomorrow’s goal?', roast: 'What will tomorrow’s hero version of you do?', straight: 'Tomorrow?' },
  sleepwell: { friendly: 'Sleep well{name}. I’ll remember it all.', genz: 'gn{name}, go recharge', calm: 'Rest well{name}.', coach: 'Good day. Now rest{name}.', roast: 'Go to sleep{name}. The phone will survive.', straight: 'Good night.' },
  away: { friendly: 'Good to see you again{name}!', genz: 'there you are{name}! missed you', calm: 'It is good to see you{name}.', coach: 'Good to have you back{name}.', roast: 'The legend returns{name}!', straight: 'Welcome back{name}.' },
  unsure: { friendly: 'Let me check I got this right.', genz: 'wait, help me out here', calm: 'I want to understand you well.', coach: 'Quick check.', roast: 'My brain is one star big. Help me.', straight: 'Not sure. Which one?' },
  nothing: { friendly: 'That’s okay too. Rest counts.', genz: 'rest arc. valid', calm: 'Doing nothing is allowed.', coach: 'Rest is part of it.', roast: 'Nothing? A classic. Well performed.', straight: 'Okay.' },
  hi: { friendly: 'Hi{name}! Tell me anything.', genz: 'hey{name}, what’s up', calm: 'Hello{name}. I am listening.', coach: 'Hey{name}. What’s done?', roast: 'Hello{name}! Finally, some company.', straight: 'Hi.' },
}
/* A light joke beside the message, for every style. Never about the body, looks, family, faith, health or having no money. */
const JOKES: Partial<Record<VoiceKey, string[]>> = { hello: ['Your alarm wants an apology.', 'The bed says you left without saying goodbye.'], moved: ['Somewhere, a sofa is crying.', 'Your shoes thought they were decoration.'], spent: ['Your wallet felt a light breeze.'], saved: ['Who are you, and what did you do with the snooze button?', 'Your to-do list just blinked twice.'], back: ['I counted every minute. Kidding. Mostly.'], goalno: ['Your excuses need a new writer.'] }
const SIMPLE: Partial<Record<VoiceKey, string>> = { why: 'Why do you feel this?', goal: 'What is your main work today?', slept: '{h} of sleep. Was it good?', good: 'Tell one good thing today.', unsure: 'I did not understand this part.', quest: 'Do you want one small extra task?', after: 'How do you feel now?' }

export interface Speaker {
  style: Style;
  tease: number;
  simple: boolean;
  /** The player feels bad: speak calmly and never joke. */
  gentle?: boolean;
  name?: string | null;
  part?: string;
}

/** One line, chosen by `seed` so the same seed always gives the same words. */
export function speak(key: VoiceKey, who: Speaker, seed: number, data: Record<string, string> = {}): { line: string; joke: string | null; teasing: boolean } {
  const at = Math.abs(Math.trunc(seed));
  let style: Style = who.gentle ? "calm" : who.style;
  if (style === "roast" && (who.tease === 0 || (who.tease === 1 && at % 3 === 0))) style = "friendly";
  // Simple words are plain words, so they replace the roast too.
  const roasting = style === "roast" && LINES[key].roast !== undefined && !(who.simple && SIMPLE[key]);
  let options = (who.simple && SIMPLE[key] ? SIMPLE[key] : LINES[key][style] ?? LINES[key].friendly).split("|");
  if (key === "hello" && who.part !== "morning") {
    // "Look who's awake!" is only for mornings.
    const anyTime = options.filter((o) => o.includes("{part}"));
    options = anyTime.length ? anyTime : LINES.hello.friendly.split("|");
  }
  const line = options[at % options.length].replace(/\{(\w+)\}/g, (_, word: string) => (word === "name" ? (who.name ? `, ${who.name}` : "") : word === "part" ? who.part ?? "day" : data[word] ?? ""));
  const jokes = JOKES[key];
  const joke = jokes && !who.gentle && who.style !== "roast" && who.tease > 0 && (who.tease > 1 || at % 2 === 1) ? jokes[at % jokes.length] : null;
  return { line: line.charAt(0).toUpperCase() + line.slice(1), joke, teasing: roasting || joke !== null };
}
