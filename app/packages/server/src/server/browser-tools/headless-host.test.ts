import { existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BrowserAutomationCommand } from "@getpaseo/protocol/browser-automation/rpc-schemas";
import { BrowserToolsBroker } from "./broker.js";
import {
  createHeadlessBrowserHost,
  HEADLESS_BROWSER_HOST_KIND,
  isBlockedHeadlessDestination,
  type HeadlessBrowserHost,
} from "./headless-host.js";

const PAGE = `<!doctype html><title>Fixture</title>
<h1>Cloud fixture</h1>
<label>Name <input aria-label="name"></label>
<button onclick="document.getElementById('out').textContent='Hello '+document.querySelector('input').value;console.log('clicked')">Greet</button>
<p id="out"></p>`;

const chromiumAvailable = existsSync(chromium.executablePath());

function wire(maxTabs?: number) {
  let host: HeadlessBrowserHost | undefined;
  const broker = new BrowserToolsBroker({ preferredHostKind: HEADLESS_BROWSER_HOST_KIND });
  host = createHeadlessBrowserHost({
    ...(maxTabs ? { maxTabs } : {}),
    respond: (response) => broker.receiveResponse(response, [host?.client.id ?? ""]),
  });
  broker.registerClient(host.client);
  const run = (command: BrowserAutomationCommand) =>
    broker.execute({ command, workspaceId: "workspace-a", timeoutMs: 30_000 });
  return { host, broker, run };
}

describe("broker host preference", () => {
  it("sends new tabs to the preferred host kind even when another host registered later", async () => {
    const seen: string[] = [];
    const broker = new BrowserToolsBroker({ preferredHostKind: "headless-chromium" });
    const fake = (id: string, hostKind: string) => ({
      id,
      hostKind,
      supportedCommands: ["new_tab" as const],
      sendBrowserAutomationRequest(request: { requestId: string }) {
        seen.push(id);
        broker.receiveResponse(
          {
            type: "browser.automation.execute.response",
            payload: {
              requestId: request.requestId,
              ok: true,
              result: {
                command: "new_tab",
                browserId: "11111111-1111-4111-8111-111111111111",
                workspaceId: "w",
                url: "about:blank",
              },
            },
          },
          [id],
        );
      },
    });
    broker.registerClient(fake("cloud", "headless-chromium"));
    broker.registerClient(fake("electron", "desktop"));
    await broker.execute({ command: { command: "new_tab", args: {} } });
    expect(seen).toEqual(["cloud"]);
  });
});

describe("blocked destinations", () => {
  it.each([
    ["http://169.254.169.254/computeMetadata/v1/", true],
    ["http://metadata.google.internal/", true],
    ["http://[fe80::1]/", true],
    ["http://169.254.10.20/", true],
    ["https://example.com/", false],
    ["http://127.0.0.1:3000/", false],
  ])("%s -> %s", (url, blocked) => {
    expect(isBlockedHeadlessDestination(url)).toBe(blocked);
  });
});

