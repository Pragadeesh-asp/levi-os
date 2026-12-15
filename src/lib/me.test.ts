import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { averageSleep, movedWords, notice, shortTime, sumDay, sumDays, type MeRow } from "./me";

const row = (entry_date: string, kind: string, rest: Partial<MeRow> = {}): MeRow => ({
  kind, entry_date, part: null, score: null, minutes: null, quality: null, activity: null, meters: null, steps: null, reasons: [], note: null, mission_id: null, ...rest,
});
const D = "2026-12-01";

describe("one day", () => {
  it("is empty when nothing was told", () => {
    expect(sumDay(D, [row("2026-12-02", "feel", { part: "mind", score: 3 })])).toMatchObject({ mood: null, slept: null, didMove: false, reasons: [], things: [] });
  });
  it("lets the whole day's feeling win over moments, and leaves spending out", () => {
    const moments = [row(D, "feel", { part: "body", score: -2 }), row(D, "feel", { part: "mind", score: 0 }), row(D, "feel", { part: "spend", score: 1 })];
    expect(sumDay(D, moments).mood).toBe(-1);
    expect(sumDay(D, [...moments, row(D, "feel", { part: "day", score: 2 })]).mood).toBe(2);
  });
  it("adds movement together and names each reason once", () => {
    const day = sumDay(D, [row(D, "move", { activity: "walk", meters: 3000 }), row(D, "move", { activity: "gym", minutes: 40 }), row(D, "feel", { part: "mind", score: 1, reasons: ["work"] }), row(D, "feel", { part: "body", score: 1, reasons: ["work", "food"] }), row(D, "did", { note: "cleaned" })]);
    expect(movedWords(day)).toBe("3 km · 40 min");
    expect(day.reasons).toEqual(["work", "food"]);
    expect(day.things).toEqual(["cleaned"]);
    expect(movedWords({ meters: 0, steps: 0, moved: 0 })).toBe("Yes");
  });
});

it("writes times short", () => {
  expect([0, 45, 420, 330].map(shortTime)).toEqual(["0 min", "45 min", "7 h", "5 h 30 min"]);
});

describe("what it notices", () => {
  const month = (slept: (i: number) => number, score: (i: number) => number, n: number) =>
    sumDays(D, addDays(D, n - 1), Array.from({ length: n }, (_, i) => [row(addDays(D, i), "sleep", { minutes: slept(i) }), row(addDays(D, i), "feel", { part: "day", score: score(i), reasons: ["work"] })]).flat());
  it("says nothing until there are enough days", () => {
    expect(notice(month((i) => (i % 2 ? 480 : 300), (i) => (i % 2 ? 2 : -2), 4))).toEqual([]);
    expect(notice([])).toEqual([]);
  });
  it("sees that sleep and feeling go together, with the day counts", () => {
    const lines = notice(month((i) => (i % 2 ? 480 : 300), (i) => (i % 2 ? 2 : -2), 8));
    expect(lines[0]).toBe("You felt better on days after 7 hours of sleep or more (4 days, against 4 without).");
    expect(lines).toHaveLength(3);
  });
  it("stays quiet about a small difference", () => {
    expect(notice(month((i) => (i % 2 ? 480 : 300), () => 0, 8))).toEqual([]);
  });
  it("averages only the nights that were told", () => {
    expect(averageSleep(sumDays(D, "2026-12-03", [row(D, "sleep", { minutes: 400 }), row("2026-12-03", "sleep", { minutes: 500 })]))).toBe(450);
    expect(averageSleep([])).toBeNull();
  });
});
