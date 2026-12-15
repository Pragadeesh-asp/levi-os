import { revalidatePath } from "next/cache";
import { sumDays } from "@/lib/analytics";
import { revalidateStats, runAchievementSweep } from "@/lib/auth";
import { addDays, isoWeekday } from "@/lib/dates";
import { formatMinutes, matchByName } from "@/lib/growth";
import { getPlaces, getSubjects } from "@/lib/growth-queries";
import { isScheduledOn, scheduleFromWeekdays } from "@/lib/habits";
import { LIST_KINDS } from "@/lib/lists";
import { rupees } from "@/lib/money";
import { getMoneyTotals, getSavingsGoals, getSpendCategories } from "@/lib/money-queries";
import {
  getAnalyticsRange,
  getHabitLogsBetween,
  getHabitSummaries,
  getMissionsForDate,
  getPlayerStats,
  type HabitSummary,
  type MissionRow,
  type SessionContext,
} from "@/lib/queries";
import type { ChatContext } from "./ai";
import type { ChatCard, Mood, UndoToken } from "./cards";
import type { ChatIntent, QuestionTopic } from "./understand";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Everything one chat turn needs to know about today, read once. */
export interface ChatState {
  context: ChatContext;
  missions: MissionRow[];
  habits: (HabitSummary & { dueToday: boolean; doneToday: boolean })[];
  /** The player's own spending categories and the words that mean them. */
  categories: { name: string; words: string[] }[];
}

export async function loadChatState(session: SessionContext): Promise<ChatState> {
  const { supabase, today, displayName } = session;
  const [stats, missions, summaries, logs, subjects, categories] = await Promise.all([
    getPlayerStats(supabase),
    getMissionsForDate(supabase, today),
    getHabitSummaries(supabase, today),
    getHabitLogsBetween(supabase, today, today),
    getSubjects(supabase),
    getSpendCategories(supabase).catch(() => []),
  ]);
  const done = new Set(logs.filter((log) => log.completed).map((log) => log.habit_id));
  const habits = summaries.map((h) => ({
    ...h,
    dueToday: isScheduledOn(scheduleFromWeekdays(h.schedule_weekdays), today),
    doneToday: done.has(h.habit_id),
  }));
  const open = missions.filter((m) => m.status === "planned" || m.status === "active");
  return {
    missions,
    habits,
    categories: categories.map((c) => ({ name: c.name, words: c.words })),
    context: {
      name: displayName,
      today,
      weekday: WEEKDAYS[isoWeekday(today) - 1] ?? "",
      level: stats?.level ?? null,
      missionsOpen: open.map((m) => m.title),
      missionsDone: missions.filter((m) => m.status === "completed").map((m) => m.title),
      habits: habits.map((h) => ({ name: h.name, streak: h.current_streak, dueToday: h.dueToday, doneToday: h.doneToday })),
      subjects: subjects.filter((s) => !s.archived_at).map((s) => s.name),
      categories: categories.map((c) => c.name),
    },
  };
}

export interface Done {
  card: ChatCard;
  /** What Levi says about it when no AI wrote the reply. */
  say: string;
  mood: Mood;
  unlocked?: string[];
}

const warn = (title: string, rows: string[], link?: ChatCard["link"]): Done => ({
  card: { tone: "warn", icon: "info", title, rows, link },
  say: title,
  mood: "think",
});

const dayWord = (date: string, today: string) => (date === today ? "today" : date === addDays(today, -1) ? "yesterday" : date);

function touchMoney() {
  revalidatePath("/money");
  revalidatePath("/dashboard");
  revalidatePath("/home");
}

