// Cases adapted from hermes-conduit-desktop (test/sharedBrowserGuard.test.ts), commit
// cc86cae54b124c5a0247ee65d67c8853e690e04e, Copyright (c) 2026 Eric, MIT.
// See legal/licenses/hermes-conduit-desktop-cc86cae-MIT.txt.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";
import type { BrowserAutomationPressProbe } from "@getpaseo/protocol/browser-automation/press-guard";
import type { BrowserAutomationCommand } from "@getpaseo/protocol/browser-automation/rpc-schemas";
import { BrowserToolsBroker } from "../../../server/browser-tools/broker.js";
import type { BrowserToolsResponsePayload } from "../../../server/browser-tools/errors.js";
import { PressGuardBook } from "./book.js";
import { BrowserPressGuard } from "./guard.js";
import { PressPrompts } from "./prompts.js";
import { heldKind, wordKind } from "./rules.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const BROWSER_ID = "11111111-1111-4111-8111-111111111111";
const AGENT = "agent-1";

const probe = (over: Partial<BrowserAutomationPressProbe> = {}): BrowserAutomationPressProbe => ({
  mode: "click",
  label: "Continue",
  control: "button",
  submits: false,
  writes: false,
  pays: false,
  site: "shop.example.com",
  url: "https://shop.example.com/cart",
  title: "Cart",
  ...over,
});

const click: BrowserAutomationCommand = {
  command: "click",
  args: {
    browserId: BROWSER_ID,
    ref: "@e1",
    button: "left",
    doubleClick: false,
    modifiers: [],
  },
};

describe("what is held", () => {
  it("knows the words for buying, deleting and sending", () => {
    for (const label of ["Buy now", "Pay $42.10", "Jetzt kaufen", "注文を確定する", "提交订单"])
      expect(wordKind(label), label).toBe("spend");
    for (const label of ["Delete", "Cancel subscription", "Удалить", "取消訂閱"])
      expect(wordKind(label), label).toBe("delete");
    for (const label of ["Send", "Post", "Envoyer", "送信"])
      expect(wordKind(label), label).toBe("send");
    for (const label of ["Continue", "Search", "Sign in", "Posts", "Add to cart", "Cancel"])
      expect(wordKind(label), label).toBeNull();
  });

  it("holds a checkout's buttons, written words going out and shortcut keys", () => {
    expect(heldKind("ask", probe({ pays: true }))).toBe("spend");
    expect(heldKind("ask", probe({ submits: true, writes: true }))).toBe("send");
    expect(heldKind("ask", probe({ control: "other", label: "", shortcut: "delete" }))).toBe(
      "delete",
    );
    expect(heldKind("ask", probe({ control: "field", label: "Send a message" }))).toBeNull();
    expect(heldKind("ask", probe())).toBeNull();
    expect(heldKind("every", probe())).toBe("press");
    expect(heldKind("never", probe({ label: "Buy now" }))).toBeNull();
  });
});

