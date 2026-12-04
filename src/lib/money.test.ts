import { describe, expect, it } from "vitest";
import { amountInput, cleanAmount, cleanCategory, cleanMonth, cleanOptionalAmount, goalPlan, monthLabel, monthRange, rupees, shiftMonth, summarizeMonth, type MoneyTotal, type SavingsGoal } from "./money";

describe("amounts", () => {
  it("shows rupees the Indian way, with paise only when there are some", () => {
    expect(rupees(12_345_600)).toBe("₹1,23,456");
    expect(rupees(8_050)).toBe("₹80.50");
    expect(rupees(-5_000)).toBe("-₹50");
    expect(amountInput(8_050)).toBe("80.50");
    expect(amountInput(null)).toBe("");
  });

  it("reads typed amounts exactly and explains bad ones", () => {
    expect(cleanAmount("₹ 1,234.50")).toBe(123_450);
    expect(cleanAmount("Rs. 80")).toBe(8_000);
    expect(cleanOptionalAmount("  ")).toBeNull();
    expect(() => cleanAmount("")).toThrow(/required/);
    expect(() => cleanAmount("abc")).toThrow(/like 80/);
    expect(() => cleanAmount("1.234")).toThrow(/like 80/);
    expect(() => cleanAmount("-5")).toThrow(/more than zero/);
    expect(() => cleanAmount("99999999999")).toThrow(/too large/);
  });

  it("stores a category one way", () => {
    expect(cleanCategory("  Street   Food ")).toBe("street food");
    expect(cleanCategory("")).toBe("other");
    expect(() => cleanCategory("x".repeat(41))).toThrow(/40/);
  });
});

describe("months", () => {
  it("moves across years and knows the last day", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthLabel("2026-12")).toBe("December 2026");
  });
  it("falls back to this month for a bad address", () => {
    expect(cleanMonth("2026-11", "2026-12-04")).toBe("2026-11");
    for (const bad of [undefined, "2026-13", "x", "9999-01", "2026-1"]) expect(cleanMonth(bad, "2026-12-04")).toBe("2026-12");
  });
});

it("summarizes a month against its limits", () => {
  const row = (kind: MoneyTotal["kind"], category: string, total_minor: number, month = "2026-12-01"): MoneyTotal => ({ month, kind, category, total_minor, entries: 1 });
  const summary = summarizeMonth(
    [row("expense", "food", 60_000), row("expense", "fun", 10_000), row("income", "salary", 500_000), row("expense", "food", 999, "2026-11-01")],
    [{ category: "food", limit_minor: 50_000 }, { category: "health", limit_minor: 20_000 }],
    "2026-12",
  );
  expect(summary).toMatchObject({ spent: 70_000, income: 500_000, left: 430_000 });
  expect(summary.categories).toEqual([
    { category: "food", spent: 60_000, limit: 50_000, percent: 120, over: true },
    { category: "fun", spent: 10_000, limit: null, percent: null, over: false },
    { category: "health", spent: 0, limit: 20_000, percent: 0, over: false },
  ]);
});

describe("goalPlan", () => {
  const goal = (over: Partial<SavingsGoal>): SavingsGoal => ({ id: "g", name: "Laptop", target_minor: 6_000_000, target_date: "2027-06-04", reached_on: null, created_at: "", saved_minor: 0, ...over });
  it("says what to save each month and whether the pace is right", () => {
    const start = "2026-12-04";
    expect(goalPlan(goal({}), start, start)).toEqual({ remaining: 6_000_000, percent: 0, status: "on-track", perMonth: 1_000_000 });
    expect(goalPlan(goal({ saved_minor: 1_000_000 }), "2027-03-05", start)).toMatchObject({ status: "behind", percent: 16 });
    expect(goalPlan(goal({ saved_minor: 4_000_000 }), "2027-03-05", start)).toMatchObject({ status: "on-track", remaining: 2_000_000 });
  });
  it("handles reached, late and undated goals", () => {
    expect(goalPlan(goal({ saved_minor: 7_000_000 }), "2026-12-04", "2026-12-04")).toMatchObject({ status: "reached", percent: 100, remaining: 0 });
    expect(goalPlan(goal({ saved_minor: 1 }), "2027-06-04", "2026-12-04")).toMatchObject({ status: "late", perMonth: null });
    expect(goalPlan(goal({ target_date: null }), "2026-12-04", "2026-12-04")).toMatchObject({ status: "no-date", perMonth: null });
    expect(goalPlan(goal({ saved_minor: 5_999_999 }), "2026-12-05", "2026-12-04").percent).toBe(99);
  });
});
