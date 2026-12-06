import { describe, expect, it } from "vitest";
import { cleanIntent, parseSplit, partOfDay, peopleIn, questionTopic, rupeesToMinor, understand } from "./understand";

const today = "2026-12-06"; // a Sunday
const known = { habits: ["Workout", "Meditation", "Read 20 pages"], missions: ["Finish the report", "Call mom"] };
const one = (line: string) => understand(line, today, known);

describe("understand", () => {
  it("saves spending with its category", () => {
    expect(one("spent 250 on lunch").intents).toEqual([{ type: "expense", amountMinor: 25000, category: "food", note: "lunch", date: today }]);
  });

  it("reads income", () => {
    expect(one("got 5000 salary").intents[0]).toMatchObject({ type: "income", amountMinor: 500000, category: "salary" });
  });

  it("splits a bill and keeps my share", () => {
    expect(one("spent 600 on dinner split with Arun and Priya").intents).toEqual([
      { type: "split", totalMinor: 60000, people: ["Arun", "Priya"], category: "food", note: "dinner", date: today },
    ]);
  });

  it("splits with a day after the names", () => {
    expect(one("paid 900 for movie tickets, shared with arun, priya & me yesterday").intents[0]).toMatchObject({
      type: "split",
      totalMinor: 90000,
      people: ["Arun", "Priya"],
      date: "2026-12-05",
    });
  });

  it("splits when the message starts with split", () => {
    expect(one("split 1200 pizza with Sam").intents[0]).toMatchObject({ type: "split", totalMinor: 120000, people: ["Sam"] });
  });

  it("logs study time", () => {
    expect(one("studied rust 45 min").intents).toEqual([{ type: "study", subject: "rust", minutes: 45, date: today }]);
  });

  it("ticks a habit", () => {
    expect(one("did my workout").intents).toEqual([{ type: "habit", name: "Workout" }]);
    expect(one("meditation done!").intents).toEqual([{ type: "habit", name: "Meditation" }]);
    expect(one("Workout").intents).toEqual([{ type: "habit", name: "Workout" }]);
  });

  it("completes a mission by name", () => {
    expect(one("finished the report").intents).toEqual([{ type: "mission_done", title: "Finish the report" }]);
  });

  it("adds a mission only when asked", () => {
    expect(one("remind me to call the bank tomorrow").intents).toEqual([{ type: "mission_add", title: "Call the bank", date: "2026-12-07" }]);
    expect(one("I feel tired").intents).toEqual([]);
    expect(one("I feel tired").smallTalk).toBe(true);
  });

  it("writes to the journal", () => {
    expect(one("grateful for my family").intents).toEqual([{ type: "journal", field: "grateful", text: "My family" }]);
  });

  it("adds to lists and visits", () => {
    expect(one("watch Dune").intents[0]).toMatchObject({ type: "list", kind: "watch", title: "Dune" });
    expect(one("went to the gym").intents[0]).toMatchObject({ type: "visit", place: "gym" });
  });

  it("answers questions instead of saving", () => {
    expect(one("how did my week go?").intents).toEqual([{ type: "question", topic: "week" }]);
    expect(one("who owes me").intents).toEqual([{ type: "question", topic: "owed" }]);
    expect(one("did i spend a lot this month?").intents).toEqual([{ type: "question", topic: "money" }]);
  });

  it("treats greetings as small talk", () => {
    expect(one("hey!")).toEqual({ intents: [], smallTalk: true });
    expect(one("good morning")).toEqual({ intents: [], smallTalk: true });
  });
});

describe("helpers", () => {
  it("finds people", () => {
    expect(peopleIn("my friend arun, Priya and me, ARUN")).toEqual(["Arun", "Priya"]);
  });

  it("needs people and an amount to split", () => {
    expect(parseSplit("dinner split with me", today)).toBeNull();
    expect(parseSplit("dinner split with Arun", today)).toBeNull();
  });

  it("names question topics", () => {
    expect(questionTopic("what are my streaks")).toBe("streaks");
    expect(questionTopic("what's left today")).toBe("today");
    expect(questionTopic("what can you do")).toBe("help");
  });

  it("turns rupees into paise", () => {
    expect(rupeesToMinor(249.5)).toBe(24950);
    expect(rupeesToMinor("₹1,200")).toBe(120000);
    expect(rupeesToMinor(-4)).toBeNull();
    expect(rupeesToMinor("abc")).toBeNull();
  });

  it("knows the part of the day", () => {
    expect([partOfDay(6), partOfDay(13), partOfDay(19), partOfDay(2)]).toEqual(["morning", "afternoon", "evening", "night"]);
  });
});

describe("cleanIntent", () => {
  it("accepts a good AI action", () => {
    expect(cleanIntent({ type: "split", total: 600, people: ["Arun", " priya "], what: "Dinner", category: "Food" }, today)).toEqual({
      type: "split",
      totalMinor: 60000,
      people: ["Arun", "Priya"],
      category: "food",
      note: "Dinner",
      date: today,
    });
  });

  it("keeps money out of the future", () => {
    expect(cleanIntent({ type: "expense", amount: 80, date: "2030-01-01" }, today)).toMatchObject({ date: today });
  });

  it("refuses what it cannot do", () => {
    expect(cleanIntent({ type: "delete_everything" }, today)).toBeNull();
    expect(cleanIntent({ type: "expense", amount: 0 }, today)).toBeNull();
    expect(cleanIntent({ type: "study", subject: "Rust", minutes: 9999 }, today)).toBeNull();
    expect(cleanIntent("expense", today)).toBeNull();
  });
  it("knows the player's own spending categories", () => {
    const categories = [
      { name: "hot wheels", words: ["hotwheels"] },
      { name: "majorette", words: ["majorrate"] },
      { name: "games", words: ["gaming", "ps5"] },
      { name: "petrol", words: ["fuel"] },
    ];
    const mine = (line: string) => understand(line, today, { ...known, categories });
    expect(mine("spent 300 on hot wheels").intents).toEqual([{ type: "expense", amountMinor: 30000, category: "hot wheels", note: "hot wheels", date: today }]);
    expect(mine("spent 600 on games").intents[0]).toMatchObject({ category: "games" });
    expect(mine("spent 500 on fuel").intents[0]).toMatchObject({ category: "petrol" });
    expect(mine("spent 900 on dinner split with Sam").intents[0]).toMatchObject({ type: "split", category: "food" });
    expect(cleanIntent({ type: "expense", amount: 300, category: "Gaming" }, today, categories)).toMatchObject({ category: "games" });
    expect(cleanIntent({ type: "expense", amount: 300, category: "Hotwheels", what: "new car" }, today, categories)).toMatchObject({ category: "hot wheels" });
    expect(cleanIntent({ type: "expense", amount: 300, category: "majorrate cars" }, today, categories)).toMatchObject({ category: "majorette" });
    // Someone else's categories are not built in.
    expect(one("spent 300 on hot wheels").intents[0]).toMatchObject({ category: "other" });
  });
});
