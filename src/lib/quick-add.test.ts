import { describe, expect, it } from "vitest";
import { parseQuickAdd, type QuickAdd } from "./quick-add";

const today = "2026-12-04"; // a Friday
const read = (line: string) => parseQuickAdd(line, today);

describe("parseQuickAdd", () => {
  const cases: [string, Partial<QuickAdd>][] = [
    // spending
    ["coffee 80", { kind: "expense", text: "coffee", amountMinor: 8_000, category: "food", date: today }],
    ["80 coffee", { kind: "expense", text: "coffee", amountMinor: 8_000, category: "food" }],
    ["₹80.50 bus", { kind: "expense", text: "bus", amountMinor: 8_050, category: "transport" }],
    ["hot wheels 300", { kind: "expense", text: "hot wheels", amountMinor: 30_000, category: "hot wheels" }],
    ["spent 450 on Hotwheels", { kind: "expense", amountMinor: 45_000, category: "hot wheels" }],
    ["majorette car games 600", { kind: "expense", amountMinor: 60_000, category: "majorette" }],
    ["spent 250 on majorrate", { kind: "expense", amountMinor: 25_000, category: "majorette" }],
    ["games 999", { kind: "expense", text: "games", amountMinor: 99_900, category: "games" }],
    ["spent 499 on a ps5 game", { kind: "expense", amountMinor: 49_900, category: "games" }],
    ["petrol 500", { kind: "expense", text: "petrol", amountMinor: 50_000, category: "petrol" }],
    ["paid 1,000 for fuel", { kind: "expense", amountMinor: 100_000, category: "petrol" }],
    ["snacks 60", { kind: "expense", text: "snacks", amountMinor: 6_000, category: "snacks" }],
    ["chips and biscuits 45", { kind: "expense", amountMinor: 4_500, category: "snacks" }],
    ["food 200", { kind: "expense", text: "food", amountMinor: 20_000, category: "food" }],
    ["spent 1,200 on shoes yesterday", { kind: "expense", text: "shoes", amountMinor: 120_000, category: "shopping", date: "2026-12-03" }],
    ["paid rs 500 for recharge", { kind: "expense", text: "recharge", amountMinor: 50_000, category: "bills" }],
    ["lunch 150 rupees monday", { kind: "expense", text: "lunch", amountMinor: 15_000, date: "2026-11-30" }],
    ["rent 12k", { kind: "expense", text: "rent", amountMinor: 1_200_000, category: "rent" }],
    ["250", { kind: "expense", text: "", amountMinor: 25_000, category: "other" }],
    ["groceries 900 tomorrow", { kind: "expense", date: today, category: "groceries" }],
    // income
    ["salary 50000", { kind: "income", text: "salary", amountMinor: 5_000_000, category: "salary" }],
    ["+500 refund", { kind: "income", text: "refund", amountMinor: 50_000, category: "refund" }],
    ["got 2000 from client", { kind: "income", text: "client", amountMinor: 200_000, category: "freelance" }],
    ["salary 1.5 lakh", { kind: "income", amountMinor: 15_000_000 }],
    // savings
    ["save 500 for laptop", { kind: "saving", text: "laptop", amountMinor: 50_000 }],
    ["saved ₹2,000 laptop", { kind: "saving", text: "laptop", amountMinor: 200_000 }],
    // lists
    ["read Atomic Habits", { kind: "read", text: "Atomic Habits", amountMinor: null }],
    ["read 1984", { kind: "read", text: "1984", amountMinor: null }],
    ["watch Freaky Friday", { kind: "watch", text: "Freaky Friday" }],
    ["buy desk lamp 1500", { kind: "buy", text: "Desk lamp", amountMinor: 150_000 }],
    ["buy iPhone 17", { kind: "buy", text: "IPhone 17", amountMinor: null }],
    ["buy headphones for ₹15", { kind: "buy", text: "Headphones", amountMinor: 1_500 }],
    ["buy 2 pens", { kind: "buy", text: "2 pens", amountMinor: null }],
    // places, journal, study
    ["at church", { kind: "visit", text: "church", date: today }],
    ["went to the library yesterday", { kind: "visit", text: "library", date: "2026-12-03" }],
    ["I'm at gym", { kind: "visit", text: "gym" }],
    ["visited grandma sunday", { kind: "visit", text: "grandma", date: "2026-11-29" }],
    ["grateful for family", { kind: "journal", text: "Family", field: "grateful" }],
    ["I'm thankful for today", { kind: "journal", text: "Today", field: "grateful" }],
    ["learned recursion", { kind: "journal", text: "Recursion", field: "learned" }],
    ["TIL octopuses have 3 hearts", { kind: "journal", text: "Octopuses have 3 hearts", field: "learned", amountMinor: null }],
    ["journal: long day, but good", { kind: "journal", text: "Long day, but good", field: "body" }],
    ["studied rust 45 min", { kind: "study", text: "rust", minutes: 45 }],
    ["studied linear algebra for 1h 20m yesterday", { kind: "study", text: "linear algebra", minutes: 80, date: "2026-12-03" }],
    ["studied for 2 hours", { kind: "study", text: "", minutes: 120 }],
    ["studied piano", { kind: "study", text: "piano", minutes: null }],
    ["study rust tomorrow", { kind: "mission", text: "Study rust", date: "2026-12-05" }],
    ["learn recursion", { kind: "mission", text: "Learn recursion" }],
    // missions
    ["call mom tomorrow", { kind: "mission", text: "Call mom", date: "2026-12-05" }],
    ["call mom at 5", { kind: "mission", text: "Call mom at 5", amountMinor: null }],
    ["finish chapter 3 on monday", { kind: "mission", text: "Finish chapter 3", date: "2026-12-07" }],
    ["submit the form friday", { kind: "mission", date: "2026-12-11" }],
    ["run 5 km", { kind: "mission", text: "Run 5 km" }],
    ["solve leetcode 75", { kind: "mission", text: "Solve leetcode 75" }],
    ["todo: water the plants", { kind: "mission", text: "Water the plants" }],
    ["pay rent tomorrow", { kind: "mission", text: "Pay rent", date: "2026-12-05" }],
  ];
  it.each(cases)("%s", (line, expected) => {
    expect(read(line)).toMatchObject(expected);
  });

  it("follows the kind the person picked", () => {
    expect(parseQuickAdd("solve leetcode 75", today, "expense")).toMatchObject({ kind: "expense", amountMinor: 7_500 });
    expect(parseQuickAdd("coffee 80", today, "mission")).toMatchObject({ kind: "mission", text: "Coffee 80" });
    expect(parseQuickAdd("Dune", today, "watch")).toMatchObject({ kind: "watch", text: "Dune" });
    expect(parseQuickAdd("coffee", today, "expense")).toMatchObject({ kind: "expense", text: "coffee", amountMinor: null });
  });

  it("keeps exact paise and refuses impossible amounts", () => {
    expect(read("tea 0.29")?.amountMinor).toBe(29);
    expect(read("tea 19.99")?.amountMinor).toBe(1_999);
    expect(parseQuickAdd("tea 99999999999999", today, "expense")?.amountMinor).toBeNull();
    expect(parseQuickAdd("tea 0", today, "expense")?.amountMinor).toBeNull();
  });

  it("handles empty and very long lines", () => {
    expect(read("   ")).toBeNull();
    expect(read("tomorrow")).toMatchObject({ kind: "mission", text: "Tomorrow", date: today });
    const started = Date.now();
    expect(read("a ".repeat(50_000) + "9".repeat(50_000))).not.toBeNull();
    expect(Date.now() - started).toBeLessThan(500);
  });
});
