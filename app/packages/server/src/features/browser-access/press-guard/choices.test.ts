import express from "express";
import { once } from "node:events";
import { createServer } from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";
import type { BrowserAutomationPressProbe } from "@getpaseo/protocol/browser-automation/press-guard";
import type { BrowserAutomationCommand } from "@getpaseo/protocol/browser-automation/rpc-schemas";
import type { BrowserToolsResponsePayload } from "../../../server/browser-tools/errors.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
import { PressGuardBook } from "./book.js";
import { BrowserPressGuard } from "./guard.js";
import { PressPrompts } from "./prompts.js";
import { createBrowserPressGuardRoutes } from "./routes.js";

const BROWSER_ID = "11111111-1111-4111-8111-111111111111";
const AGENT = "agent-1";
const SECRET = "hunter2-do-not-show";

const probe = (over: Partial<BrowserAutomationPressProbe> = {}): BrowserAutomationPressProbe => ({
  mode: "click",
  label: "",
  control: "other",
  submits: false,
  writes: false,
  pays: false,
  site: "resend.com",
  url: "https://resend.com/emails",
  title: "Emails",
  secrets: [],
  ...over,
});

const on = { browserId: BROWSER_ID };
const script: BrowserAutomationCommand = {
  command: "evaluate",
  args: { ...on, function: "() => document.title" },
};
const upload: BrowserAutomationCommand = {
  command: "upload",
  args: { ...on, ref: "@e1", filePaths: ["/tmp/a.csv"] },
};
const click: BrowserAutomationCommand = {
  command: "click",
  args: { ...on, ref: "@e1", button: "left", doubleClick: false, modifiers: [] },
};
const fill: BrowserAutomationCommand = {
  command: "fill",
  args: { ...on, ref: "@e1", value: SECRET },
};
const type: BrowserAutomationCommand = { command: "type", args: { ...on, text: SECRET } };
const oneKey: BrowserAutomationCommand = { command: "keypress", args: { ...on, key: "h" } };

