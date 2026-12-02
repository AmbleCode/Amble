import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
} from "@getpaseo/protocol/agent-types";
import type { BrowserToolsExecuteInput } from "../../../server/browser-tools/broker.js";
import type { BrowserToolsResponsePayload } from "../../../server/browser-tools/errors.js";
import {
  ChannelPromptBroker,
  type ChannelPromptSurface,
} from "../../chat-agents/channel-prompts/index.js";
import {
  SITE_LOGIN_METADATA_KEY,
  createSitePromptBridge,
  handleSitePromptResponse,
  type SitePromptManager,
} from "./host.js";
import { SiteLogins, type SiteLoginEvent } from "./service.js";
import { createSiteLoginStore } from "./store.js";

const CODE = "483920";
const BROWSER_ID = "11111111-1111-4111-8111-111111111111";
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function setup(options: { url?: string; snapshot?: string; chat?: ChannelPromptBroker } = {}) {
  const home = mkdtempSync(path.join(tmpdir(), "amble-site-code-"));
  dirs.push(home);
  const state = {
    url: options.url ?? "https://bank.example.com/verify",
    snapshot: options.snapshot ?? '- textbox "Verification code" [ref=@e1]',
  };
  const calls: BrowserToolsExecuteInput[] = [];
  const broker = {
    async execute(input: BrowserToolsExecuteInput): Promise<BrowserToolsResponsePayload> {
      calls.push(input);
      const c = input.command;
      if (c.command === "snapshot")
        return {
          requestId: "r",
          ok: true,
          result: {
            command: "snapshot",
            browserId: BROWSER_ID,
            url: state.url,
            snapshot: state.snapshot,
          },
        } as BrowserToolsResponsePayload;
      if (c.command === "evaluate")
        return {
          requestId: "r",
          ok: true,
          result: {
            command: "evaluate",
            browserId: BROWSER_ID,
            resultJson: "false",
            truncated: false,
          },
        } as BrowserToolsResponsePayload;
      return {
        requestId: "r",
        ok: true,
        result: { command: c.command, browserId: BROWSER_ID, ref: "@e1" },
      } as BrowserToolsResponsePayload;
    },
  };
  const prompts = new Map<string, AgentPermissionRequest>();
  const resolutions: AgentPermissionResponse[] = [];
  const events: SiteLoginEvent[] = [];
  const manager: SitePromptManager = {
    getAgent: () => ({ provider: "claude" as never }),
    hasSitePrompt: (_a, id) => prompts.has(id),
    async publishSitePrompt(_a, request) {
      prompts.set(request.id, request);
    },
    async resolveSitePrompt(_a, id, resolution) {
      prompts.delete(id);
      resolutions.push(resolution);
    },
  };
  const bridge = createSitePromptBridge(manager);
  const service = new SiteLogins({
    broker,
    store: createSiteLoginStore(home),
    emit: (agentId, event) => {
      events.push(event);
      bridge(agentId, event);
    },
    ...(options.chat ? { chatPrompts: options.chat } : {}),
  });
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  const context = { agentId: "agent-1", cwd: "/repo", browserId: BROWSER_ID };
  const fills = () =>
    calls
      .filter((c) => c.command.command === "fill")
      .map((c) => (c.command as { args: { ref: string; value: string } }).args);
  return { service, manager, prompts, resolutions, events, flush, context, fills, calls, state };
}

