import { describe, expect, it } from "vitest";
import { EXPORT_PAGE, readAll } from "./export";

describe("readAll", () => {
  const source = (total: number) => {
    const calls: [number, number][] = [];
    const page = async (from: number, to: number) => {
      calls.push([from, to]);
      return { data: Array.from({ length: Math.max(0, Math.min(total, to + 1) - from) }, (_, i) => from + i), error: null };
    };
    return { calls, page };
  };

  it("keeps reading past the 1,000-row limit without gaps or repeats", async () => {
    const { calls, page } = source(2 * EXPORT_PAGE + 5);
    const rows = await readAll(page);
    expect(rows).toEqual(Array.from({ length: 2 * EXPORT_PAGE + 5 }, (_, i) => i));
    expect(calls).toHaveLength(3);
  });

  it("stops on an exact page and on an empty table", async () => {
    expect(await readAll(source(EXPORT_PAGE).page)).toHaveLength(EXPORT_PAGE);
    expect(await readAll(source(0).page)).toEqual([]);
  });

  it("fails instead of returning a partial copy", async () => {
    await expect(readAll(async () => ({ data: null, error: { message: "no" } }))).rejects.toThrow("no");
  });
});
