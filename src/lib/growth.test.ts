import { describe, expect, it } from "vitest";
import { formatMinutes, matchByName, mergeText, metresBetween, moodByHabit, nearestPlace, onThisDay, parseMinutes, weekStreak } from "./growth";

describe("weekStreak", () => {
  const today = "2026-12-04"; // Friday; the week starts 2026-11-30
  it("counts weeks in a row and forgives the unfinished one", () => {
    expect(weekStreak({ "2026-11-23": 1, "2026-11-16": 1 }, 1, today)).toBe(2);
    expect(weekStreak({ "2026-11-30": 1, "2026-11-23": 1, "2026-11-16": 1 }, 1, today)).toBe(3);
    expect(weekStreak({ "2026-11-30": 1, "2026-11-16": 1 }, 1, today)).toBe(1);
    expect(weekStreak({}, 1, today)).toBe(0);
  });
  it("needs the whole goal, and any visit when there is none", () => {
    expect(weekStreak({ "2026-11-30": 1, "2026-11-23": 2 }, 2, today)).toBe(1);
    expect(weekStreak({ "2026-11-30": 2, "2026-11-23": 2 }, 2, today)).toBe(2);
    expect(weekStreak({ "2026-11-30": 1 }, null, today)).toBe(1);
  });
});

describe("nearestPlace", () => {
  const places = [
    { id: "church", latitude: 13.0827, longitude: 80.2707 },
    { id: "library", latitude: 13.0837, longitude: 80.2707 },
    { id: "no spot", latitude: null, longitude: null },
  ];
  it("finds the closest one within reach", () => {
    expect(nearestPlace(places, { latitude: 13.0828, longitude: 80.2707 })?.place.id).toBe("church");
    expect(nearestPlace(places, { latitude: 13.2, longitude: 80.2707 })).toBeNull();
    expect(nearestPlace([places[2]], { latitude: 13, longitude: 80 })).toBeNull();
  });
  it("measures real distances", () => {
    expect(metresBetween({ latitude: 13.0827, longitude: 80.2707 }, { latitude: 13.0837, longitude: 80.2707 })).toBeCloseTo(111, 0);
  });
});

describe("moodByHabit", () => {
  const days = Array.from({ length: 12 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`);
  const moods = new Map(days.map((day, i) => [day, i < 6 ? 5 : 3]));
  const habits = [{ id: "read", name: "Read" }, { id: "rare", name: "Rare" }];
  const logs = [...days.slice(0, 6).map((log_date) => ({ habit_id: "read", log_date, completed: true })), { habit_id: "read", log_date: days[7], completed: false }, { habit_id: "rare", log_date: days[0], completed: true }];
  it("compares days with and without, and needs enough of both", () => {
    expect(moodByHabit(moods, habits, logs)).toEqual([{ name: "Read", withHabit: 5, without: 3, difference: 2 }]);
    expect(moodByHabit(new Map([...moods].slice(0, 8)), habits, logs)).toEqual([]);
  });
});

it("looks back at the same day, skipping days a month doesn't have", () => {
  expect(onThisDay("2026-12-04").slice(0, 4)).toEqual(["2026-11-04", "2026-09-04", "2026-06-04", "2025-12-04"]);
  expect(onThisDay("2026-03-31")).not.toContain("2026-02-31");
  expect(onThisDay("2028-02-29")).toEqual(["2028-01-29", "2027-11-29", "2027-08-29", "2024-02-29"]);
});

it("reads and shows study time", () => {
  const cases: [string, number | null][] = [["45", 45], ["45 min", 45], ["1h", 60], ["1.5 hours", 90], ["1h 20m", 80], ["2 hrs", 120], ["0", null], ["17h", null], ["soon", null], ["", null]];
  for (const [text, minutes] of cases) expect(parseMinutes(text), text).toBe(minutes);
  expect([45, 60, 80].map(formatMinutes)).toEqual(["45 min", "1 h", "1 h 20 min"]);
});

it("matches a typed name to one thing, or says which are possible", () => {
  const items = [{ name: "Church" }, { name: "City Library" }, { name: "College Library" }];
  expect(matchByName(items, "the church").match?.name).toBe("Church");
  expect(matchByName(items, "library").several).toHaveLength(2);
  expect(matchByName(items, "city library").match?.name).toBe("City Library");
  expect(matchByName(items, "")).toEqual({ match: null, several: [] });
  expect(matchByName(items, "gym")).toEqual({ match: null, several: [] });
});

it("merges journal text written on two devices without losing either", () => {
  expect(mergeText("", "", "Rain")).toBe("Rain");
  expect(mergeText("Family", "Family", "Family\nRain")).toBe("Family\nRain");
  expect(mergeText("Family", "Family, always", "Family\nRain")).toBe("Family, always\nRain");
  expect(mergeText("", "My words", "Other words")).toBe("My words\nOther words");
  expect(mergeText("Old", "Mine", "Rewritten")).toBe("Mine\nRewritten");
  expect(mergeText("Old", "New words ", "New words")).toBe("New words ");
  expect(mergeText("Old", "Mine", "Old")).toBe("Mine");
  expect(mergeText("Old", "Mine", "")).toBe("Mine");
});
