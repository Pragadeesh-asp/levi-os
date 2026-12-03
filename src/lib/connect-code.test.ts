import { expect, it } from "vitest";
import { connectCode } from "./connect-code";

it("packs the address, public key and token so Command Center can read them back", () => {
  const code = connectCode("https://x.supabase.co", "sb_publishable_1", "abc");
  expect(code).toMatch(/^levi1\.[A-Za-z0-9_-]+$/);
  expect(JSON.parse(Buffer.from(code.slice(6), "base64url").toString("utf8"))).toEqual({ u: "https://x.supabase.co", k: "sb_publishable_1", t: "abc" });
});
