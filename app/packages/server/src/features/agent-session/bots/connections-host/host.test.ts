import { expect, test, vi } from "vitest";
import { createBotsConnectionsHost } from "./index.js";
import type { BotsAgentScope } from "../pages-host/index.js";
import type { BotsPagesService } from "../pages/index.js";

function fixture() {
  let scope: BotsAgentScope = {
    agentId: "agent",
    principalId: "owner-device",
    workspaceId: "workspace",
    active: true,
    foreignExecution: false,
  };
  let allowed = true;
  const execute = vi.fn(async () => ({
    type: "bindings",
    bindings: [
      { agentId: "agent", dotId: "dot", revision: 2, spaceIds: ["space"] },
      {
        agentId: "private-other-agent",
        dotId: "private-dot",
        revision: 8,
        spaceIds: ["private-space"],
      },
    ],
  }));
  const host = createBotsConnectionsHost({
    directory: "/unused-song-test-directory",
    pages: { execute } as unknown as Pick<BotsPagesService, "execute">,
    authorizeAgent: async (id) => allowed && id === "agent",
    agentScope: async () => ({ ...scope }),
    registrySnapshot: () => ({ revision: "fixture", servers: {} }),
    nativeMcpSuppressed: async () => false,
    cancelAgentRun: async () => {},
  });
  return {
    host,
    execute,
    deny: () => {
      allowed = false;
    },
    move: () => {
      scope = { ...scope, workspaceId: "other-workspace" };
    },
    replacePrincipal: () => {
      scope = { ...scope, principalId: "other-owner" };
    },
  };
}

test("only exact canonical page binding and current host workspace leave the adapter", async () => {
  const { host, execute } = fixture();
  expect(await host.getBinding("owner", "agent")).toEqual({
    agentId: "agent",
    dotId: "dot",
    workspaceId: "workspace",
    revision: 2,
    spaceIds: ["space"],
  });
  expect(await host.getBinding("untrusted-owner-key", "agent")).toBeNull();
  expect(await host.getBinding("owner", "another-agent")).toBeNull();
  expect(execute).toHaveBeenCalledOnce();
  expect(await host.tools.resolveAccess("another-agent")).toBeNull();
});

test("revocation or canonical workspace change while reading page grants denies the outgoing binding", async () => {
  const first = fixture();
  first.execute.mockImplementationOnce(async () => {
    first.deny();
    return { type: "bindings", bindings: [] };
  });
  expect(await first.host.getBinding("owner", "agent")).toBeNull();
  const second = fixture();
  second.execute.mockImplementationOnce(async () => {
    second.move();
    return { type: "bindings", bindings: [] };
  });
  await expect(second.host.getBinding("owner", "agent")).rejects.toThrow(
    "SONG_CONNECTIONS_CHANGED",
  );
  const third = fixture();
  third.execute.mockImplementationOnce(async () => {
    third.replacePrincipal();
    return { type: "bindings", bindings: [] };
  });
  await expect(third.host.getBinding("owner", "agent")).rejects.toThrow("SONG_CONNECTIONS_CHANGED");
});

test("canonical tool access stamps caller identity and rechecks current host authority", async () => {
  const fixtureState = fixture();
  const access = await fixtureState.host.tools.resolveAccess("agent");
  expect(access).toMatchObject({
    ownerId: "owner",
    callerId: "agent",
    actor: "agent",
    agentId: "agent",
  });
  expect(await access?.authorize()).toBe(true);
  fixtureState.deny();
  expect(await access?.authorize()).toBe(false);
});

test("unavailable or unexpected page lookup never supplies a revoked-binding cleanup proof", async () => {
  const f = fixture();
  f.execute.mockRejectedValueOnce(new Error("SONG_PAGES_UNAVAILABLE"));
  await expect(f.host.getBinding("owner", "agent")).rejects.toThrow("SONG_PAGES_UNAVAILABLE");
  f.execute.mockResolvedValueOnce({ type: "unexpected" } as never);
  await expect(f.host.getBinding("owner", "agent")).rejects.toThrow("SONG_CONNECTIONS_UNAVAILABLE");
});
