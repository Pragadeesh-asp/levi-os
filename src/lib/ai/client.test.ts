import { createServer, type Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { chat } from "./client";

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
