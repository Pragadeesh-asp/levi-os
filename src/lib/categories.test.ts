import { describe, expect, it } from "vitest";
import { cleanCategoryName, cleanColor, cleanIcon, cleanWords, matchCategory, spendButtons, SUGGESTED, type SpendCategory } from "./categories";

const cat = (name: string, extra: Partial<SpendCategory> = {}): SpendCategory => ({ name, icon: "tag", color: "#8f8df7", words: [], ...extra });

describe("matchCategory", () => {
  const mine = [cat("hot wheels", { words: ["hotwheels"] }), cat("wheels"), cat("petrol", { words: ["fuel", "gas station"] }), cat("snack")];
  it("finds a name or one of its words, as whole words", () => {
    expect(matchCategory("new hot wheels car", mine)).toBe("hot wheels");
    expect(matchCategory("Hotwheels haul", mine)).toBe("hot wheels");
    expect(matchCategory("fuel top up", mine)).toBe("petrol");
    expect(matchCategory("stopped at the gas-station", mine)).toBe("petrol");
    expect(matchCategory("snacks", mine)).toBe("snack");
    expect(matchCategory("snackbar", mine)).toBeNull();
    expect(matchCategory("refuel", mine)).toBeNull();
  });
  it("prefers the longest match", () => {
    expect(matchCategory("hot wheels", mine)).toBe("hot wheels");
    expect(matchCategory("bike wheels", mine)).toBe("wheels");
  });
  it("is safe with symbols in words", () => {
    expect(matchCategory("c++ book", [cat("books", { words: ["c++"] })])).toBe("books");
  });
});

describe("spendButtons", () => {
  it("starts with common categories for someone new", () => {
    const buttons = spendButtons([], {});
    expect(buttons.map((b) => b.name)).toEqual(["food", "snacks", "transport", "groceries", "shopping", "bills"]);
    expect(buttons.every((b) => b.from === "starter")).toBe(true);
  });
  it("puts the player's own categories first, most used first", () => {
    const buttons = spendButtons([cat("petrol", { position: 0 }), cat("hot wheels", { position: 1 }), cat("games", { position: 2 }), cat("snacks", { position: 3 })], { "hot wheels": 9, games: 2 });
    expect(buttons.map((b) => b.name)).toEqual(["hot wheels", "games", "petrol", "snacks"]);
    expect(buttons.every((b) => b.from === "mine")).toBe(true);
  });
  it("learns from spending that has no category yet", () => {
    const buttons = spendButtons([cat("petrol")], { petrol: 1, coffee: 5, "board games": 2, once: 1, other: 9 });
    expect(buttons.slice(0, 3).map((b) => [b.name, b.from])).toEqual([["petrol", "mine"], ["coffee", "learned"], ["board games", "learned"]]);
    expect(buttons.find((b) => b.name === "coffee")?.icon).toBe("coffee");
    expect(buttons.some((b) => b.name === "once" || b.name === "other")).toBe(false);
  });
  it("leaves out hidden categories and keeps to the limit", () => {
    const many = Array.from({ length: 12 }, (_, i) => cat(`c${i}`, { position: i }));
    expect(spendButtons([...many, cat("hidden", { pinned: false })], {}).map((b) => b.name)).toEqual(many.slice(0, 8).map((c) => c.name));
  });
});

describe("cleaning", () => {
  it("stores names one way", () => {
    expect(cleanCategoryName("  Hot   Wheels ")).toBe("hot wheels");
    expect(() => cleanCategoryName(" ")).toThrow();
    expect(() => cleanCategoryName("x".repeat(41))).toThrow();
  });
  it("tidies the extra words", () => {
    expect(cleanWords("Fuel, diesel ,, fuel, petrol", "petrol")).toEqual(["fuel", "diesel"]);
    expect(cleanWords(Array.from({ length: 30 }, (_, i) => `w${i}`).join(","))).toHaveLength(20);
  });
  it("accepts only known pictures and real colours", () => {
    expect(cleanIcon("game")).toBe("game");
    expect(cleanIcon("<script>")).toBe("tag");
    expect(cleanColor("#FF7A59")).toBe("#ff7a59");
    expect(cleanColor("red")).toBeNull();
  });
  it("suggests each idea once, with a known picture", () => {
    expect(new Set(SUGGESTED.map((s) => s.name)).size).toBe(SUGGESTED.length);
    expect(SUGGESTED.every((s) => cleanIcon(s.icon) === s.icon)).toBe(true);
  });
});