describe("the hold", () => {
  let directory: string;
  let book: PressGuardBook;
  let cards: AgentPermissionRequest[];
  let prompts: PressPrompts;
  let guard: BrowserPressGuard;
  let running: boolean;
  let seen: BrowserAutomationPressProbe;

  const looked = (): BrowserToolsResponsePayload => ({
    requestId: "r",
    ok: true,
    result: { command: "probe_press", browserId: BROWSER_ID, outcome: "press", press: seen },
  });
  const check = (look: () => BrowserToolsResponsePayload = looked, command = click) =>
    guard.check({
      agentId: AGENT,
      requestId: "r",
      command,
      probe: async () => look(),
    });
  /** Answers the next card the way a client would. */
  const answer = async (choice: string, owner = true) => {
    await expect.poll(() => cards.length, { timeout: 10_000 }).toBeGreaterThan(0);
    const card = cards.shift()!;
    return prompts.respond(
      AGENT,
      card.id,
      { behavior: choice === "deny" ? "deny" : "allow", selectedActionId: choice },
      { owner },
    );
  };
  const message = (payload: BrowserToolsResponsePayload | null) =>
    payload && !payload.ok ? payload.error.message : null;

  beforeEach(async () => {
    directory = await createTempDir("press-guard-", { cleanup: "manual" });
    book = new PressGuardBook(directory);
    await book.load();
    cards = [];
    running = true;
    seen = probe({ label: "Place order" });
    prompts = new PressPrompts({
      getAgent: () => ({ provider: "claude" }),
      publishSitePrompt: async (_agentId, request) => {
        cards.push(request);
      },
      resolveSitePrompt: async () => undefined,
    });
    guard = new BrowserPressGuard({ book, prompts, isLive: () => running, waitMs: 2_000 });
  });

  afterEach(async () => {
    await removeTempDir(directory);
  });

  it("asks nothing of an agent in a mode that skips prompts, unless the owner chose to", async () => {
    let skips = true;
    guard = new BrowserPressGuard({
      book,
      prompts,
      isLive: () => running,
      skipsPrompts: () => skips,
      waitMs: 2_000,
    });
    // Buying still asks in that mode; the other cards are skipped.
    seen = probe({ label: "Delete" });
    expect(await check()).toBeNull();
    expect(cards).toHaveLength(0);

    // Switching the mode back is felt by the very next press.
    skips = false;
    const held = check();
    await answer("deny");
    expect(message(await held)).toContain("did not allow");

    skips = true;
    await book.setAskUnattended(true);
    const chosen = check();
    await answer("deny");
    expect(message(await chosen)).toContain("did not allow");
    const reloaded = new PressGuardBook(directory);
    await reloaded.load();
    expect(reloaded.get().askUnattended).toBe(true);

    await book.setAskUnattended(false);
    await book.setLevel("every");
    const every = check();
    await answer("deny");
    expect(message(await every)).toContain("did not allow");
  });

  it("lets an ordinary click through without asking", async () => {
    seen = probe();
    expect(await check()).toBeNull();
    expect(cards).toHaveLength(0);
  });

  it("asks once, and asks again for the next one", async () => {
    const first = check();
    await answer("once");
    expect(await first).toBeNull();
    const second = check();
    await answer("deny");
    expect(message(await second)).toContain("did not allow");
  });

  it("remembers this chat and, for always, the site across restarts", async () => {
    const chat = check();
    await answer("session");
    expect(await chat).toBeNull();
    expect(await check()).toBeNull();

    seen = probe({ label: "Delete" });
    const always = check();
    await answer("always");
    expect(await always).toBeNull();
    const reopened = new PressGuardBook(directory);
    await reopened.load();
    expect(reopened.get().always).toMatchObject([{ site: "shop.example.com", kind: "delete" }]);
  });

  it("asks about what the host cannot read, offering only once or deny", async () => {
    const held = check(() => ({
      requestId: "r",
      ok: false,
      error: { code: "browser_unsupported", message: "old host", retryable: false },
    }));
    await expect.poll(() => cards.length, { timeout: 10_000 }).toBe(1);
    expect(cards[0].actions?.map((action) => action.id)).toEqual(["once", "deny"]);
    await answer("deny");
    expect(message(await held)).toContain("Nothing was pressed");
  });

  it("passes a stale ref straight back", async () => {
    const stale = await check(() => ({
      requestId: "other",
      ok: false,
      error: { code: "browser_stale_ref", message: "stale", retryable: false },
    }));
    expect(stale).toMatchObject({ requestId: "r", ok: false });
    expect(cards).toHaveLength(0);
  });

  it("presses nothing when the page changed while the person decided", async () => {
    const held = check();
    await expect.poll(() => cards.length, { timeout: 10_000 }).toBe(1);
    seen = probe({ label: "Place order and subscribe" });
    await answer("once");
    expect(message(await held)).toContain("page changed");
  });

  it("presses nothing when the chat was stopped", async () => {
    const held = check();
    await expect.poll(() => cards.length, { timeout: 10_000 }).toBe(1);
    running = false;
    await answer("once");
    expect(message(await held)).toContain("stopped");
  });

  it("tells the agent it is held, then honours a late answer once", async () => {
    guard = new BrowserPressGuard({ book, prompts, isLive: () => running, waitMs: 5 });
    expect(message(await check())).toContain("Amble held this");
    await answer("once");
    await expect.poll(async () => check(), { timeout: 10_000 }).toBeNull();
    expect(message(await check())).toContain("Amble held this");
  });

  it("does not let someone who is not the owner allow", async () => {
    const held = check();
    await expect.poll(() => cards.length, { timeout: 10_000 }).toBe(1);
    const card = cards[0];
    expect(await answer("once", false)).toMatchObject({ behavior: "deny" });
    expect(prompts.respond(AGENT, card.id, { behavior: "deny" }, { owner: false })).toMatchObject({
      behavior: "deny",
    });
    expect(message(await held)).toContain("did not allow");
  });

  it("asks before a script at the default level", async () => {
    const script: BrowserAutomationCommand = {
      command: "evaluate",
      args: { browserId: BROWSER_ID, function: "() => document.forms[0].submit()" },
    };
    seen = probe({ label: "", control: "other" });
    const held = check(looked, script);
    await expect.poll(() => cards.length, { timeout: 10_000 }).toBe(1);
    expect(cards[0].title).toContain("run a script");
    expect(cards[0].description).toContain("document.forms[0].submit()");
    await answer("deny");
    expect(await held).not.toBeNull();
  });

  it("asks before every press when the settings file cannot be read", async () => {
    await writeFile(path.join(directory, "browser-press-guard.json"), "{ not json");
    const broken = new PressGuardBook(directory);
    await broken.load();
    expect(broken.level).toBe("every");
    expect(await readFile(path.join(directory, "browser-press-guard.json"), "utf8")).toBe(
      "{ not json",
    );
  });

  it("keeps a held click from reaching the browser host", async () => {
    const sent: string[] = [];
    const broker = new BrowserToolsBroker({ guardPress: (press) => guard.check(press) });
    broker.registerClient({
      id: "host",
      hostKind: "desktop app",
      supportedCommands: ["click", "probe_press"],
      sendBrowserAutomationRequest: (request) => {
        sent.push(request.command.command);
        queueMicrotask(() => {
          broker.receiveResponse({
            type: "browser.automation.execute.response",
            payload: {
              requestId: request.requestId,
              ok: true,
              result: {
                command: "probe_press",
                browserId: BROWSER_ID,
                outcome: "press",
                press: seen,
              },
            },
          });
        });
      },
    });
    const held = broker.execute({ command: click, agentId: AGENT, source: "agent-tool" });
    await answer("deny");
    expect(await held).toMatchObject({ ok: false, error: { code: "browser_denied" } });
    expect(sent).toEqual(["probe_press"]);
  });
});
