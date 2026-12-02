import pino from "pino";
import { describe, expect, it } from "vitest";
import type { AppAccessEvent } from "./access-requests.js";
import { COMPUTER_REQUEST_APP_ACCESS_TOOL, decideComputerUseCall } from "./policy.js";
import { ComputerUseService } from "./service.js";
import type { ComputerUseSettings } from "./settings.js";
import { createComputerUseToolBindings } from "./tools.js";

function createHarness(options: { agentAllowed?: boolean } = {}) {
  let settings: ComputerUseSettings = { enabled: true, appAllowlist: [] };
  const events: AppAccessEvent[] = [];
  const service = new ComputerUseService({
    readSettings: () => settings,
    saveSettings: (next) => {
      settings = next;
    },
    emitAccessEvent: (_agentId, event) => events.push(event),
    isAgentAllowed: async () => options.agentAllowed ?? true,
    resolveSupport: () => ({ supported: true }),
    resolveLaunch: () => null,
    logger: pino({ level: "silent" }),
  });
  const binding = createComputerUseToolBindings({ service, callerAgentId: "agent-1" }).find(
    (candidate) => candidate.name === COMPUTER_REQUEST_APP_ACCESS_TOOL,
  )!;
  return { service, binding, events, settings: () => settings };
}

/** The handler checks the agent before it raises the prompt, so let that settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("desktop_request_app_access", () => {
  it("is registered beside the helper tools and waits for the person's answer", async () => {
    const harness = createHarness();
    const pending = harness.binding.handler({ app: "Google Chrome", reason: "to open the page" }, {
      signal: undefined,
    } as never);
    await settle();

    const requested = harness.events.find((event) => event.type === "requested");
    expect(requested).toMatchObject({ app: "Google Chrome", reason: "to open the page" });
    expect(harness.settings().appAllowlist).toEqual([]);

    harness.service.accessRequests.respond({
      agentId: "agent-1",
      requestId: requested!.requestId,
      allow: true,
      owner: true,
    });
    const result = await pending;

    expect(result.structuredContent).toMatchObject({ ok: true, status: "allowed" });
    expect(harness.settings().appAllowlist).toEqual(["Google Chrome"]);
  });

  it("tells the agent to stop when the person says no", async () => {
    const harness = createHarness();
    const pending = harness.binding.handler({ app: "Finder" }, { signal: undefined } as never);
    await settle();
    const requested = harness.events.find((event) => event.type === "requested")!;
    harness.service.accessRequests.respond({
      agentId: "agent-1",
      requestId: requested.requestId,
      allow: false,
      owner: true,
    });
    const result = await pending;

    expect(result.structuredContent).toMatchObject({ ok: false, status: "denied" });
    expect(JSON.stringify(result.content)).toContain("do not try another way");
    expect(harness.settings().appAllowlist).toEqual([]);
  });

  it("is refused for an agent that may not control the desktop", async () => {
    const harness = createHarness({ agentAllowed: false });
    const result = await harness.binding.handler({ app: "Finder" }, { signal: undefined } as never);

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toEqual({ code: "COMPUTER_USE_AGENT_NOT_ALLOWED" });
    expect(harness.events).toEqual([]);
  });

  it("points a refused call at the request tool instead of the settings page", () => {
    expect(() =>
      decideComputerUseCall({ enabled: true, appAllowlist: [] }, "desktop_click", {
        app: "Finder",
      }),
    ).toThrow(COMPUTER_REQUEST_APP_ACCESS_TOOL);
  });
});

describe("desktop_scroll schema", () => {
  it("requires the element and direction the helper requires", () => {
    const scroll = createComputerUseToolBindings({
      service: createHarness().service,
      callerAgentId: "agent-1",
    }).find((candidate) => candidate.name === "desktop_scroll")!;
    const schema = scroll.config.inputSchema as import("zod").ZodType;
    expect(schema.safeParse({ app: "Amble" }).success).toBe(false);
    expect(schema.safeParse({ app: "Amble", element_index: 3 }).success).toBe(false);
    expect(schema.safeParse({ app: "Amble", element_index: 3, direction: "down" }).success).toBe(
      true,
    );
  });
});