/** Saves one intent. Problems come back as a warning card, never as a thrown error. */
export async function runIntent(session: SessionContext, state: ChatState, intent: ChatIntent): Promise<Done> {
  const { supabase, today } = session;
  try {
    switch (intent.type) {
      case "expense":
      case "income": {
        const { data, error } = await supabase
          .from("money_entries")
          .insert({ kind: intent.type, amount_minor: intent.amountMinor, category: intent.category.toLowerCase().trim() || "other", note: intent.note, entry_date: intent.date })
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        touchMoney();
        const spent = intent.type === "expense";
        return {
          card: {
            tone: "saved",
            icon: "money",
            title: `${rupees(intent.amountMinor)} ${spent ? "spent" : "earned"}`,
            rows: [intent.note ? `On ${intent.note}` : "No note", `Category: ${intent.category}`, `Day: ${dayWord(intent.date, today)}`],
            undo: { kind: "money", id: data.id },
            link: { href: "/money", label: "Open Money" },
          },
          say: spent ? `Got it, ${rupees(intent.amountMinor)} on ${intent.note ?? intent.category} is in your spending.` : `Nice! ${rupees(intent.amountMinor)} income saved.`,
          mood: spent ? "happy" : "cheer",
        };
      }

      case "split": {
        const { data: entryId, error } = await supabase.rpc("split_bill", {
          p_total_minor: intent.totalMinor,
          p_people: intent.people,
          p_category: intent.category,
          p_note: intent.note,
          p_date: intent.date,
        });
        if (error) throw new Error(error.message);
        const { data: entry } = await supabase.from("money_entries").select("amount_minor").eq("id", entryId).single();
        const { data: shares } = await supabase.from("money_shares").select("amount_minor").eq("entry_id", entryId).limit(1);
        touchMoney();
        revalidatePath("/money/owed");
        const each = shares?.[0]?.amount_minor ?? 0;
        const mine = entry?.amount_minor ?? 0;
        return {
          card: {
            tone: "saved",
            icon: "split",
            title: `${rupees(intent.totalMinor)} split ${intent.people.length + 1} ways`,
            rows: [
              `Your share: ${rupees(mine)} (saved as spending)`,
              ...intent.people.map((person) => `${person} owes you ${rupees(each)}`),
              intent.note ? `For ${intent.note}` : `Category: ${intent.category}`,
            ],
            undo: { kind: "money", id: entryId },
            link: { href: "/money/owed", label: "Who owes you" },
          },
          say: `Split done! Your share of ${rupees(mine)} is saved, and I'll remember that ${intent.people.join(" and ")} owe${intent.people.length === 1 ? "s" : ""} you ${rupees(each)}${intent.people.length > 1 ? " each" : ""}.`,
          mood: "cheer",
        };
      }

      case "study": {
        const subjects = (await getSubjects(supabase)).filter((s) => !s.archived_at);
        const { match, several } = intent.subject ? matchByName(subjects, intent.subject) : { match: subjects.length === 1 ? subjects[0] : null, several: subjects };
        if (!match) {
          return several.length
            ? warn(`Which subject? ${several.map((s) => s.name).join(", ")}?`, ["Say it again with the subject's name."])
            : warn(`You don't have a subject called “${intent.subject}” yet.`, ["Add it on the Learning page, then tell me again."], { href: "/learning", label: "Open Learning" });
        }
        const { data, error } = await supabase.from("study_logs").insert({ subject_id: match.id, study_date: intent.date, minutes: intent.minutes }).select("id").single();
        if (error) throw new Error(error.message);
        revalidatePath("/learning");
        return {
          card: {
            tone: "saved",
            icon: "study",
            title: `${formatMinutes(intent.minutes)} of ${match.name}`,
            rows: [`Day: ${dayWord(intent.date, today)}`],
            undo: { kind: "study", id: data.id },
            link: { href: "/learning", label: "Open Learning" },
          },
          say: `${formatMinutes(intent.minutes)} of ${match.name}, saved. Your brain levels up too!`,
          mood: "cheer",
        };
      }

      case "habit": {
        const { match, several } = matchByName(state.habits, intent.name);
        if (!match) return warn(several.length ? `Which habit? ${several.map((h) => h.name).join(", ")}?` : `I can't find a habit called “${intent.name}”.`, [], { href: "/habits", label: "Open Habits" });
        if (match.doneToday) {
          return { card: { tone: "info", icon: "habit", title: `${match.name} is already done today`, rows: [`Streak: ${match.current_streak} days`] }, say: `${match.name} was already ticked today. Streak safe!`, mood: "happy" };
        }
        const { data, error } = await supabase.rpc("log_habit", { p_habit_id: match.habit_id, p_log_date: today, p_completed: true });
        if (error) throw new Error(error.message);
        match.doneToday = true;
        revalidateStats();
        revalidatePath("/home");
        const xp = data?.[0]?.xp_delta ?? 0;
        return {
          card: { tone: "saved", icon: "habit", title: `${match.name} done`, rows: [`Streak: ${match.current_streak + 1} days`], xp: xp > 0 ? xp : undefined, undo: { kind: "habit", id: match.habit_id, date: today } },
          say: `${match.name}, done! That's ${match.current_streak + 1} days in a row.`,
          mood: "cheer",
          unlocked: xp > 0 ? await runAchievementSweep(supabase) : undefined,
        };
      }

      case "mission_done": {
        const open = state.missions.filter((m) => m.status === "planned" || m.status === "active");
        const { match, several } = matchByName(open.map((m) => ({ ...m, name: m.title })), intent.title);
        if (!match) return warn(several.length ? `Which mission? ${several.map((m) => m.title).join(", ")}?` : `There's no open mission like “${intent.title}” today.`, [], { href: "/missions", label: "Open Missions" });
        const before = (await getPlayerStats(supabase))?.total_xp ?? 0;
        const { error } = await supabase.rpc("set_mission_status", { p_mission_id: match.id, p_status: "completed" });
        if (error) throw new Error(error.message);
        match.status = "completed";
        const after = (await getPlayerStats(supabase))?.total_xp ?? before;
        revalidateStats();
        revalidatePath("/home");
        return {
          card: { tone: "saved", icon: "mission", title: `Cleared: ${match.title}`, rows: ["Mission complete"], xp: after > before ? after - before : undefined, undo: { kind: "mission_reopen", id: match.id } },
          say: `Mission cleared: ${match.title}! Great work.`,
          mood: "cheer",
          unlocked: await runAchievementSweep(supabase),
        };
      }

      case "mission_add": {
        const { data: id, error } = await supabase.rpc("create_mission", { p_mission_date: intent.date, p_title: intent.title });
        if (error) throw new Error(error.message);
        revalidateStats();
        revalidatePath("/home");
        return {
          card: { tone: "saved", icon: "mission", title: intent.title, rows: [`Planned for ${intent.date === today ? "today" : intent.date === addDays(today, 1) ? "tomorrow" : intent.date}`], undo: { kind: "mission_delete", id }, link: { href: "/missions", label: "Open Missions" } },
          say: `Added “${intent.title}” to your missions.`,
          mood: "happy",
        };
      }

      case "journal": {
        const { data: xp, error } = await supabase.rpc("append_journal", { p_date: today, p_field: intent.field, p_text: intent.text });
        if (error) throw new Error(error.message);
        revalidatePath("/journal");
        if (xp) revalidateStats();
        const where = intent.field === "grateful" ? "Grateful for" : intent.field === "learned" ? "Learned" : "Journal";
        return {
          card: { tone: "saved", icon: "journal", title: `${where}: ${intent.text.slice(0, 80)}`, rows: ["Added to today's journal"], xp: xp || undefined, link: { href: "/journal", label: "Open Journal" } },
          say: intent.field === "grateful" ? "That's lovely. I put it in today's journal." : "Written in today's journal.",
          mood: "happy",
          unlocked: xp ? await runAchievementSweep(supabase) : undefined,
        };
      }

      case "list": {
        const { data, error } = await supabase.from("list_items").insert({ kind: intent.kind, title: intent.title, price_minor: intent.priceMinor }).select("id").single();
        if (error) throw new Error(error.message);
        revalidatePath("/lists");
        revalidatePath("/dashboard");
        const label = LIST_KINDS[intent.kind].label;
        return {
          card: { tone: "saved", icon: "list", title: intent.title, rows: [`Added to ${label.toLowerCase()}`, ...(intent.priceMinor ? [`About ${rupees(intent.priceMinor)}`] : [])], undo: { kind: "list", id: data.id }, link: { href: "/lists", label: "Open Lists" } },
          say: `“${intent.title}” is on your ${label.toLowerCase()} list.`,
          mood: "happy",
        };
      }

      case "visit": {
        const places = (await getPlaces(supabase)).filter((p) => !p.archived_at);
        const { match, several } = matchByName(places, intent.place);
        if (!match) return warn(several.length ? `Which place? ${several.map((p) => p.name).join(", ")}?` : `You don't have a place called “${intent.place}” yet.`, [], { href: "/places", label: "Open Places" });
        const { data: xp, error } = await supabase.rpc("check_in", { p_place_id: match.id, p_date: intent.date });
        if (error) throw new Error(error.message);
        const { data: visit } = await supabase.from("place_visits").select("id").eq("place_id", match.id).eq("visit_date", intent.date).order("created_at", { ascending: false }).limit(1).maybeSingle();
        revalidatePath("/places");
        if (xp) revalidateStats();
        return {
          card: { tone: "saved", icon: "visit", title: `Visit: ${match.name}`, rows: [`Day: ${dayWord(intent.date, today)}`], xp: xp || undefined, undo: visit ? { kind: "visit", id: visit.id } : undefined, link: { href: "/places", label: "Open Places" } },
          say: `Checked in at ${match.name}.`,
          mood: "happy",
          unlocked: xp ? await runAchievementSweep(supabase) : undefined,
        };
      }

      case "saving": {
        const open = (await getSavingsGoals(supabase)).filter((g) => g.saved_minor < g.target_minor);
        const { match, several } = intent.goal ? matchByName(open, intent.goal) : { match: open.length === 1 ? open[0] : null, several: open };
        if (!match) return warn(several.length ? `Which goal? ${several.map((g) => g.name).join(", ")}?` : "You don't have an open savings goal like that.", [], { href: "/money", label: "Open Money" });
        const { data: xp, error } = await supabase.rpc("add_saving", { p_goal_id: match.id, p_amount_minor: intent.amountMinor });
        if (error) throw new Error(error.message);
        touchMoney();
        if (xp) revalidateStats();
        return {
          card: { tone: "saved", icon: "saving", title: `${rupees(intent.amountMinor)} saved for ${match.name}`, rows: [`${rupees(match.saved_minor + intent.amountMinor)} of ${rupees(match.target_minor)}`], xp: xp || undefined, link: { href: "/money", label: "Open Money" } },
          say: xp ? `${match.name} reached! Amazing!` : `${rupees(intent.amountMinor)} closer to ${match.name}.`,
          mood: "cheer",
          unlocked: xp ? await runAchievementSweep(supabase) : undefined,
        };
      }

      case "question":
        return await answer(session, state, intent.topic);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "It could not be saved.";
    return warn("That didn't save.", [message]);
  }
}

/** Looks things up for a question. The numbers always come from the database, never from an AI. */
export async function answer(session: SessionContext, state: ChatState, topic: QuestionTopic): Promise<Done> {
  const { supabase, today, timeZone } = session;
  if (topic === "help") {
    return {
      card: {
        tone: "info",
        icon: "info",
        title: "Things you can tell me",
        rows: ["“spent 250 on lunch”", "“spent 600 on dinner split with Arun and Priya”", "“studied rust 45 min”", "“did my workout”", "“remind me to call the bank tomorrow”", "“grateful for …”", "“how did my week go?”", "Or tap 📷 to scan a receipt"],
      },
      say: "Just talk to me like a friend. I'll save things where they belong.",
      mood: "hi",
    };
  }
  if (topic === "today") {
    const open = state.missions.filter((m) => m.status === "planned" || m.status === "active");
    const due = state.habits.filter((h) => h.dueToday && !h.doneToday);
    const rows = [
      open.length ? `Missions left: ${open.map((m) => m.title).join(", ")}` : "No missions left today",
      due.length ? `Habits still due: ${due.map((h) => h.name).join(", ")}` : "Every habit for today is done",
    ];
    return { card: { tone: "info", icon: "mission", title: "Today", rows, link: { href: "/hub/today", label: "Open Today" } }, say: open.length + due.length ? `${open.length + due.length} things to go. You've got this!` : "Today is all clear. Legendary!", mood: open.length + due.length ? "happy" : "cheer" };
  }
  if (topic === "streaks") {
    const top = [...state.habits].sort((a, b) => b.current_streak - a.current_streak).slice(0, 5);
    return {
      card: { tone: "info", icon: "habit", title: "Your streaks", rows: top.length ? top.map((h) => `${h.name}: ${h.current_streak} days (best ${h.longest_streak})`) : ["No habits yet"], link: { href: "/habits", label: "Open Habits" } },
      say: top[0]?.current_streak ? `${top[0].name} is your longest streak right now. Keep the fire going!` : "No streaks yet. Today is a great day to start one.",
      mood: "happy",
    };
  }
  if (topic === "week") {
    const t = sumDays(await getAnalyticsRange(supabase, addDays(today, -6), today, timeZone));
    return {
      card: {
        tone: "info",
        icon: "info",
        title: "Your last 7 days",
        rows: [`Missions: ${t.missions_completed} of ${t.missions_total} done`, `Habits: ${t.habits_logged} of ${t.habits_expected} logged`, `Focus: ${formatMinutes(Math.round(t.focus_seconds / 60))}`, `XP: ${t.xp_net}`],
        link: { href: "/week", label: "Open Week" },
      },
      say: t.missions_completed + t.habits_logged > 0 ? "Here's your week. Look at you go!" : "A quiet week. Let's start something small today.",
      mood: "cheer",
    };
  }
  if (topic === "money") {
    const month = today.slice(0, 7);
    const totals = await getMoneyTotals(supabase, month);
    const spent = totals.filter((t) => t.kind === "expense");
    const total = spent.reduce((sum, t) => sum + t.total_minor, 0);
    const income = totals.filter((t) => t.kind === "income").reduce((sum, t) => sum + t.total_minor, 0);
    const top = [...spent].sort((a, b) => b.total_minor - a.total_minor).slice(0, 3);
    return {
      card: {
        tone: "info",
        icon: "money",
        title: `This month: ${rupees(total)} spent`,
        rows: [...top.map((t) => `${t.category}: ${rupees(t.total_minor)}`), ...(income ? [`Income: ${rupees(income)}`] : [])],
        link: { href: "/hub/money", label: "Open Money" },
      },
      say: top[0] ? `Most of it went on ${top[0].category}.` : "Nothing spent this month yet.",
      mood: "think",
    };
  }
  // owed
  const { data, error } = await supabase.from("money_shares").select("person, amount_minor").is("settled_on", null);
  if (error) throw new Error(error.message);
  const byPerson = new Map<string, number>();
  for (const share of data ?? []) byPerson.set(share.person, (byPerson.get(share.person) ?? 0) + share.amount_minor);
  const rows = [...byPerson].sort((a, b) => b[1] - a[1]).map(([person, amount]) => `${person}: ${rupees(amount)}`);
  const total = [...byPerson.values()].reduce((a, b) => a + b, 0);
  return {
    card: { tone: "info", icon: "split", title: total ? `${rupees(total)} owed to you` : "Nobody owes you anything", rows, link: { href: "/money/owed", label: "Who owes you" } },
    say: total ? "Here's who still owes you." : "All square with everyone!",
    mood: total ? "think" : "happy",
  };
}

/** Takes one saved thing back. */
export async function undo(session: SessionContext, token: UndoToken): Promise<void> {
  const { supabase } = session;
  const check = (error: { message: string } | null) => {
    if (error) throw new Error(error.message);
  };
  switch (token.kind) {
    case "money": {
      const { error, count } = await supabase.from("money_entries").delete({ count: "exact" }).eq("id", token.id);
      check(error);
      if (!count) throw new Error("It was already removed.");
      touchMoney();
      revalidatePath("/money/owed");
      return;
    }
    case "study": {
      const { error } = await supabase.from("study_logs").delete().eq("id", token.id);
      check(error);
      revalidatePath("/learning");
      return;
    }
    case "list": {
      const { error } = await supabase.from("list_items").delete().eq("id", token.id);
      check(error);
      revalidatePath("/lists");
      return;
    }
    case "habit": {
      const { error } = await supabase.rpc("log_habit", { p_habit_id: token.id, p_log_date: token.date, p_completed: false });
      check(error);
      revalidateStats();
      return;
    }
    case "mission_reopen": {
      const { error } = await supabase.rpc("reopen_mission", { p_mission_id: token.id });
      check(error);
      revalidateStats();
      return;
    }
    case "mission_delete": {
      const { error } = await supabase.from("daily_missions").delete().eq("id", token.id);
      check(error);
      revalidateStats();
      return;
    }
    case "check_in": {
      const { error, count } = await supabase.from("check_ins").delete({ count: "exact" }).eq("id", token.id);
      check(error);
      if (!count) throw new Error("It was already removed.");
      return;
    }
    case "visit": {
      const { error } = await supabase.rpc("undo_visit", { p_visit_id: token.id });
      check(error);
      revalidatePath("/places");
      revalidateStats();
      return;
    }
  }
}
