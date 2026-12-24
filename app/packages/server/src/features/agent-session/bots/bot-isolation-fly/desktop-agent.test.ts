import { createServer, type Server } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { desktopAccessToken, mintTakeoverToken } from "./desktop-token.js";

const agentUrl = pathToFileURL(
  resolve(__dirname, "../../../../../../../docker/bot-desktop/agent.mjs"),
).href;
interface AgentModule {
  verifyTakeoverToken(token: string, botId: string, t: string, now: number): boolean;
  inputCommands(event: unknown, bounds: { width: number; height: number }): string[][] | null;
  launchUrl(value: unknown): string | null;
  startAgent(
    env: Record<string, string>,
    deps: {
      now(): number;
      run(file: string, args: string[]): Promise<Buffer>;
      launch?(url: string): void;
    },
  ): Server;
}
const load = async () => (await import(/* @vite-ignore */ agentUrl)) as AgentModule;
const bounds = { width: 1280, height: 800 };

describe("desktop agent token and input validation", () => {
  it("accepts exactly the tokens the host mints", async () => {
    const agent = await load();
    const access = desktopAccessToken("s".repeat(40), "amble-bots", "bot-a");
    const t = mintTakeoverToken(access, "bot-a", 5_000);
    expect(agent.verifyTakeoverToken(access, "bot-a", t, 1_000)).toBe(true);
    expect(agent.verifyTakeoverToken(access, "bot-b", t, 1_000)).toBe(false);
    expect(agent.verifyTakeoverToken(access, "bot-a", t, 5_000)).toBe(false);
    expect(agent.verifyTakeoverToken(access, "bot-a", `${t}.x`, 1_000)).toBe(false);
    expect(agent.verifyTakeoverToken("other", "bot-a", t, 1_000)).toBe(false);
  });

  it("turns valid events into argument vectors and rejects the rest", async () => {
    const { inputCommands } = await load();
    expect(inputCommands({ type: "mouse", action: "down", x: 10, y: 20 }, bounds)).toEqual([
      ["mousemove", "10", "20"],
      ["mousedown", "1"],
    ]);
    expect(inputCommands({ type: "key", key: "Return" }, bounds)).toEqual([
      ["key", "--", "Return"],
    ]);
    expect(inputCommands({ type: "text", text: "hi; rm -rf /" }, bounds)).toEqual([
      ["type", "--delay", "40", "--", "hi; rm -rf /"],
    ]);
    expect(inputCommands({ type: "mouse", action: "move", x: 5000, y: 1 }, bounds)).toBeNull();
    expect(inputCommands({ type: "key", key: "a b" }, bounds)).toBeNull();
    expect(inputCommands({ type: "key", key: "--help" }, bounds)).toBeNull();
    expect(inputCommands({ type: "text", text: "" }, bounds)).toBeNull();
    // Non-ASCII text (accents, CJK, astral emoji) reaches xdotool unchanged, as one argument.
    for (const text of ["é", "中文", "😀", "naïve 日本語 🎉"]) {
      expect(inputCommands({ type: "text", text }, bounds)).toEqual([
        ["type", "--delay", "40", "--", text],
      ]);
    }
    expect(inputCommands({ type: "nope" }, bounds)).toBeNull();
  });
});

describe("desktop agent http", () => {
  let server: Server | undefined;
  afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())));

  it("serves frames to the bearer, input to the bearer or takeover, and refuses everything else", async () => {
    const agent = await load();
    const access = desktopAccessToken("s".repeat(40), "amble-bots", "bot-a");
    const calls: string[] = [];
    const probe = createServer();
    await new Promise<void>((ok) => probe.listen(0, "127.0.0.1", ok));
    const port = (probe.address() as { port: number }).port;
    await new Promise<void>((ok) => probe.close(() => ok()));
    server = agent.startAgent(
      {
        AMBLE_DESKTOP_TOKEN: access,
        AMBLE_DESKTOP_BOT_ID: "bot-a",
        AMBLE_DESKTOP_PORT: String(port),
      },
      {
        now: () => 1_000,
        run: async (file, args) => {
          calls.push(`${file} ${args.join(" ")}`);
          return file === "xdotool" && args[0] === "getdisplaygeometry"
            ? Buffer.from("1280 800\n")
            : Buffer.from("PNGDATA");
        },
      },
    );
    await new Promise((ok) => setTimeout(ok, 50));
    const base = `http://127.0.0.1:${port}`;
    const takeover = mintTakeoverToken(access, "bot-a", 9_000);

    expect((await fetch(`${base}/healthz`)).status).toBe(200);
    expect((await fetch(`${base}/v1/screenshot`)).status).toBe(401);
    const shot = await fetch(`${base}/v1/screenshot`, {
      headers: { authorization: `Bearer ${access}` },
    });
    expect(shot.status).toBe(200);
    expect(shot.headers.get("content-type")).toBe("image/png");
    expect(
      (await fetch(`${base}/v1/screenshot`, { headers: { authorization: "Bearer x" } })).status,
    ).toBe(401);

    const input = (headers: Record<string, string>) =>
      fetch(`${base}/v1/input`, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({ type: "key", key: "Return" }),
      });
    expect((await input({ authorization: "Bearer wrong" })).status).toBe(401);
    expect((await input({})).status).toBe(401);
    expect((await input({ authorization: `Bearer ${access}` })).status).toBe(204);
    expect((await input({ "x-takeover": takeover })).status).toBe(204);
    expect(calls).toContain("xdotool key -- Return");

    expect((await fetch(`${base}/`)).status).toBe(401);
    const page = await fetch(`${base}/?t=${takeover}`);
    expect(page.status).toBe(200);
    expect(page.headers.get("content-security-policy")).toContain("default-src 'none'");
    const html = await page.text();
    expect(html).not.toContain(access);
    // Dead keys, IME composition and astral characters need an editable focus target and a
    // code-point (not UTF-16 unit) check; a plain image only sees one keydown per unit.
    expect(html).toContain('id="ime"');
    expect(html).toContain("compositionend");
    expect(html).toContain("Array.from(text).length");
  });
});

describe("desktop agent launch validation", () => {
  it("opens only http(s) and short data:text/html URLs", async () => {
    const { launchUrl } = await load();
    expect(launchUrl(undefined)).toBe("about:blank");
    expect(launchUrl("https://example.com/a")).toBe("https://example.com/a");
    expect(launchUrl("data:text/html,<p>hi</p>")).toBe("data:text/html,<p>hi</p>");
    expect(launchUrl("file:///etc/passwd")).toBeNull();
    expect(launchUrl("javascript:alert(1)")).toBeNull();
    expect(launchUrl("--remote-debugging-port=1")).toBeNull();
    expect(launchUrl("x".repeat(3000))).toBeNull();
  });
});
