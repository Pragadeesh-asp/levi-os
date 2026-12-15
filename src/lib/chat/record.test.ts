import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { cleanEntry, followUp, placeFound, wholeLine } = await import("./record");
const { readEveryday } = await import("./everyday");

const today = "2026-12-15";
const known = { habits: ["Workout"], missions: ["Finish my resume"], categories: [{ name: "toys", words: ["hot wheels"] }] };
/** What a message ends up as: the app's own record types, or check-in kinds. */
const places = (line: string) => {
  const { items, unsure } = readEveryday(line);
  const whole = wholeLine(line, today, known, [...items, ...unsure]);
  if (whole) return [whole.type];
  return [...items.map((f) => placeFound(f, today, known)).map((p) => (!p ? "nothing" : "entry" in p ? p.entry.kind : p.intent.type)), ...unsure.map((u) => `?${u.kind}`)];
};

describe("where a message goes", () => {
  it.each([
    ["wlked 3 km n spend 50 for tea", ["move", "expense"]],
    ["spent 250 on lunch", ["expense"]],
    ["hot wheels 200", ["expense"]],
    ["rahul 500", ["?number"]],
    ["3 km", ["?how"]],
    ["walked 3", ["?unit"]],
    ["spent 600 on dinner split with Arun and Priya", ["split"]],
    ["studied rust 45 min and walked 2 km", ["study", "move"]],
    ["finished my resume", ["mission_done"]],
    ["workout done", ["habit"]],
    ["cleaned my room", ["did"]],
    ["read 20 pages", ["did"]],
    ["grateful for tea and rain", ["journal"]],
    ["buy milk and eggs", ["list"]],
    ["remind me to call mom tomorrow", ["mission_add"]],
    ["slept 1 woke 8 and feeling great", ["sleep", "feel"]],
    ["what's left today?", ["question"]],
    ["how did my week go?", ["question"]],
    ["went to gym", ["move"]],
    ["i did nothing", ["nothing"]],
  ])("%s", (line, want) => expect(places(line)).toEqual(want));

  it("leaves questions it cannot answer to AI help", () => {
    expect(wholeLine("what should i eat?", today, known, [])).toBeNull();
  });
  it("uses the player's own categories", () => {
    const [spend] = readEveryday("walked 1 km and bought hot wheels 200").items.slice(1);
    expect(placeFound(spend, today, known)).toMatchObject({ intent: { category: "toys", amountMinor: 20000 } });
  });
});

describe("cleanEntry", () => {
  it("keeps only values the database accepts", () => {
    expect(cleanEntry({ kind: "feel", part: "mind", score: 9 })).toBeNull();
    expect(cleanEntry({ kind: "move", activity: "constructor" })).toBeNull();
    expect(cleanEntry({ kind: "sleep", bed: 1410, wake: 420, quality: 9 })).toEqual({ kind: "sleep", bed: 1410, wake: 420, minutes: 450, quality: null });
    expect(cleanEntry({ kind: "did", note: "  a   b " })).toEqual({ kind: "did", note: "a b" });
    expect(cleanEntry(null)).toBeNull();
  });
});

describe("followUp", () => {
  const move = { entry: { kind: "move", activity: "walk", meters: 3000, steps: null, minutes: null } } as const;
  it("asks about the body after moving, unless a feeling was told along", () => {
    expect(followUp([move])).toEqual({ kind: "after", part: "body", what: "walk" });
    expect(followUp([move, { entry: { kind: "feel", part: "body", score: 2, reasons: [], note: null } }])).toBeUndefined();
  });
});
