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
  SITE_LOGIN_METADATA_KEY,
  createSitePromptBridge,
  handleSitePromptResponse,
  type SitePromptManager,
} from "./host.js";
import { SiteLogins } from "./service.js";
import { createSiteLoginStore } from "./store.js";

const SECRET = "p@ss-secret-value";
const BROWSER_ID = "11111111-1111-4111-8111-111111111111";
const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function setup() {
  const home = mkdtempSync(path.join(tmpdir(), "amble-site-host-"));
  dirs.push(home);
  const prompts = new Map<string, AgentPermissionRequest>();
  const resolutions: Array<{ id: string; resolution: AgentPermissionResponse }> = [];
  const manager: SitePromptManager = {
    getAgent: () => ({ provider: "claude" as never }),
    hasSitePrompt: (_agent, id) => prompts.has(id),
    async publishSitePrompt(_agent, request) {
      prompts.set(request.id, request);
    },
    async resolveSitePrompt(_agent, id, resolution) {
      prompts.delete(id);
      resolutions.push({ id, resolution });
    },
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
            url: "https://crm.acme.com/login",
            snapshot: '- textbox "Email" [ref=@e1]\n- textbox "Password" [ref=@e2]',
          },
        } as BrowserToolsResponsePayload;
      if (c.command === "evaluate")
        return {
          requestId: "r",
          ok: true,
          result: {
            command: "evaluate",
            browserId: BROWSER_ID,
            resultJson: c.args.ref === "@e2" ? "true" : "false",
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
  const store = createSiteLoginStore(home);
  const service = new SiteLogins({ broker, store, emit: createSitePromptBridge(manager) });
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  const context = { agentId: "agent-1", cwd: "/repo", browserId: BROWSER_ID };
  return { manager, service, store, prompts, resolutions, flush, context, broker, calls };
}

describe("site login prompts", () => {
  test("a request becomes a marked sign-in prompt with no secret fields", async () => {
    const h = setup();
    void h.service.request({
      context: h.context,
      url: "https://crm.acme.com/login",
      reason: "needs this",
    });
    await h.flush();
    const [prompt] = [...h.prompts.values()];
    expect(prompt).toMatchObject({
      name: "site_login",
      title: "Sign in to crm.acme.com",
      description: "needs this",
    });
    expect(prompt!.metadata?.[SITE_LOGIN_METADATA_KEY]).toMatchObject({ step: "credentials" });
    expect(prompt!.actions!.map((a) => a.id)).toEqual(["submit", "page", "dismiss"]);
    h.service.dispose("agent-1");
  });

  test("submit signs in, echoes no credentials, then offers to remember; yes stores it", async () => {
    const h = setup();
    const run = h.service.request({ context: h.context, url: "https://crm.acme.com/login" });
    await h.flush();
    const id = [...h.prompts.keys()][0]!;

    const echoed = await handleSitePromptResponse(
      { manager: h.manager, service: h.service },
      "agent-1",
      id,
      {
        behavior: "allow",
        selectedActionId: "submit",
        updatedInput: { username: "a@b.co", password: SECRET },
      },
    );
    await run;
    await h.flush();

    expect(JSON.stringify([echoed, h.resolutions])).not.toContain(SECRET);
    expect(h.resolutions[0]).toEqual({
      id,
      resolution: { behavior: "allow", selectedActionId: "submit" },
    });
    const rememberId = `${id}:remember`;
    expect(h.prompts.get(rememberId)).toMatchObject({ name: "site_login_remember" });
    expect(h.store.list()).toEqual([]);

    await handleSitePromptResponse(
      { manager: h.manager, service: h.service },
      "agent-1",
      rememberId,
      {
        behavior: "allow",
        selectedActionId: "remember",
      },
    );
    expect(h.store.list()).toEqual([expect.objectContaining({ username: "a@b.co" })]);
    expect(h.prompts.has(rememberId)).toBe(false);
  });

  test("Not now stores nothing", async () => {
    const h = setup();
    const run = h.service.request({ context: h.context, url: "https://crm.acme.com/login" });
    await h.flush();
    const id = [...h.prompts.keys()][0]!;
    await handleSitePromptResponse({ manager: h.manager, service: h.service }, "agent-1", id, {
      behavior: "allow",
      selectedActionId: "submit",
      updatedInput: { username: "a@b.co", password: SECRET },
    });
    await run;
    await h.flush();
    await handleSitePromptResponse(
      { manager: h.manager, service: h.service },
      "agent-1",
      `${id}:remember`,
      {
        behavior: "deny",
        selectedActionId: "not_now",
      },
    );
    expect(h.store.list()).toEqual([]);
  });

  test("dismiss, page choice and an empty submit end the request without filling", async () => {
    for (const response of [
      { behavior: "deny", selectedActionId: "dismiss" } as const,
      { behavior: "allow", selectedActionId: "page" } as const,
      { behavior: "allow", selectedActionId: "submit" } as const,
    ]) {
      const h = setup();
      const run = h.service.request({ context: h.context, url: "https://crm.acme.com/login" });
      await h.flush();
      const id = [...h.prompts.keys()][0]!;
      await handleSitePromptResponse(
        { manager: h.manager, service: h.service },
        "agent-1",
        id,
        response,
      );
      const result = await run;
      expect(result.status).not.toBe("signed_in");
      expect(h.store.list()).toEqual([]);
    }
  });

  test("ordinary provider permission requests are not handled", async () => {
    const h = setup();
    await expect(
      handleSitePromptResponse(
        { manager: h.manager, service: h.service },
        "agent-1",
        "provider-req",
        {
          behavior: "allow",
          updatedInput: { password: SECRET },
        },
      ),
    ).resolves.toBeNull();
  });
  test("only the decision and a known action id are echoed", async () => {
    const h = setup();
    void h.service.request({ context: h.context, url: "https://crm.acme.com/login" });
    await h.flush();
    const id = [...h.prompts.keys()][0]!;
    const echoed = await handleSitePromptResponse(
      { manager: h.manager, service: h.service },
      "agent-1",
      id,
      {
        behavior: "deny",
        selectedActionId: SECRET,
        message: SECRET,
        interrupt: true,
      },
    );
    expect(echoed).toEqual({ behavior: "deny" });
    expect(JSON.stringify([echoed, h.resolutions])).not.toContain(SECRET);
  });

  test("a failing browser during submit does not throw or leak, and ends the request", async () => {
    const h = setup();
    const service = new SiteLogins({
      broker: {
        async execute(): Promise<BrowserToolsResponsePayload> {
          throw new Error(`could not type ${SECRET}`);
        },
      },
      store: h.store,
      emit: createSitePromptBridge(h.manager),
    });
    const run = service.request({ context: h.context, url: "https://crm.acme.com/login" });
    await h.flush();
    const id = [...h.prompts.keys()][0]!;
    const echoed = await handleSitePromptResponse({ manager: h.manager, service }, "agent-1", id, {
      behavior: "allow",
      selectedActionId: "submit",
      updatedInput: { username: "a@b.co", password: SECRET },
    });
    await expect(run).resolves.toMatchObject({ status: "failed", reason: "fill_failed" });
    await h.flush();
    expect(JSON.stringify([echoed, h.resolutions, [...h.prompts.values()]])).not.toContain(SECRET);
  });

  test("a duplicate or late answer stays on the site path and never leaks the secret", async () => {
    const h = setup();
    const run = h.service.request({ context: h.context, url: "https://crm.acme.com/login" });
    await h.flush();
    const id = [...h.prompts.keys()][0]!;
    const answer = {
      behavior: "allow",
      selectedActionId: "submit",
      updatedInput: { username: "a@b.co", password: SECRET },
    } as const;
    await handleSitePromptResponse(
      { manager: h.manager, service: h.service },
      "agent-1",
      id,
      answer,
    );
    await run;
    await h.flush();
    const fillsAfterFirst = h.calls.filter((call) => call.command.command === "fill").length;
    expect(fillsAfterFirst).toBe(2);

    // The card can deliver the same answer twice (retry, double submit). The id still resolves
    // to the site prompt, so it must not be forwarded to the provider or echoed with its input.
    const late = await handleSitePromptResponse(
      { manager: h.manager, service: h.service },
      "agent-1",
      id,
      answer,
    );
    expect(late).toEqual({ behavior: "allow", selectedActionId: "submit" });
    expect(h.calls.filter((call) => call.command.command === "fill")).toHaveLength(fillsAfterFirst);
    expect(JSON.stringify([late, h.resolutions, [...h.prompts.values()]])).not.toContain(SECRET);
  });

  test("a store failure quoting the credential cannot reach an error log or reject", async () => {
    const h = setup();
    const service = new SiteLogins({
      broker: h.broker,
      store: {
        ...h.store,
        write() {
          throw new Error(`could not save ${SECRET}`);
        },
      },
      emit: createSitePromptBridge(h.manager),
    });
    const logged: unknown[] = [];
    const run = service.request({ context: h.context, url: "https://crm.acme.com/login" });
    await h.flush();
    const id = [...h.prompts.keys()][0]!;
    const echoed = await handleSitePromptResponse({ manager: h.manager, service }, "agent-1", id, {
      behavior: "allow",
      selectedActionId: "submit",
      updatedInput: { username: "a@b.co", password: SECRET },
    }).catch((error) => {
      logged.push(error);
      throw error;
    });
    await run;
    await h.flush();

    const rememberId = `${id}:remember`;
    expect(h.prompts.has(rememberId)).toBe(true);
    const remember = await handleSitePromptResponse(
      { manager: h.manager, service },
      "agent-1",
      rememberId,
      { behavior: "allow", selectedActionId: "remember" },
    ).catch((error) => {
      logged.push(error);
      throw error;
    });

    expect(logged).toEqual([]);
    expect(remember).toEqual({ behavior: "allow", selectedActionId: "remember" });
    expect(h.prompts.has(rememberId)).toBe(false);
    expect(JSON.stringify([echoed, h.resolutions, [...h.prompts.values()]])).not.toContain(SECRET);
  });
});

describe("password manager approval prompt", () => {
  const allow: AgentPermissionResponse = { behavior: "allow", selectedActionId: "approve" };

  function ask() {
    const h = setup();
    const used: string[] = [];
    const service = new SiteLogins({
      broker: h.broker,
      store: h.store,
      emit: createSitePromptBridge(h.manager),
      loginSource: {
        fillFor: async (_origin, fill, approve) => {
          if (!(await approve({ manager: "bitwarden", itemName: "Acme CRM" }))) {
            return { filled: false };
          }
          used.push("filled");
          return { filled: await fill({ username: "me", password: SECRET }) };
        },
      },
    });
    const result = service.request({ context: h.context, url: "https://crm.acme.com/login" });
    return { ...h, service, used, result };
  }

  test("names the manager, the item and the site, and fills on the owner's yes", async () => {
    const h = ask();
    await h.flush();
    const [prompt] = [...h.prompts.values()];
    expect(prompt).toMatchObject({
      name: "site_login_approve",
      title: "Use your Bitwarden login for crm.acme.com?",
    });
    expect(prompt!.description).toContain("Acme CRM");
    const echoed = await handleSitePromptResponse(
      { manager: h.manager, service: h.service },
      "agent-1",
      prompt!.id,
      allow,
      { owner: true },
    );
    expect(echoed).toEqual(allow);
    await expect(h.result).resolves.toMatchObject({ source: "password_manager" });
    expect(h.used).toEqual(["filled"]);
  });

  test("anyone but the owner cannot allow it, and the question stays open", async () => {
    const h = ask();
    await h.flush();
    const [prompt] = [...h.prompts.values()];
    const deps = { manager: h.manager, service: h.service };
    const echoed = await handleSitePromptResponse(deps, "agent-1", prompt!.id, allow);
    expect(echoed).toMatchObject({ behavior: "deny" });
    expect(h.used).toEqual([]);
    expect(h.service.isApprovalRequest("agent-1", prompt!.id)).toBe(true);
    h.service.dispose("agent-1");
    await h.result;
  });
});
