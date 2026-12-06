import { describe, expect, it } from "vitest";
import { cleanNewPassword, explainSignInError, isAllowedUser, OWNER_ID, parseEmailSecret } from "./sign-in";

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

describe("isAllowedUser", () => {
  const owner = { id: OWNER_ID, email: "owner@example.test" };
  const other = { id: "00000000-0000-4000-8000-000000000001", email: "Other@Example.test" };

  it("when addresses are listed, lets the owner in and nobody unlisted", () => {
    for (const env of [{ VERCEL: "1", LEVI_OWNER_EMAIL: "typo@example.test" }, { LEVI_OWNER_EMAIL: "typo@example.test" }]) {
      expect(isAllowedUser(owner, env)).toBe(true);
      expect(isAllowedUser(other, env)).toBe(false);
      expect(isAllowedUser(null, env)).toBe(false);
    }
  });

  it("lets listed addresses in, whatever the capitals or quotes", () => {
    expect(isAllowedUser(other, { VERCEL: "1", LEVI_OWNER_EMAIL: 'me@example.test, "other@example.test"' })).toBe(true);
    expect(isAllowedUser({ id: other.id }, { VERCEL: "1", LEVI_OWNER_EMAIL: "other@example.test" })).toBe(false);
  });

  it("is open to every account unless addresses are listed", () => {
    expect(isAllowedUser(other, {})).toBe(true);
    expect(isAllowedUser(other, { VERCEL: "1" })).toBe(true);
    expect(isAllowedUser(null, { VERCEL: "1" })).toBe(false);
    expect(isAllowedUser(other, { LEVI_OWNER_EMAIL: "me@example.test" })).toBe(false);
  });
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
