import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
} from "@getpaseo/protocol/agent-types";
import { describe, expect, it, vi } from "vitest";
import {
  connectComputerUsePrompts,
  createAppAccessPromptBridge,
  handleAppAccessPromptResponse,
  type AppAccessPromptManager,
  type ComputerUsePromptHost,
} from "./access-host.js";
import { ComputerUseAppAccessRequests } from "./access-requests.js";
import type { ComputerUseSettings } from "./settings.js";

function createHarness() {
  let settings: ComputerUseSettings = { enabled: true, appAllowlist: [] };
  const published: AgentPermissionRequest[] = [];
  const resolved: Array<{ requestId: string; resolution: AgentPermissionResponse }> = [];
  const manager: AppAccessPromptManager = {
    getAgent: () => ({ provider: "claude" }),
    publishSitePrompt: async (_agentId, request) => {
      published.push(request);
    },
    resolveSitePrompt: async (_agentId, requestId, resolution) => {
      resolved.push({ requestId, resolution });
    },
  };
  const bridge = createAppAccessPromptBridge(manager);
  const requests = new ComputerUseAppAccessRequests({
    readSettings: () => settings,
    saveSettings: (next) => {
      settings = next;
    },
    emit: bridge,
  });
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  return { manager, requests, published, resolved, flush, settings: () => settings };
}

describe("computer-use app access prompt", () => {
  it("publishes a two-action prompt and applies the local owner's Allow", async () => {
    const harness = createHarness();
    const result = harness.requests.request({ agentId: "a1", app: "Google Chrome" });
    await harness.flush();

    const prompt = harness.published[0]!;
    expect(prompt.title).toContain("Google Chrome");
    expect(prompt.actions?.map((action) => action.id)).toEqual(["allow", "deny"]);

    const echoed = await handleAppAccessPromptResponse(
      { manager: harness.manager, requests: harness.requests },
      "a1",
      prompt.id,
      { behavior: "allow", selectedActionId: "allow" },
      { owner: true },
    );
    await harness.flush();

    expect(echoed).toEqual({ behavior: "allow", selectedActionId: "allow" });
    await expect(result).resolves.toEqual({ status: "allowed", app: "Google Chrome" });
    expect(harness.settings().appAllowlist).toEqual(["Google Chrome"]);
    expect(harness.resolved).toHaveLength(1);
  });

  it("refuses an Allow from a non-owner session (ordinary paired, Developer or viewer) and leaves the prompt open", async () => {
    const harness = createHarness();
    void harness.requests.request({ agentId: "a1", app: "Finder" });
    await harness.flush();
    const prompt = harness.published[0]!;

    const echoed = await handleAppAccessPromptResponse(
      { manager: harness.manager, requests: harness.requests },
      "a1",
      prompt.id,
      { behavior: "allow", selectedActionId: "allow" },
      { owner: false },
    );

    expect(echoed?.behavior).toBe("deny");
    expect(harness.settings().appAllowlist).toEqual([]);
    expect(harness.resolved).toEqual([]);
  });

  it("drops client free text and leaves ids it did not issue to other handlers", async () => {
    const harness = createHarness();
    const result = harness.requests.request({ agentId: "a1", app: "Finder" });
    await harness.flush();
    const prompt = harness.published[0]!;

    expect(
      await handleAppAccessPromptResponse(
        { manager: harness.manager, requests: harness.requests },
        "a1",
        "someone-elses-request",
        { behavior: "allow" },
        { owner: true },
      ),
    ).toBeNull();

    const echoed = await handleAppAccessPromptResponse(
      { manager: harness.manager, requests: harness.requests },
      "a1",
      prompt.id,
      { behavior: "deny", selectedActionId: "<script>", message: "secret" },
      { owner: false },
    );
    expect(echoed).toEqual({ behavior: "deny" });
    await expect(result).resolves.toMatchObject({ status: "denied" });
  });
});

describe("connecting the prompt to the host", () => {
  function connected() {
    const harness = createHarness();
    let respond!: Parameters<ComputerUsePromptHost["setSitePromptResponder"]>[0];
    const manager: ComputerUsePromptHost = {
      ...harness.manager,
      setSitePromptResponder: (responder) => {
        respond = responder;
      },
    };
    const otherwise = vi.fn(async () => ({ behavior: "deny" as const }));
    let settings: ComputerUseSettings = { enabled: true, appAllowlist: [] };
    let emit!: ReturnType<typeof connectComputerUsePrompts>;
    const requests = new ComputerUseAppAccessRequests({
      readSettings: () => settings,
      saveSettings: (next) => {
        settings = next;
      },
      emit: (agentId, event) => emit(agentId, event),
    });
    emit = connectComputerUsePrompts({ manager, requests, otherwise });
    return { ...harness, requests, otherwise, respond: () => respond, settings: () => settings };
  }

  it("shows the card and takes the Owner's answer through the host's prompt seam", async () => {
    const host = connected();
    const result = host.requests.request({ agentId: "a1", app: "Finder" });
    await host.flush();
    const prompt = host.published[0]!;
    await host.respond()(
      "a1",
      prompt.id,
      { behavior: "allow", selectedActionId: "allow" },
      { owner: true },
    );
    await expect(result).resolves.toMatchObject({ status: "allowed" });
    expect(host.settings().appAllowlist).toEqual(["Finder"]);
    expect(host.otherwise).not.toHaveBeenCalled();
  });

  it("treats a responder without the owner fact as not an owner, and passes other prompts on", async () => {
    const host = connected();
    void host.requests.request({ agentId: "a1", app: "Finder" });
    await host.flush();
    await host.respond()(
      "a1",
      host.published[0]!.id,
      { behavior: "allow", selectedActionId: "allow" },
      {},
    );
    expect(host.settings().appAllowlist).toEqual([]);
    await host.respond()("a1", "sign-in", { behavior: "allow" }, { owner: true });
    expect(host.otherwise).toHaveBeenCalledWith(
      "a1",
      "sign-in",
      { behavior: "allow" },
      { owner: true },
    );
  });

  it("names a request to continue after Stop", async () => {
    const harness = createHarness();
    void harness.requests.request({ agentId: "a1", app: "Finder", resume: true });
    await harness.flush();
    expect(harness.published[0]!.title).toBe("Let this agent control Finder again?");
  });
});

describe("Amble one-action approval card", () => {
  it("says it covers one action and that Amble can change its own settings", async () => {
    const harness = createHarness();
    harness.requests = new ComputerUseAppAccessRequests({
      readSettings: () => ({
        enabled: true,
        appAllowlist: [],
        ambleControl: { enabled: true, mode: "ask" },
      }),
      saveSettings: () => undefined,
      emit: createAppAccessPromptBridge(harness.manager),
    });
    void harness.requests.request({ agentId: "a1", app: "Amble", once: true });
    await harness.flush();
    const prompt = harness.published[0]!;
    expect(prompt.title).toBe("Let this agent act in Amble once?");
    expect(prompt.description).toContain("this one action only");
    expect(prompt.description).toContain("change its own settings");
    expect(prompt.actions?.map((action) => action.label)).toEqual(["Allow once", "Not now"]);
  });
});
