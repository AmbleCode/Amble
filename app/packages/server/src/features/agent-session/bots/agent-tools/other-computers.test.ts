import { expect, test, vi } from "vitest";
import type { CrossHostAgentResult } from "@getpaseo/protocol/cross-host-agent-bridge";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { listBotsElsewhere, type BotsElsewhere } from "./other-computers.js";
import { BotsAgentSetupService } from "./setup.js";
import { registerBotsAgentToolsInScope, type BotsAgentToolsPort } from "./tools.js";

const bot = {
  agentId: "sora-chat",
  workspaceId: "workspace",
  projectId: "project",
  name: "Sora",
  status: "idle",
};
const host = (serverId: string, extra: object = {}) => ({
  serverId,
  label: serverId,
  status: "ok" as const,
  workspaces: [],
  agents: [],
  workspaceCursor: null,
  agentCursor: null,
  ...extra,
});
const answer = (extra: object): CrossHostAgentResult => ({
  requestId: "00000000-0000-4000-8000-000000000000",
  operation: "discover",
  status: "ok",
  ...extra,
});

test("follows every page and leaves this computer out", async () => {
  const discover = vi
    .fn()
    .mockResolvedValueOnce(
      answer({ hosts: [host("here", { bots: [bot] })], nextHostOffset: 4, hasMoreHosts: true }),
    )
    .mockResolvedValueOnce(answer({ hosts: [host("mac", { bots: [bot] })] }));
  const result = await listBotsElsewhere({ discover, ownServerId: "here" });
  expect(result).toMatchObject({ computers: [{ serverId: "mac", bots: [bot] }] });
  expect(result.computers).toHaveLength(1);
  expect(result.unavailable).toBeUndefined();
  expect(discover.mock.calls.map(([call]) => [call.bots, call.hostOffset])).toEqual([
    [true, undefined],
    [true, 4],
  ]);
});

test("an answer without a Bot list is not read as having no Bots", async () => {
  const result = await listBotsElsewhere({
    discover: async () => answer({ hosts: [host("old")] }),
    ownServerId: "here",
  });
  expect(result.computers).toMatchObject([{ code: "CROSS_HOST_BOT_LISTING_UNSUPPORTED" }]);
});

test("a closed, silent or failing desktop app is reported", async () => {
  const closed: CrossHostAgentResult = {
    requestId: "00000000-0000-4000-8000-000000000000",
    operation: "discover",
    status: "unavailable",
    code: "CROSS_HOST_RESPONDER_UNAVAILABLE",
  };
  const list = (discover: () => Promise<CrossHostAgentResult>) =>
    listBotsElsewhere({ discover, ownServerId: "here", timeoutMs: 5 });
  await expect(list(async () => closed)).resolves.toEqual({
    computers: [],
    unavailable: "CROSS_HOST_RESPONDER_UNAVAILABLE",
  });
  await expect(list(() => new Promise(() => {}))).resolves.toMatchObject({
    unavailable: "CROSS_HOST_TIMEOUT",
  });
  await expect(list(() => Promise.reject(new Error("socket")))).resolves.toMatchObject({
    unavailable: "CROSS_HOST_DISCOVERY_UNAVAILABLE",
  });
});

test("list_bots returns the other computers beside this computer's Bots", async () => {
  const elsewhere: BotsElsewhere = { computers: [host("mac", { bots: [bot] })] };
  const botsElsewhere = vi.fn(async () => elsewhere);
  const port = {
    service: new BotsAgentSetupService({ load: async () => null, save: async () => {} }),
    authorize: async () => true,
    candidates: async () => ({ agents: [] }),
    botsElsewhere,
  } as unknown as BotsAgentToolsPort;
  const tools = new Map<string, PaseoToolDefinition["handler"]>();
  registerBotsAgentToolsInScope(
    { callerAgentId: "caller", agentSchemas: true },
    port,
    (name, _config, handler) => tools.set(name, handler),
  );
  const result = await tools.get("list_bots")!({}, {});
  expect(result.structuredContent).toEqual({
    agents: [],
    otherComputers: [{ serverId: "mac", label: "mac", status: "ok", bots: [bot] }],
  });
  expect(botsElsewhere).toHaveBeenCalledWith("caller");
});
