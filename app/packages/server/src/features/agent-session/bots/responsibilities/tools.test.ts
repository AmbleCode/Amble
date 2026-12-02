import { z } from "zod";
import { expect, test, vi } from "vitest";
import {
  SongResponsibilitiesRequestSchema,
  type SongResponsibilitiesRequest,
  type SongResponsibilitiesResult,
} from "@getpaseo/protocol/song-responsibilities";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import type { BotsResponsibilitiesService } from "./service.js";
import type { BotsResponsibilityAccess } from "./contracts.js";
import { BotsResponsibilityError } from "./contracts.js";
import { registerBotsResponsibilityToolsInScope } from "./tools.js";

const agentId = "11111111-1111-4111-8111-111111111111";
const target = { dotId: "dot", serverId: "host", workspaceId: "workspace", agentId };
const input = {
  requestId: "1",
  expectedProvider: "claude",
  expectedModel: "reviewed-model",
  name: "Monitor the reviewed outcome",
  objective: "Keep the reviewed outcome on track",
  updateCriteria: "Changed useful findings",
  sourceCeiling: [],
  nextWakeAt: "2026-10-20T01:01:00Z",
  budget: { maxWakes: 2, expiresAt: "2026-10-21T01:00:00Z" },
};
function fixture() {
  const access: BotsResponsibilityAccess = {
    ownerId: "owner",
    actor: "agent",
    agentId,
    authorize: async () => true,
    assertCurrent: vi.fn(),
  };
  const result: SongResponsibilitiesResult = {
    type: "responsibility",
    nextRequestId: "2",
    record: {
      id: "responsibility",
      target,
      provider: input.expectedProvider,
      model: input.expectedModel,
      name: input.name,
      objective: input.objective,
      updateCriteria: input.updateCriteria,
      sourceCeiling: [],
      revision: 1,
      status: "waiting",
      desiredState: "active",
      nextWakeAt: input.nextWakeAt,
      scheduleId: "song-responsibility-wake",
      activeWake: null,
      progress: "",
      lastSuccessfulCoverage: null,
      lastReport: null,
      lastMeaningfulDigest: null,
      budget: input.budget,
      wakesUsed: 0,
      cleanup: "none",
      updatedAt: "2026-10-20T01:00:00Z",
    },
  };
  const reserve = vi.fn();
  const executeSelf = vi.fn(async (_access: BotsResponsibilityAccess, _request: unknown) => {
    reserve();
    return result;
  });
  const finalCheck = vi.fn();
  const assertSelfDelivery = vi.fn(async (): Promise<() => void> => finalCheck);
  const resolveAccess = vi.fn(async () => access);
  const tools = new Map<string, PaseoToolDefinition>();
  registerBotsResponsibilityToolsInScope(
    { callerAgentId: agentId },
    {
      service: { executeSelf, assertSelfDelivery } as unknown as BotsResponsibilitiesService,
      resolveAccess,
    },
    (name, config, handler) => tools.set(name, { ...config, name, handler }),
  );
  return {
    access,
    result,
    executeSelf,
    assertSelfDelivery,
    finalCheck,
    resolveAccess,
    reserve,
    tools,
  };
}

test("registered self-create advertises creation fields and dispatches the exact canonical request", async () => {
  const f = fixture(),
    tool = f.tools.get("create_bot_responsibility")!;
  expect(tool.inputSchema).toBeInstanceOf(z.ZodType);
  const schema = tool.inputSchema as z.ZodType;
  expect(schema.parse(input)).toEqual(input);
  const request: SongResponsibilitiesRequest = { action: "create", target, ...input };
  expect(SongResponsibilitiesRequestSchema.parse(request)).toEqual(request);
  expect(await tool.handler(input, {})).toEqual({
    content: [{ type: "text", text: JSON.stringify(f.result) }],
    structuredContent: f.result,
  });
  expect(f.executeSelf).toHaveBeenCalledExactlyOnceWith(f.access, { ...input, action: "create" });
  expect(f.resolveAccess.mock.calls).toEqual([[agentId], [agentId]]);
  expect(f.assertSelfDelivery).toHaveBeenCalledWith(f.access, f.result);
  expect(f.finalCheck).toHaveBeenCalledOnce();
  expect(f.reserve).toHaveBeenCalledOnce();
});

test("registered self-create checks the retained source fence after its final await before serializing", async () => {
  const f = fixture();
  let sourceCurrent = true;
  f.assertSelfDelivery.mockImplementation(async () => {
    queueMicrotask(() => {
      sourceCurrent = false;
    });
    return () => {
      if (!sourceCurrent) throw new BotsResponsibilityError("SONG_RESPONSIBILITY_STALE");
    };
  });
  const result = await f.tools.get("create_bot_responsibility")!.handler(input, {});
  expect(result).toMatchObject({
    isError: true,
    content: [{ type: "text", text: "SONG_RESPONSIBILITY_STALE" }],
  });
  expect(result.structuredContent).toBeUndefined();
  expect(JSON.stringify(result)).not.toContain(input.objective);
});

test("registered self-create observes cancellation after final async proof before serializing", async () => {
  const f = fixture(),
    controller = new AbortController();
  f.assertSelfDelivery.mockImplementation(async () => {
    queueMicrotask(() => controller.abort());
    return f.finalCheck;
  });
  const result = await f.tools
    .get("create_bot_responsibility")!
    .handler(input, { signal: controller.signal });
  expect(result).toMatchObject({
    isError: true,
    content: [{ type: "text", text: "SONG_RESPONSIBILITY_DENIED" }],
  });
  expect(f.finalCheck).not.toHaveBeenCalled();
  expect(result.structuredContent).toBeUndefined();
  expect(JSON.stringify(result)).not.toContain(input.objective);
});

test.each([
  { requestId: "1", expectedDigest: "a".repeat(64) },
  { ...input, action: "recover", expectedDigest: "a".repeat(64) },
  { ...input, target: { ...target, agentId: "22222222-2222-4222-8222-222222222222" } },
  { ...input, callerAgentId: "foreign" },
  { ...input, ownerId: "owner" },
  { ...input, budget: { ...input.budget, maxWakes: 0 } },
])(
  "registered self-create rejects recovery/forged scope/invalid budget before owner dispatch: %j",
  async (raw) => {
    const f = fixture(),
      tool = f.tools.get("create_bot_responsibility")!;
    expect((tool.inputSchema as z.ZodType).safeParse(raw).success).toBe(false);
    expect(await tool.handler(raw, {})).toMatchObject({
      isError: true,
      content: [{ type: "text", text: "SONG_RESPONSIBILITY_INVALID" }],
    });
    expect(f.executeSelf).not.toHaveBeenCalled();
    expect(f.assertSelfDelivery).not.toHaveBeenCalled();
    expect(f.reserve).not.toHaveBeenCalled();
  },
);
