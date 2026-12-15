import { describe, expect, it } from "vitest";
import { speak, STYLES, type Style } from "./voice";

const who = { style: "roast" as Style, tease: 2, simple: false, name: "Asha", part: "morning" };
describe("speak", () => {
  it("says the same thing for the same seed, and fills in the words", () => {
    expect(speak("moved", who, 1, { what: "Walk, 3 km" })).toEqual(speak("moved", who, 1, { what: "Walk, 3 km" }));
    expect(speak("moved", { ...who, style: "straight" }, 4, { what: "Walk, 3 km" }).line).toBe("Saved: Walk, 3 km.");
    expect(speak("hello", { ...who, style: "calm", name: null }, 0).line).toBe("Good morning.");
  });
  it("keeps morning words for the morning", () => {
    for (const style of Object.keys(STYLES) as Style[]) for (let seed = 0; seed < 4; seed++) {
      expect(speak("hello", { ...who, style, tease: 2, part: "evening" }, seed).line).toContain("evening");
    }
  });
  it("never jokes while the player feels bad, whatever the style", () => {
    for (const style of Object.keys(STYLES) as Style[]) for (let seed = 0; seed < 6; seed++) {
      const gentle = speak("moved", { ...who, style, gentle: true }, seed, { what: "Walk" });
      expect(gentle).toEqual({ line: "Walk, saved. Take a breath.", joke: null, teasing: false });
    }
  });
  it("does not roast or joke when teasing is off", () => {
    for (let seed = 0; seed < 6; seed++) {
      expect(speak("moved", { ...who, tease: 0 }, seed, { what: "Walk" })).toEqual(speak("moved", { ...who, style: "friendly", tease: 0 }, seed, { what: "Walk" }));
      expect(speak("spent", { ...who, style: "friendly", tease: 0 }, seed).joke).toBeNull();
    }
  });
});