describe.skipIf(!chromiumAvailable)("headless browser host (real Chromium)", () => {
  let server: Server;
  let origin = "";
  beforeAll(async () => {
    server = createServer((_request, response) => {
      response.setHeader("content-type", "text/html");
      response.end(PAGE);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  async function openFixture(run: ReturnType<typeof wire>["run"]) {
    const opened = await run({ command: "new_tab", args: { url: origin } });
    expect(opened.ok && opened.result.command === "new_tab" && opened.result.url).toBe(origin);
    const browserId =
      opened.ok && opened.result.command === "new_tab" ? opened.result.browserId : "";
    const snapshot = await run({ command: "snapshot", args: { browserId } });
    if (!snapshot.ok || snapshot.result.command !== "snapshot") throw new Error("snapshot failed");
    const textbox = /textbox "name" \[ref=(e\d+)\]/.exec(snapshot.result.snapshot)?.[1];
    const button = /button "Greet" \[ref=(e\d+)\]/.exec(snapshot.result.snapshot)?.[1];
    expect(textbox).toBeTruthy();
    expect(button).toBeTruthy();
    expect(snapshot.result.stats.refCount).toBeGreaterThanOrEqual(2);
    return { browserId, textbox: `@${textbox}`, button: `@${button}` };
  }

  const click = (browserId: string, ref: string) =>
    ({
      command: "click",
      args: { browserId, ref, button: "left", doubleClick: false, modifiers: [] },
    }) as const;

  it("fills and clicks by snapshot ref, then evaluates against the page and an element", async () => {
    const { host, run } = wire();
    try {
      const { browserId, textbox, button } = await openFixture(run);
      expect(
        (await run({ command: "fill", args: { browserId, ref: textbox, value: "Amble" } })).ok,
      ).toBe(true);
      expect((await run(click(browserId, button))).ok).toBe(true);
      const text = await run({
        command: "evaluate",
        args: { browserId, function: "() => document.getElementById('out').textContent" },
      });
      expect(text.ok && text.result.command === "evaluate" && text.result.resultJson).toBe(
        '"Hello Amble"',
      );
      const label = await run({
        command: "evaluate",
        args: { browserId, ref: button, function: "(el) => el.textContent" },
      });
      expect(label.ok && label.result.command === "evaluate" && label.result.resultJson).toBe(
        '"Greet"',
      );
      const leftover = await run({
        command: "evaluate",
        args: {
          browserId,
          function: "() => document.querySelectorAll('[data-amble-eval]').length",
        },
      });
      expect(
        leftover.ok && leftover.result.command === "evaluate" && leftover.result.resultJson,
      ).toBe("0");
    } finally {
      await host.dispose();
    }
  }, 60_000);

  it("lists tabs, captures console logs and screenshots, and closes the last tab", async () => {
    const { host, run } = wire();
    try {
      const { browserId, button } = await openFixture(run);
      const tabs = await run({ command: "list_tabs", args: {} });
      expect(
        tabs.ok && tabs.result.command === "list_tabs" && tabs.result.tabs.map((t) => t.title),
      ).toEqual(["Fixture"]);
      await run(click(browserId, button));
      const logs = await run({ command: "logs", args: { browserId, maxEntries: 50 } });
      expect(
        logs.ok &&
          logs.result.command === "logs" &&
          logs.result.console.some((e) => e.message === "clicked"),
      ).toBe(true);
      const shot = await run({ command: "screenshot", args: { browserId, fullPage: false } });
      expect(
        shot.ok && shot.result.command === "screenshot" && [shot.result.width, shot.result.height],
      ).toEqual([1280, 800]);
      expect((await run({ command: "close_tab", args: { browserId } })).ok).toBe(true);
      const after = await run({ command: "list_tabs", args: {} });
      expect(after.ok && after.result.command === "list_tabs" && after.result.tabs).toEqual([]);
    } finally {
      await host.dispose();
    }
  }, 60_000);

  it("reports stale refs, unknown tabs, blocked metadata access and the tab cap", async () => {
    const { host, run } = wire(1);
    try {
      const opened = await run({ command: "new_tab", args: { url: origin } });
      const browserId =
        opened.ok && opened.result.command === "new_tab" ? opened.result.browserId : "";

      const stale = await run({
        command: "click",
        args: { browserId, ref: "@e9999", button: "left", doubleClick: false, modifiers: [] },
      });
      expect(!stale.ok && stale.error.code).toBe("browser_stale_ref");

      const missing = await run({
        command: "snapshot",
        args: { browserId: "22222222-2222-4222-8222-222222222222" },
      });
      expect(!missing.ok && missing.error.code).toBe("browser_tab_not_found");

      const metadata = await run({
        command: "navigate",
        args: { browserId, url: "http://169.254.169.254/computeMetadata/v1/" },
      });
      expect(metadata.ok).toBe(false);

      const second = await run({ command: "new_tab", args: {} });
      expect(!second.ok && second.error.code).toBe("browser_denied");
    } finally {
      await host.dispose();
    }
  }, 60_000);
});

describe("headless host launch probe", () => {
  const fakeLauncher = (failure?: Error) => {
    const closed: string[] = [];
    return {
      closed,
      launcher: {
        async launch() {
          if (failure) throw failure;
          const page = { close: async () => void closed.push("page"), isClosed: () => false };
          return {
            browser: { close: async () => void closed.push("browser") },
            context: { newPage: async () => page },
          } as never;
        },
      },
    };
  };

  it("launches, opens and closes a blank page, then releases the idle browser", async () => {
    const fake = fakeLauncher();
    const host = createHeadlessBrowserHost({ respond: () => {}, launcher: fake.launcher });
    await expect(host.probe()).resolves.toEqual({ available: true });
    expect(fake.closed).toEqual(["page", "browser"]);
    expect(host.ownsTab("missing")).toBe(false);
  });

  it("reports unavailable with a code when Chromium cannot start", async () => {
    const host = createHeadlessBrowserHost({
      respond: () => {},
      launcher: fakeLauncher(new Error("no chromium")).launcher,
    });
    await expect(host.probe()).resolves.toEqual({
      available: false,
      code: "browser_unknown_error",
    });
  });
});
