import { describe, expect, it } from "vitest";
import { besidePage, pageForKey, pictureFor } from "./lively";

describe("keys", () => {
  it("opens Home and the four hubs with 1 to 5", () => {
    expect(["1", "2", "3", "4", "5"].map((k) => pageForKey(k, "/home"))).toEqual(["/home", "/hub/today", "/hub/grow", "/hub/money", "/hub/back"]);
    expect(pageForKey("6", "/home")).toBeNull();
  });
  it("moves between the pages of one hub and stops at its ends", () => {
    expect(pageForKey("ArrowRight", "/missions")).toBe("/habits");
    expect(pageForKey("ArrowLeft", "/missions")).toBe("/dashboard");
    expect(besidePage("/focus", 1)).toBeNull();
    expect(besidePage("/hub/today", 1)).toBeNull();
    expect(besidePage("/home", 1)).toBeNull();
  });
});

describe("pictureFor", () => {
  it("matches only the word just typed", () => {
    expect(pictureFor("I spent")).not.toBeNull();
    expect(pictureFor("I spent 50")).toBeNull();
    expect(pictureFor("respent")).toBeNull();
  });
});
