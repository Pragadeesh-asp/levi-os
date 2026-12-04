import { createServer, type Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { ask, chat } from "./client";

let server: Server | null = null;
async function stub(status: number, body: string, headers: Record<string, string> = {}) {
  const seen: { url?: string; auth?: string; body?: { model: string; messages: unknown[] } } = {};
  server = createServer((req, res) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => {
      Object.assign(seen, { url: req.url, auth: req.headers.authorization, body: JSON.parse(data) });
      res.writeHead(status, { "content-type": "application/json", ...headers });
      res.end(body);
    });
  });
  await new Promise<void>((done) => server!.listen(0, "127.0.0.1", done));
  process.env.FREELLMAPI_API_KEY = "freellmapi-test";
  process.env.FREELLMAPI_BASE_URL = `http://127.0.0.1:${(server!.address() as { port: number }).port}/v1`;
  return seen;
}
afterEach(() => {
  server?.close();
  server = null;
  delete process.env.FREELLMAPI_API_KEY;
  delete process.env.FREELLMAPI_BASE_URL;
});

describe("chat over HTTP", () => {
  it("sends the unified key and model auto, and reports which provider answered", async () => {
    const seen = await stub(200, JSON.stringify({ model: "x", choices: [{ message: { content: "{}" } }] }), { "x-routed-via": "groq/llama" });
    const reply = await chat([{ role: "user", content: "hi" }]);
    expect(reply).toEqual({ content: "{}", model: "groq/llama" });
    expect(seen).toMatchObject({ url: "/v1/chat/completions", auth: "Bearer freellmapi-test", body: { model: "auto" } });
  });
  it("turns a rejected key, an empty answer and a closed proxy into clear messages", async () => {
    await stub(401, "{}");
    await expect(chat([{ role: "user", content: "hi" }])).rejects.toThrow(/rejected the key/);
    server!.close();
    await stub(200, JSON.stringify({ choices: [] }));
    await expect(chat([{ role: "user", content: "hi" }])).rejects.toThrow(/empty answer/);
    process.env.FREELLMAPI_BASE_URL = "http://127.0.0.1:1/v1";
    await expect(chat([{ role: "user", content: "hi" }])).rejects.toThrow(/Open the FreeLLMAPI app/);
  });
});

describe("ask", () => {
  async function sequence(replies: { status?: number; content?: string }[]) {
    let calls = 0;
    await stub(200, "{}");
    server!.removeAllListeners("request");
    server!.on("request", (req, res) => {
      req.resume();
      const reply = replies[Math.min(calls, replies.length - 1)];
      calls += 1;
      res.writeHead(reply.status ?? 200, { "content-type": "application/json" });
      res.end(JSON.stringify({ model: `m${calls}`, choices: [{ message: { content: reply.content ?? "" } }] }));
    });
    return () => calls;
  }
  const number = (text: string) => {
    if (!/^\d+$/.test(text)) throw new Error("not a number");
    return Number(text);
  };

  it("tries again after a failure, an empty answer or one it cannot read", async () => {
    const calls = await sequence([{ status: 502 }, { content: "chatter" }, { content: "42" }]);
    expect(await ask([{ role: "user", content: "hi" }], number)).toEqual({ value: 42, model: "m3" });
    expect(calls()).toBe(3);
  });

  it("gives up after three attempts and reports the last problem", async () => {
    const calls = await sequence([{ content: "chatter" }]);
    await expect(ask([{ role: "user", content: "hi" }], number)).rejects.toThrow("not a number");
    expect(calls()).toBe(3);
  });

  it("does not repeat what a retry cannot fix", async () => {
    const calls = await sequence([{ status: 401 }]);
    await expect(ask([{ role: "user", content: "hi" }], number)).rejects.toThrow(/rejected the key/);
    expect(calls()).toBe(1);
  });
});
