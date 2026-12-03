/**
 * The one-time code the player pastes into LEVI Command Center: the project's public
 * address and publishable key (both already in every page LEVI Leveling serves) plus the
 * connection's secret token. Read-only; revoked from Settings.
 */
export const CONNECT_PREFIX = "levi1.";

export function connectCode(url: string, publishableKey: string, token: string): string {
  return CONNECT_PREFIX + Buffer.from(JSON.stringify({ u: url, k: publishableKey, t: token }), "utf8").toString("base64url");
}
