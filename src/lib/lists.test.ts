import { describe, expect, it } from "vitest";
import { cleanCount, cleanFormat, cleanLink, sortOpenItems, type ListItem } from "./lists";

const item = (title: string, over: Partial<ListItem>) => ({ title, status: "planned", priority: "normal", created_at: "2026-12-01", ...over }) as ListItem;

describe("lists", () => {
  it("puts what is under way first, then priority, then the oldest", () => {
    const sorted = sortOpenItems([
      item("low", { priority: "low", created_at: "2026-01-01" }),
      item("newer", { created_at: "2026-12-02" }),
      item("older", {}),
      item("high", { priority: "high" }),
      item("reading", { status: "active", priority: "low" }),
    ]);
    expect(sorted.map((entry) => entry.title)).toEqual(["reading", "high", "older", "newer", "low"]);
  });

  it("accepts web links only", () => {
    expect(cleanLink("example.com/a")).toBe("https://example.com/a");
    expect(cleanLink(" https://example.com ")).toBe("https://example.com");
    expect(cleanLink("")).toBeNull();
    expect(() => cleanLink("javascript:alert(1)")).toThrow(/web address/);
    expect(() => cleanLink("not a link")).toThrow(/web address/);
  });

  it("checks types and counts", () => {
    expect(cleanFormat("book", "read")).toBe("book");
    expect(cleanFormat("", "read")).toBeNull();
    expect(() => cleanFormat("book", "watch")).toThrow(/valid type/);
    expect(cleanCount("320", "Pages")).toBe(320);
    expect(cleanCount("", "Pages")).toBeNull();
    for (const bad of ["-1", "3.5", "x", "100001"]) expect(() => cleanCount(bad, "Pages")).toThrow(/whole number/);
  });
});
