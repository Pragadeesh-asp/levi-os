/**
 * Server-side client for FreeLLMAPI (https://github.com/tashfeenahmed/freellmapi), the
 * local proxy that pools free LLM tiers behind one OpenAI-compatible endpoint.
 *
 * Configuration (.env.local, server only — never NEXT_PUBLIC_):
 *   FREELLMAPI_API_KEY   the unified key from FreeLLMAPI's dashboard (Keys → Unified API key)
 *   FREELLMAPI_BASE_URL  default http://localhost:3001/v1
 *   FREELLMAPI_MODEL     default "auto" (FreeLLMAPI picks and fails over across providers)
 *
 * Only ever imported by server actions and server components.
 */

export interface AiConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export function getAiConfig(env: Record<string, string | undefined> = process.env): AiConfig | null {
  const apiKey = env.FREELLMAPI_API_KEY?.trim();
  if (!apiKey) return null;
  const baseUrl = (env.FREELLMAPI_BASE_URL?.trim() || "http://localhost:3001/v1").replace(/\/+$/, "");
  const model = env.FREELLMAPI_MODEL?.trim() || "auto";
  return { baseUrl, apiKey, model };
}

export function isAiConfigured(): boolean {
  return getAiConfig() !== null;
}

export interface ChatMessage {
  role: "system" | "user";
  content: string;
}

export interface ChatResult {
  content: string;
  /** "<platform>/<model>" from FreeLLMAPI's X-Routed-Via header, else the response's model. */
  model: string;
}

/** A failure the player can act on; the message is safe to show. */
export class AiError extends Error {}

/** Turns an HTTP failure from FreeLLMAPI into a message the player can act on. */
export function describeAiFailure(status: number, body: string): string {
  let code = "";
  try {
    code = (JSON.parse(body) as { error?: { code?: string } }).error?.code ?? "";
  } catch {
    // not JSON
  }
  if (status === 401 || status === 403) return "FreeLLMAPI rejected the key. Check FREELLMAPI_API_KEY in .env.local (the unified key from its dashboard).";
  if (status === 429 && code === "quota_exceeded") return "Every free AI provider in FreeLLMAPI has used its monthly quota. It resets next month, or add more providers in FreeLLMAPI.";
  if (status === 429) return "The free AI providers are busy right now. Try again in a minute.";
  if (status === 400) return "FreeLLMAPI refused the request (check FREELLMAPI_MODEL).";
  if (status >= 500) return "The AI providers failed to answer. Try again shortly.";
  return `FreeLLMAPI answered with HTTP ${status}.`;
}

export async function chat(
  messages: ChatMessage[],
  options: { maxTokens?: number; temperature?: number; timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<ChatResult> {
  const config = getAiConfig();
  if (!config) throw new AiError("AI is not set up. Add FREELLMAPI_API_KEY to .env.local and restart LEVI Leveling.");
  const doFetch = options.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await doFetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: config.model,
        messages,
        temperature: options.temperature ?? 0.8,
        max_tokens: options.maxTokens ?? 1200,
      }),
      signal: AbortSignal.timeout(options.timeoutMs ?? 60_000),
      cache: "no-store",
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "TimeoutError" || name === "AbortError") throw new AiError("The AI took too long to answer. Try again.");
    throw new AiError("Could not reach FreeLLMAPI. Open the FreeLLMAPI app (it serves http://localhost:3001) and try again.");
  }
  const text = await response.text();
  if (!response.ok) throw new AiError(describeAiFailure(response.status, text));
  let content = "";
  let model = "";
  try {
    const body = JSON.parse(text) as { model?: string; choices?: { message?: { content?: string } }[] };
    content = body.choices?.[0]?.message?.content ?? "";
    model = body.model ?? "";
  } catch {
    throw new AiError("FreeLLMAPI returned something that is not JSON.");
  }
  if (!content.trim()) throw new AiError("The AI returned an empty answer. Try again.");
  return { content, model: response.headers.get("x-routed-via") ?? (model || config.model) };
}
