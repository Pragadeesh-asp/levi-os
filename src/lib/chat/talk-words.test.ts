import { describe, expect, it } from "vitest";
import { hardDays, isGentle, longTime, openingFor, recentFeelings, sleptMinutes, smallQuest, toMinute, toTime, type Told } from "./talk-words";

const today = "2026-12-15";
const now = Date.parse("2026-12-15T10:00:00Z");
const told = (entry_date: string, minutesAgo: number, more: Partial<Told> = {}): Told => ({ kind: "did", entry_date, part: null, score: null, mission_id: null, created_at: new Date(now - minutesAgo * 60_000).toISOString(), ...more });
const feel = (entry_date: string, score: number, part = "mind") => told(entry_date, 5, { kind: "feel", part, score });

describe("openingFor", () => {
  it.each([
    ["the first time ever", true, 9, [], "first"],
    ["a new morning", false, 8, [told("2026-12-14", 900)], "morning"],
    ["the first visit after lunch", false, 15, [told("2026-12-14", 900)], "day"],
    ["back after ten minutes", false, 10, [told(today, 10)], "soon"],
    ["back after three hours", false, 13, [told(today, 180)], "back"],
    ["the end of the day", false, 21, [told(today, 300)], "night"],
    ["the day already closed", false, 22, [told(today, 20, { kind: "feel", part: "day", score: 1 })], "soon"],
    ["some days away", false, 9, [told("2026-12-10", 7000)], "away"],
    ["still up after midnight", false, 1, [told("2026-12-14", 200)], "back"],
  ] as const)("%s", (_, isNew, hour, list, want) => expect(openingFor(isNew, hour, today, list, now)).toBe(want));
});

describe("feelings", () => {
  it("uses the latest two, and never whether a purchase was worth it", () => {
    const list = [feel(today, -3, "spend"), feel(today, 2), feel(today, -2), feel("2026-12-14", 1)];
    expect(recentFeelings(today, list)).toEqual([-2, 2]);
    expect(isGentle([-2, 2])).toBe(true);
    expect(isGentle([1, 2])).toBe(false);
  });
  it("notices hard days, not one hard hour", () => {
    expect(hardDays(today, [feel(today, -3), feel(today, -3), feel(today, -2)])).toBe(false);
    expect(hardDays(today, [feel(today, -2), feel("2026-12-14", -3), feel("2026-12-12", -2)])).toBe(true);
  });
  it("offers small quests that fit the energy and are not taken", () => {
    expect(smallQuest([-2], [], 0)).toBe("Drink a glass of water");
    expect(smallQuest([3], ["Walk 2 km"], 0)).toBe("Study for 20 minutes");
  });
});

describe("times", () => {
  it("counts sleep across midnight", () => {
    expect(sleptMinutes(1410, 420)).toBe(450);
    expect(sleptMinutes(60, 480)).toBe(420);
    expect(sleptMinutes(60, 60)).toBeNull();
    expect(longTime(450)).toBe("7 hours 30 minutes");
    expect(longTime(60)).toBe("1 hour");
  });
  it("reads and writes clock times", () => {
    expect(toMinute("23:30")).toBe(1410);
    expect(toMinute("25:00")).toBeNull();
    expect(toTime(425)).toBe("07:05");
  });
});
