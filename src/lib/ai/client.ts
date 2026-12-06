/**
 * Server-side client for FreeLLMAPI (https://github.com/tashfeenahmed/freellmapi), the
 * local proxy that pools free LLM tiers behind one OpenAI-compatible endpoint.
 *
 * Configuration (.env.local, server only — never NEXT_PUBLIC_):
 *   FREELLMAPI_API_KEY   the unified key from FreeLLMAPI's dashboard (Keys → Unified API key)
 *   FREELLMAPI_BASE_URL  default http://localhost:31415/v1, the desktop app (its server edition uses 3001)
 *   FREELLMAPI_MODEL     default "auto" (FreeLLMAPI picks and fails over across providers)
 *
 * Online, FreeLLMAPI on the PC is out of reach. Any other OpenAI-compatible service works
 * there with the same three variables: its key, its base URL and one of its model names.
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
  const configured = env.FREELLMAPI_BASE_URL?.trim();
  // A hosted copy has no FreeLLMAPI of its own on localhost.
  if (!configured && env.VERCEL) return null;
  const baseUrl = (configured || "http://localhost:31415/v1").replace(/\/+$/, "");
  const model = env.FREELLMAPI_MODEL?.trim() || "auto";
  return { baseUrl, apiKey, model };
}

/** True when the AI is FreeLLMAPI on this computer rather than an online service. */
export function isLocalAi(baseUrl: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(baseUrl);
}

/** What to do when AI is off, for where this copy runs. */
export function aiSetupHint(env: Record<string, string | undefined> = process.env): string {
  return env.VERCEL
    ? "AI is off online. Add FREELLMAPI_API_KEY, FREELLMAPI_BASE_URL and FREELLMAPI_MODEL for an online AI service in the hosting settings."
    : "Open the FreeLLMAPI app, copy its unified key (Keys → Unified API key), add FREELLMAPI_API_KEY=… to LEVI Leveling's .env.local, and restart LEVI Leveling.";
}

export function isAiConfigured(): boolean {
  return getAiConfig() !== null;
}

/** Text, or text and pictures for a model that can see (a receipt photo). */
export type ChatContent = string | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[];

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: ChatContent;
}

/** The model that reads photos: LEVI_VISION_MODEL, else the usual model. */
export function visionModel(env: Record<string, string | undefined> = process.env): string | null {
  const config = getAiConfig(env);
  return config ? env.LEVI_VISION_MODEL?.trim() || config.model : null;
}

export interface ChatResult {
  content: string;
  /** "<platform>/<model>" from FreeLLMAPI's X-Routed-Via header, else the response's model. */
  model: string;
}

/** A failure the player can act on; the message is safe to show. */
export class AiError extends Error {
  /** `retry`: another attempt may succeed, because FreeLLMAPI picks a model each time. */
  constructor(message: string, readonly retry = false) {
    super(message);
  }
}

/** Turns an HTTP failure from FreeLLMAPI into a message the player can act on. */
export function describeAiFailure(status: number, body: string, local = true): string {
  if (!local) {
    if (status === 401 || status === 403) return "The AI service rejected the key. Check FREELLMAPI_API_KEY in the hosting settings.";
    if (status === 429) return "The AI service's limit is used up for now. Try again later.";
    if (status === 400 || status === 404) return "The AI service refused the request. Check FREELLMAPI_MODEL and FREELLMAPI_BASE_URL.";
    return status >= 500 ? "The AI service failed to answer. Try again shortly." : `The AI service answered with HTTP ${status}.`;
  }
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
  options: { maxTokens?: number; temperature?: number; timeoutMs?: number; model?: string; fetchImpl?: typeof fetch } = {},
): Promise<ChatResult> {
  const config = getAiConfig();
  if (!config) throw new AiError(`AI is not set up. ${aiSetupHint()}`);
  const doFetch = options.fetchImpl ?? fetch;
  let response: Response;
  let text: string;
  try {
    response = await doFetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: options.model ?? config.model,
        messages,
        temperature: options.temperature ?? 0.8,
        max_tokens: options.maxTokens ?? 1200,
      }),
      signal: AbortSignal.timeout(options.timeoutMs ?? 60_000),
      cache: "no-store",
    });
    text = await response.text();
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "TimeoutError" || name === "AbortError") throw new AiError("The AI took too long to answer. Try again.", true);
    throw new AiError(
      isLocalAi(config.baseUrl)
        ? "Could not reach FreeLLMAPI. Open the FreeLLMAPI app (it serves http://localhost:31415) and try again."
        : "Could not reach the AI service. Try again shortly.",
    );
  }
  if (!response.ok) throw new AiError(describeAiFailure(response.status, text, isLocalAi(config.baseUrl)), response.status >= 500);
  let content = "";
  let model = "";
  try {
    const body = JSON.parse(text) as { model?: string; choices?: { message?: { content?: string } }[] };
    content = body.choices?.[0]?.message?.content ?? "";
    model = body.model ?? "";
  } catch {
    throw new AiError("The AI returned something that is not JSON.", true);
  }
  if (!content.trim()) throw new AiError("The AI returned an empty answer. Try again.", true);
  return { content, model: response.headers.get("x-routed-via") ?? (model || config.model) };
}

const ATTEMPTS = 3;

/**
 * Asks until the answer is usable. Models differ: one may hang, stop early or wrap the answer
 * in chatter, and the next attempt usually reaches another one. Problems a retry cannot fix
 * (a rejected key, FreeLLMAPI closed, a used-up limit) are reported at once.
 */
export async function ask<T>(
  messages: ChatMessage[],
  parse: (content: string) => T,
  options: { temperature?: number; timeoutMs?: number; maxTokens?: number; model?: string } = {},
): Promise<{ value: T; model: string }> {
  let last: unknown;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      // Room for models that think out loud before answering.
      const reply = await chat(messages, { maxTokens: 4000, timeoutMs: 25_000, ...options });
      return { value: parse(reply.content), model: reply.model };
    } catch (error) {
      if (error instanceof AiError && !error.retry) throw error;
      last = error;
    }
  }
  throw last;
}
