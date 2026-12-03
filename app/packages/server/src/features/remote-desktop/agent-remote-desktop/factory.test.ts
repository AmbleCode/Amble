import { describe, expect, it } from "vitest";
import { createAgentCallerResolver } from "./factory.js";

const OWNER = { permissions: ["daemon.manage", "workspace.write", "workspace.read"] };
const VIEWER = { permissions: ["workspace.read"] };

function resolver(
  agents: Record<string, { owner?: { kind: string; principalId?: string } | null }>,
  principals: Record<string, { permissions: readonly string[]; developer?: object }>,
  bots: string[] = [],
) {
  return createAgentCallerResolver({
    getAgent: (id) => agents[id] ?? null,
    requirePrincipal: (id) => {
      const principal = principals[id];
      if (!principal) throw new Error("PRINCIPAL_UNAVAILABLE");
      return principal;
    },
    isBotManaged: async (id) => bots.includes(id),
  });
}

describe("agent caller resolver", () => {
  it("treats an agent with no stored owner as the host owner's own", async () => {
    const resolve = resolver({ a: {} }, {});
    expect(await resolve("a")).toEqual({
      agentId: "a",
      ownerLevel: true,
      hostRun: true,
      botManaged: false,
    });
  });

  it("accepts a paired device whose credential is a live Owner", async () => {
    const resolve = resolver(
      { a: { owner: { kind: "device", principalId: "p1" } } },
      { p1: OWNER },
    );
    expect((await resolve("a"))?.ownerLevel).toBe(true);
  });

  it("does not make a Viewer, a stored Developer, a revoked device or a daemon owner Owner-level", async () => {
    const resolve = resolver(
      {
        viewer: { owner: { kind: "device", principalId: "pv" } },
        dev: { owner: { kind: "device", principalId: "pd" } },
        gone: { owner: { kind: "device", principalId: "missing" } },
        daemon: { owner: { kind: "daemon" } },
      },
      { pv: VIEWER, pd: { ...OWNER, developer: {} } },
    );
    expect((await resolve("viewer"))?.ownerLevel).toBe(false);
    expect((await resolve("dev"))?.ownerLevel).toBe(false);
    expect(await resolve("gone")).toBeNull();
    expect((await resolve("daemon"))?.ownerLevel).toBe(false);
  });

  it("flags Bots-managed agents and returns no caller for an unknown agent or a failing lookup", async () => {
    const resolve = resolver({ b: {} }, {}, ["b"]);
    expect((await resolve("b"))?.botManaged).toBe(true);
    expect(await resolve("unknown")).toBeNull();
    const failing = createAgentCallerResolver({
      getAgent: () => {
        throw new Error("boom");
      },
      requirePrincipal: () => OWNER,
      isBotManaged: async () => false,
    });
    expect(await failing("x")).toBeNull();
  });
});
