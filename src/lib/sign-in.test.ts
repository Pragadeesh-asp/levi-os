import { describe, expect, it } from "vitest";
import { cleanNewPassword, explainSignInError, isAllowedEmail, notAllowedProblem, parseEmailSecret } from "./sign-in";

describe("parseEmailSecret", () => {
  it("accepts a code, with or without spaces", () => {
    expect(parseEmailSecret(" 123 456 ")).toEqual({ kind: "code", token: "123456" });
    expect(parseEmailSecret("12345678")).toEqual({ kind: "code", token: "12345678" });
  });

  it("takes the token out of a pasted sign-in link", () => {
    const hash = "pkce_0123456789abcdef0123456789abcdef";
    expect(parseEmailSecret(`https://abc.supabase.co/auth/v1/verify?token=${hash}&type=magiclink&redirect_to=https://x.test`)).toEqual({ kind: "link", tokenHash: hash });
    expect(parseEmailSecret(`https://x.test/auth/callback?token_hash=${hash}&type=email`)).toEqual({ kind: "link", tokenHash: hash });
  });

  it("refuses anything else", () => {
    for (const value of ["", "12345", "hello", "https://example.test/", "https://example.test/?token=short", null, 5]) {
      expect(parseEmailSecret(value), String(value)).toBeNull();
    }
  });
});

describe("isAllowedEmail", () => {
  it("lets only the listed owner in, whatever the capitals", () => {
    const env = { LEVI_OWNER_EMAIL: "Me@Example.test, other@example.test", VERCEL: "1" };
    expect(isAllowedEmail("me@example.test", env)).toBe(true);
    expect(isAllowedEmail("OTHER@example.test", env)).toBe(true);
    expect(isAllowedEmail("stranger@example.test", env)).toBe(false);
    expect(isAllowedEmail(undefined, env)).toBe(false);
  });

  it("is open on a PC without the setting, and closed online without it", () => {
    expect(isAllowedEmail("me@example.test", {})).toBe(true);
    expect(isAllowedEmail("me@example.test", { VERCEL: "1" })).toBe(false);
    expect(isAllowedEmail("me@example.test", { VERCEL: "1", LEVI_OWNER_EMAIL: " , " })).toBe(false);
  });
});

it("forgives quotes and tells a missing owner from a different one", () => {
  expect(isAllowedEmail("me@example.test", { VERCEL: "1", LEVI_OWNER_EMAIL: ' "me@example.test" ' })).toBe(true);
  expect(notAllowedProblem({ LEVI_OWNER_EMAIL: "" })).toBe("owner_missing");
  expect(notAllowedProblem({ LEVI_OWNER_EMAIL: "me@example.test" })).toBe("not_allowed");
});

describe("cleanNewPassword", () => {
  it("wants length and a matching repeat", () => {
    expect(cleanNewPassword("correct horse", "correct horse")).toBe("correct horse");
    expect(() => cleanNewPassword("short", "short")).toThrow(/at least 12/);
    expect(() => cleanNewPassword("correct horse", "correct house")).toThrow(/don't match/);
    expect(() => cleanNewPassword("é".repeat(40), "é".repeat(40))).toThrow(/too long/);
  });
});

it("explains the common failures and passes the rest through", () => {
  expect(explainSignInError("otp_expired", "x")).toMatch(/expired/);
  expect(explainSignInError("otp_disabled", "x")).toMatch(/no account/);
  expect(explainSignInError(undefined, "Network down")).toBe("Network down");
});
