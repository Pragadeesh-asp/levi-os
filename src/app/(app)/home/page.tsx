import type { Metadata } from "next";
import { LeviChat, type Greeting } from "@/components/LeviChat";
import { ConfigurationNotice, SignedOutState } from "@/components/ui";
import { getAiConfig, visionModel } from "@/lib/ai/client";
import { loadChatState } from "@/lib/chat/levi";
import { loadTalk } from "@/lib/chat/talk";
import { isGentle } from "@/lib/chat/talk-words";
import { speak } from "@/lib/chat/voice";
import { partOfDay } from "@/lib/chat/understand";
import { getSessionContext, isSupabaseConfigured } from "@/lib/queries";

export const metadata: Metadata = { title: "Home · LEVI Leveling" };

const list = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

/** Levi's hello: the time of day, then what's waiting today, worked out from the real records. */
function greet(name: string | null, hour: number, state: Awaited<ReturnType<typeof loadChatState>>): Greeting {
  const part = partOfDay(hour);
  const hello = part === "night" ? `Still up${name ? `, ${name}` : ""}? Hi!` : `Good ${part}${name ? `, ${name}` : ""}!`;
  const open = state.context.missionsOpen;
  const due = state.habits.filter((h) => h.dueToday && !h.doneToday);
  const best = [...state.habits].sort((a, b) => b.current_streak - a.current_streak)[0];
  const bits: string[] = [];
  if (open.length) bits.push(`${open.length} mission${open.length === 1 ? "" : "s"} left today`);
  if (due.length) bits.push(due.length === 1 ? `${due[0].name} is due` : `${due.length} habits due`);
  if (best && best.current_streak >= 2) bits.push(`${best.name} is on a ${best.current_streak}-day streak`);
  const summary = bits.length
    ? `You have ${list(bits)}. What did you get done?`
    : state.missions.length
      ? "Everything for today is done. Legendary! Tell me what else you did, or what you spent."
      : "Nothing planned yet today. Tell me what you did, spent or want to do, and I'll save it.";
  return { hello, summary, mood: bits.length ? "hi" : "cheer" };
}

export default async function HomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!isSupabaseConfigured()) return <ConfigurationNotice />;
  const session = await getSessionContext();
  if (!session) return <SignedOutState module="Home" />;
  const state = await loadChatState(session);
  let hour = 12;
  try {
    hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: session.timeZone }).format(new Date()));
  } catch {
    // An unknown time zone keeps a neutral greeting.
  }
  const params = await searchParams;
  const start = typeof params.do === "string" ? params.do : null;
  const talk = await loadTalk(session, hour, state.missions);
  const greeting = greet(session.displayName, hour, state);
  if (talk) {
    // Levi asks its own question below, so the hello only says what is waiting.
    const { settings, part, seed, recent } = talk;
    if (hour >= 4) greeting.hello = speak("hello", { ...settings, name: session.displayName, part, gentle: isGentle(recent) }, seed).line;
    const now = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true, timeZone: session.timeZone }).format(new Date());
    greeting.summary = `${now}. ${greeting.summary.replace(/ (?:What did you|Tell me) .*$/, "")}`;
  }
  return (
    <LeviChat
      greeting={greeting}
      talk={talk}
      name={session.displayName}
      spends={state.categories.map((c) => c.name)}
      aiOn={getAiConfig() !== null && (talk?.settings.ai ?? true)}
      receiptsOn={visionModel() !== null && (talk?.settings.ai ?? true)}
      start={start === "receipt" || start === "split" || start === "spend" || start === "study" ? start : null}
    />
  );
}