describe("request_code through the local card", () => {
  test("raises a code card, fills the page, and never exposes the code", async () => {
    const h = setup();
    const run = h.service.requestCode({ context: h.context, url: h.state.url, reason: "texted" });
    await h.flush();
    const [prompt] = [...h.prompts.values()];
    expect(prompt).toMatchObject({ name: "site_login_code" });
    expect(prompt!.metadata?.[SITE_LOGIN_METADATA_KEY]).toMatchObject({
      step: "code",
      fields: ["code"],
    });
    const id = prompt!.id;

    const echoed = await handleSitePromptResponse(
      { manager: h.manager, service: h.service },
      "agent-1",
      id,
      { behavior: "allow", selectedActionId: "submit", updatedInput: { code: CODE } },
    );
    const result = await run;
    expect(result).toEqual({
      status: "code_entered",
      origin: "https://bank.example.com",
      via: "app",
    });
    expect(h.fills()).toEqual([expect.objectContaining({ ref: "@e1", value: CODE })]);
    expect(
      JSON.stringify([result, echoed, h.events, h.resolutions, [...h.prompts.values()]]),
    ).not.toContain(CODE);
  });

  test("a duplicate answer is consumed and does not fill again", async () => {
    const h = setup();
    const run = h.service.requestCode({ context: h.context, url: h.state.url });
    await h.flush();
    const id = [...h.prompts.keys()][0]!;
    const deps = { manager: h.manager, service: h.service };
    const answer = { behavior: "allow" as const, updatedInput: { code: CODE } };
    await handleSitePromptResponse(deps, "agent-1", id, answer);
    await run;
    const late = await handleSitePromptResponse(deps, "agent-1", id, answer);
    expect(late).toEqual({ behavior: "allow" });
    expect(h.fills()).toHaveLength(1);
  });

  test("an answer from another agent is ignored", async () => {
    const h = setup();
    const run = h.service.requestCode({ context: h.context, url: h.state.url });
    await h.flush();
    const id = [...h.prompts.keys()][0]!;
    await h.service.submitCode({ agentId: "agent-2", requestId: id, code: CODE });
    expect(h.fills()).toEqual([]);
    h.service.dispose("agent-1");
    expect((await run).status).toBe("cancelled");
  });

  test("a password-form submit cannot answer a code request", async () => {
    const h = setup();
    const run = h.service.requestCode({ context: h.context, url: h.state.url });
    await h.flush();
    const id = [...h.prompts.keys()][0]!;
    await h.service.submit({ agentId: "agent-1", requestId: id, username: "u", password: "p" });
    expect(h.fills()).toEqual([]);
    h.service.cancel("agent-1", id);
    await run;
  });

  test("origin lock: refuses to type when the tab moved to another site", async () => {
    const h = setup();
    const run = h.service.requestCode({ context: h.context, url: h.state.url });
    await h.flush();
    const id = [...h.prompts.keys()][0]!;
    h.state.url = "https://evil.example.net/verify";
    await h.service.submitCode({ agentId: "agent-1", requestId: id, code: CODE });
    expect(await run).toMatchObject({ status: "failed", reason: "origin_mismatch" });
    expect(h.fills()).toEqual([]);
  });

  test("the local prompt can be dismissed", async () => {
    const h = setup();
    const run = h.service.requestCode({ context: h.context, url: h.state.url });
    await h.flush();
    const id = [...h.prompts.keys()][0]!;
    await handleSitePromptResponse({ manager: h.manager, service: h.service }, "agent-1", id, {
      behavior: "deny",
      selectedActionId: "dismiss",
    });
    expect(await run).toEqual({ status: "cancelled", origin: "https://bank.example.com" });
  });
});

describe("request_code in an author-bound chat turn", () => {
  function chatSurface() {
    const sent: Array<{ token: string; label: string }> = [];
    const surface: ChannelPromptSurface = {
      capabilities: { code: true, approval: false },
      sendCodePrompt: async (request) => void sent.push(request),
    };
    return { sent, surface };
  }

  test("takes the code in chat, fills the page, and raises no local card", async () => {
    const chat = new ChannelPromptBroker();
    const { sent, surface } = chatSurface();
    chat.beginTurn({
      agentId: "agent-1",
      platform: "discord",
      userId: "u1",
      channelId: "c1",
      surface,
    });
    const h = setup({ chat });
    const run = h.service.requestCode({ context: h.context, url: h.state.url });
    await h.flush();
    expect(h.prompts.size).toBe(0);
    expect(h.events).toEqual([]);
    expect(
      await chat.submitCode({
        token: sent[0]!.token,
        platform: "discord",
        userId: "u1",
        code: CODE,
      }),
    ).toBe("accepted");
    const result = await run;
    expect(result).toEqual({
      status: "code_entered",
      origin: "https://bank.example.com",
      via: "chat",
    });
    expect(h.fills()).toEqual([expect.objectContaining({ value: CODE })]);
    expect(JSON.stringify([result, sent, h.events])).not.toContain(CODE);
  });

  test("a chat answer typed on the wrong site is refused by the origin lock", async () => {
    const chat = new ChannelPromptBroker();
    const { sent, surface } = chatSurface();
    chat.beginTurn({
      agentId: "agent-1",
      platform: "discord",
      userId: "u1",
      channelId: "c1",
      surface,
    });
    const h = setup({ chat });
    const run = h.service.requestCode({ context: h.context, url: h.state.url });
    await h.flush();
    h.state.url = "https://evil.example.net/";
    await chat.submitCode({ token: sent[0]!.token, platform: "discord", userId: "u1", code: CODE });
    expect((await run).status).toBe("failed");
    expect(h.fills()).toEqual([]);
  });

  test("ending the turn cancels the request", async () => {
    const chat = new ChannelPromptBroker();
    const { surface } = chatSurface();
    const end = chat.beginTurn({
      agentId: "agent-1",
      platform: "discord",
      userId: "u1",
      channelId: "c1",
      surface,
    });
    const h = setup({ chat });
    const run = h.service.requestCode({ context: h.context, url: h.state.url });
    await h.flush();
    end();
    expect(await run).toEqual({ status: "cancelled", origin: "https://bank.example.com" });
  });
});