describe("what the owner chose to be asked about", () => {
  let directory: string;
  let book: PressGuardBook;
  let cards: AgentPermissionRequest[];
  let notes: string[];
  let prompts: PressPrompts;
  let guard: BrowserPressGuard;
  let shared: boolean;
  let off: boolean;
  let looks: number;
  let seen: BrowserAutomationPressProbe;

  const check = (command: BrowserAutomationCommand) =>
    guard.check({
      agentId: AGENT,
      requestId: "r",
      command,
      probe: async (): Promise<BrowserToolsResponsePayload> => {
        looks++;
        return {
          requestId: "r",
          ok: true,
          result: { command: "probe_press", browserId: BROWSER_ID, outcome: "press", press: seen },
        };
      },
    });
  /** Runs the command, expects a card for it, and denies it. */
  const expectCard = async (command: BrowserAutomationCommand) => {
    const held = check(command);
    await expect.poll(() => cards.length, { timeout: 10_000 }).toBe(1);
    const card = cards.shift()!;
    prompts.respond(AGENT, card.id, { behavior: "deny" }, { owner: true });
    expect(await held).toMatchObject({ ok: false });
    return card;
  };
  const expectNoCard = async (command: BrowserAutomationCommand) => {
    expect(await check(command)).toBeNull();
    expect(cards).toHaveLength(0);
  };

  beforeEach(async () => {
    directory = await createTempDir("press-choices-", { cleanup: "manual" });
    book = new PressGuardBook(directory);
    await book.load();
    cards = [];
    notes = [];
    shared = false;
    off = false;
    looks = 0;
    seen = probe();
    prompts = new PressPrompts({
      getAgent: () => ({ provider: "claude" }),
      publishSitePrompt: async (_agentId, request) => {
        cards.push(request);
      },
      resolveSitePrompt: async () => undefined,
    });
    guard = new BrowserPressGuard({
      book,
      prompts,
      isLive: () => true,
      waitMs: 2_000,
      isSharedChat: () => shared,
      ambleOff: async () => off,
      note: async (_agentId, message) => {
        notes.push(message);
      },
    });
  });

  afterEach(async () => {
    await removeTempDir(directory);
  });

  it("keeps only the payment press held with Amble permissions off", async () => {
    off = true;
    // Nothing else is held: not a script, an upload, typing into a card field, or a send.
    seen = probe({ pays: true, secret: "card", secrets: ["card"] });
    for (const command of [script, upload, fill]) await expectNoCard(command);
    expect(looks).toBe(0);
    seen = probe({ label: "Send", control: "button" });
    await expectNoCard(click);

    seen = probe({ label: "Place order", control: "button" });
    const held = check(click);
    await expect.poll(() => cards.length, { timeout: 10_000 }).toBe(1);
    const card = cards.shift()!;
    expect(prompts.answerForParent(AGENT, card.id, "once")).toBeNull();
    prompts.respond(AGENT, card.id, { behavior: "deny" }, { owner: true });
    expect(await held).toMatchObject({ ok: false });
    // A saved card was filled in: the press on the checkout is held whatever it says.
    seen = probe({ label: "Continue", control: "button", pays: true });
    await expectCard(click);

    for (const label of ["Submit order", "Submit payment", "Send payment", "Submit donation"]) {
      seen = probe({ label, control: "button" });
      await expectCard(click);
    }
    // A button on a page that takes a payment, even one that reads as sending.
    seen = probe({ label: "Send", control: "button", pays: true });
    await expectCard(click);
    seen = probe({ label: "Remove item", control: "button", pays: true });
    await expectNoCard(click);

    await book.setPayments("off");
    await expectNoCard(click);
  });

  it("changes nothing on a new or upgraded install", async () => {
    expect(book.get()).toMatchObject({
      unasked: [],
      password: "scripts",
      code: "scripts",
      payments: "ask",
    });
    await expectCard(script);
    await expectCard(upload);
    seen = probe({ secret: "password" });
    for (const command of [fill, type]) await expectNoCard(command);
    expect(notes).toEqual([]);
  });

  it("runs a script unasked once chosen, notes it in the chat, and stops at once", async () => {
    await book.setAsks("script", false);
    await expectNoCard(script);
    expect(notes).toEqual(["Not asked (your browser settings): ran a script on resend.com"]);
    await book.setAsks("script", true);
    await expectCard(script);
    const reloaded = new PressGuardBook(directory);
    await reloaded.load();
    expect(reloaded.get().unasked).toEqual([]);
  });

  it("turns off each kind of card by itself", async () => {
    const send = probe({ label: "Send", control: "button" });
    const remove = probe({ label: "Delete", control: "button" });
    const key = probe({ shortcut: "key" });
    const cases = [
      ["send", click, send],
      ["delete", click, remove],
      ["keys", click, key],
      ["upload", upload, probe()],
      ["script", script, probe()],
    ] as const;
    for (const [card, command, page] of cases) {
      seen = page;
      await book.setAll(true);
      for (const [other] of cases) await book.setAsks(other, other === card);
      await expectCard(command);
      await book.setAsks(card, false);
      await expectNoCard(command);
    }
    expect(book.get().unasked).toHaveLength(5);
  });

  it("asks about payments in every mode and level until they are turned off", async () => {
    let bypass = true;
    const skipping = new BrowserPressGuard({
      book,
      prompts,
      isLive: () => true,
      waitMs: 2_000,
      skipsPrompts: () => bypass,
    });
    guard = skipping;
    const holds = [
      [click, probe({ label: "Buy now", control: "button" })],
      [click, probe({ label: "Confirm", control: "button", pays: true })],
      [fill, probe({ secret: "card" })],
      [oneKey, probe({ secret: "card" })],
      [script, probe({ pays: true })],
      [script, probe({ secrets: ["card"] })],
    ] as const;
    for (const level of ["ask", "every", "never"] as const) {
      await book.setLevel(level);
      for (const [command, page] of holds) {
        seen = page;
        const card = await expectCard(command);
        expect(JSON.stringify(card)).not.toContain(SECRET);
      }
    }
    // The ordinary cards are still skipped in a mode that skips prompts.
    await book.setLevel("ask");
    seen = probe({ label: "Delete", control: "button" });
    await expectNoCard(click);
    seen = probe();
    await expectNoCard(script);

    bypass = false;
    await book.setPayments("off");
    await book.setAsks("script", false);
    for (const [command, page] of holds) {
      seen = page;
      await expectNoCard(command);
    }
  });

  it("asks when a press in a payment frame cannot be read", async () => {
    guard = new BrowserPressGuard({
      book,
      prompts,
      isLive: () => true,
      waitMs: 2_000,
      skipsPrompts: () => true,
    });
    const held = guard.check({
      agentId: AGENT,
      requestId: "r",
      command: click,
      probe: async (input) => ({
        requestId: "r",
        ok: true,
        result:
          input.kind === "page"
            ? {
                command: "probe_press",
                browserId: BROWSER_ID,
                outcome: "press",
                press: probe({ pays: true }),
              }
            : { command: "probe_press", browserId: BROWSER_ID, outcome: "unknown" },
      }),
    });
    await expect.poll(() => cards.length, { timeout: 10_000 }).toBe(1);
    prompts.respond(AGENT, cards[0].id, { behavior: "deny" }, { owner: true });
    expect(await held).toMatchObject({ ok: false });
  });

  it("keeps asking in shared chats and on every press", async () => {
    await book.setAll(false);
    seen = probe();
    shared = true;
    await expectCard(script);
    shared = false;
    await book.setLevel("every");
    await expectCard(script);
  });

  it("asks about a script on a page that could not be fully checked", async () => {
    await book.setAll(false);
    seen = probe({ secrets: undefined });
    await expectCard(script);
  });

  it.each(["password", "code"] as const)(
    "asks about a %s field in a mode that skips prompts, once set to ask",
    async (field) => {
      guard = new BrowserPressGuard({
        book,
        prompts,
        isLive: () => true,
        waitMs: 2_000,
        skipsPrompts: () => true,
      });
      seen = probe({ secrets: [field], secret: field });
      await expectNoCard(fill);
      await expectNoCard(script);
      await book.setSecretField(field, "ask");
      await expectCard(fill);
      await expectCard(script);
    },
  );

  it.each(["password", "code"] as const)("handles a %s field as chosen", async (field) => {
    await book.setAsks("script", false);
    seen = probe({ secrets: [field], secret: field });
    // Default: a script on such a page is asked about even with scripts turned off.
    await expectCard(script);
    await book.setSecretField(field, "off");
    await expectNoCard(script);
    await expectNoCard(fill);

    await book.setSecretField(field, "ask");
    await expectCard(script);
    for (const command of [fill, type, oneKey]) {
      const card = await expectCard(command);
      expect(card.title).toContain(field === "password" ? "password field" : "verification code");
      expect(JSON.stringify(card)).not.toContain(SECRET);
      expect(card.actions?.map((action) => action.id)).toEqual(["once", "session", "deny"]);
    }
    // An ordinary field is typed into as before.
    seen = probe();
    await expectNoCard(fill);
    expect(notes.join()).not.toContain(SECRET);
  });

  it("does not let a parent agent allow a password card", async () => {
    await book.setSecretField("password", "ask");
    seen = probe({ secret: "password" });
    const held = check(fill);
    await expect.poll(() => cards.length, { timeout: 10_000 }).toBe(1);
    expect(prompts.answerForParent(AGENT, cards[0].id, "once")).toBeNull();
    expect(prompts.answerForParent(AGENT, cards[0].id, "deny")).not.toBeNull();
    expect(await held).toMatchObject({ ok: false });
  });

  it("sets every choice with Ask for nothing and Ask for everything", async () => {
    await book.setAll(false);
    expect(book.get()).toMatchObject({ password: "off", code: "off", payments: "off" });
    await book.setAll(true);
    expect(book.get()).toMatchObject({
      unasked: [],
      password: "ask",
      code: "ask",
      payments: "ask",
    });
  });

  it("refuses a change from anyone but the person at this computer", async () => {
    const app = express();
    app.use(express.json());
    app.use("/api/browser-press-guard", createBrowserPressGuardRoutes({ book }));
    const server = createServer(app);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("fixture");
      for (const body of [
        { card: "script", ask: false },
        { field: "password", mode: "off" },
        { payments: "off" },
        { askAll: false },
      ]) {
        const response = await fetch(`http://127.0.0.1:${address.port}/api/browser-press-guard`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer paired-owner" },
          body: JSON.stringify(body),
        });
        expect(response.status).toBe(403);
      }
      expect(book.get()).toMatchObject({ unasked: [], password: "scripts", payments: "ask" });
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
