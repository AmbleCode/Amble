import { describe, expect, it, vi } from "vitest";
import { createCrossHostAgentComposition } from "./composition.js";

const logger = { info: vi.fn() };
const caller = { agentId: "caller", workspaceId: "source" };
const discover = {
  operation: "discover" as const,
  requestId: "11111111-1111-4111-8111-111111111111",
};

function compose(agent: ReturnType<typeof vi.fn>, setLabels = vi.fn(async () => {})) {
  return createCrossHostAgentComposition({
    serverId: "srv_local",
    logger,
    agent,
    requirePrincipal: () => {
      throw new Error("unknown principal");
    },
    hostTier: () => "free",
    setLabels,
    ownersChat: async () => true,
  });
}

describe("createCrossHostAgentComposition", () => {
  it("exposes one broker and the owner routes that share it", () => {
    const { bridge, ownerRoutes } = compose(vi.fn(() => null));
    expect(typeof bridge.requestAgent).toBe("function");
    expect(typeof ownerRoutes).toBe("function");
  });

  it("refuses an unknown or foreign caller without reaching the responder", async () => {
    const { bridge } = compose(vi.fn(() => null));
    await expect(bridge.requestAgent(discover, caller)).resolves.toMatchObject({
      status: "denied",
      code: "CROSS_HOST_GRANT_DENIED",
    });
  });

  it("refuses a caller whose workspace does not match the host record", async () => {
    const { bridge } = compose(vi.fn(() => ({ workspaceId: "someone-else" })));
    await expect(bridge.requestAgent(discover, caller)).resolves.toMatchObject({
      status: "denied",
    });
  });

  it("admits a managed local caller and reports no responder when the app is closed", async () => {
    const { bridge } = compose(vi.fn(() => ({ workspaceId: "source" })));
    const result = await bridge.requestAgent(discover, caller);
    // Authority passed; with no desktop responder registered the broker fails closed.
    expect(result.status).not.toBe("denied");
  });
});
