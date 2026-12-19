import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";
import type { BrowserAutomationPressProbe } from "@getpaseo/protocol/browser-automation/press-guard";
import type { BrowserAutomationCommand } from "@getpaseo/protocol/browser-automation/rpc-schemas";
import type { BrowserToolsResponsePayload } from "../../../server/browser-tools/errors.js";
import { PressGuardBook } from "./book.js";
import { BrowserPressGuard } from "./guard.js";
import { PressPrompts } from "./prompts.js";

const BROWSER_ID = "11111111-1111-4111-8111-111111111111";
const click: BrowserAutomationCommand = {
  command: "click",
  args: { browserId: BROWSER_ID, ref: "@e1", button: "left", doubleClick: false, modifiers: [] },
};
const payProbe: BrowserAutomationPressProbe = {
  mode: "click",
  label: "Place order",
  control: "button",
  submits: true,
  writes: false,
  pays: true,
  site: "shop.example.com",
  url: "https://shop.example.com/cart",
  title: "Cart",
};

describe("request trust and browser presses", () => {
  let directory: string;

  async function setup(covered: boolean) {
    directory = await mkdtemp(path.join(os.tmpdir(), "press-trust-"));
    const book = new PressGuardBook(directory);
    await book.load();
    const cards: AgentPermissionRequest[] = [];
    const prompts = new PressPrompts({
      getAgent: () => ({ provider: "claude" }),
      publishSitePrompt: async (_agent, request) => void cards.push(request),
      resolveSitePrompt: async () => undefined,
    });
    const checks: unknown[] = [];
    const guard = new BrowserPressGuard({
      book,
      prompts,
      isLive: () => true,
      waitMs: 500,
      trust: {
        check: async (input) => {
          checks.push(input);
          return covered;
        },
      },
    });
    const result = await guard.check({
      agentId: "agent-1",
      requestId: "r",
      command: click,
      probe: async (): Promise<BrowserToolsResponsePayload> => ({
        requestId: "r",
        ok: true,
        result: {
          command: "probe_press",
          browserId: BROWSER_ID,
          outcome: "press",
          press: payProbe,
        },
      }),
    });
    return { result, cards, checks };
  }

  afterEach(async () => {
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  it("lets a covered press through without a card and records the exact probe", async () => {
    const h = await setup(true);
    expect(h.result).toBeNull();
    expect(h.cards).toHaveLength(0);
    expect(h.checks[0]).toMatchObject({
      agentId: "agent-1",
      kind: "spend",
      probe: {
        site: "shop.example.com",
        label: "Place order",
        url: "https://shop.example.com/cart",
      },
    });
  });

  it("asks when the owner's words do not cover the press", async () => {
    const h = await setup(false);
    expect(h.result).not.toBeNull();
    expect(h.result && !h.result.ok ? h.result.error.code : null).toBe("browser_denied");
    expect(h.cards).toHaveLength(1);
  });
});
