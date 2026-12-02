import { expect, test } from "vitest";
import {
  AgentUnloadRequestMessageSchema,
  AgentUnloadResponseMessageSchema,
  ClientHeartbeatMessageSchema,
  MutableDaemonConfigPatchSchema,
  MutableDaemonConfigSchema,
} from "./messages.js";

test("old hosts omit unloading settings; partial patches retain omission", () => {
  const old = MutableDaemonConfigSchema.parse({ mcp: { injectIntoAgents: false } });
  expect(old.autoUnloadHiddenChats).toBeUndefined();
  expect(old.hiddenChatUnloadGraceMinutes).toBeUndefined();
  expect(old.unloadChatsUnderMemoryPressure).toBeUndefined();
  expect(MutableDaemonConfigPatchSchema.parse({ autoUnloadHiddenChats: false })).toEqual({
    autoUnloadHiddenChats: false,
  });
});
test.each([0, -1, 1.5, 1441, "10", null])("invalid grace rejected: %j", (value) => {
  expect(
    MutableDaemonConfigPatchSchema.safeParse({ hiddenChatUnloadGraceMinutes: value }).success,
  ).toBe(false);
});
test("new fields coexist with legacy config and are ignored by older passthrough consumers", () => {
  const current = MutableDaemonConfigSchema.parse({
    mcp: { injectIntoAgents: false },
    autoUnloadHiddenChats: true,
    hiddenChatUnloadGraceMinutes: 10,
    unloadChatsUnderMemoryPressure: false,
  });
  const oldSchema = MutableDaemonConfigSchema.omit({
    autoUnloadHiddenChats: true,
    hiddenChatUnloadGraceMinutes: true,
    unloadChatsUnderMemoryPressure: true,
  });
  expect(oldSchema.parse(current).mcp).toEqual(current.mcp);
});

test("idle unload setting is optional, bounded and ignored by older schemas", () => {
  const old = MutableDaemonConfigSchema.parse({ mcp: { injectIntoAgents: false } });
  expect(old.idleChatUnloadAfterMinutes).toBeUndefined();
  expect(MutableDaemonConfigPatchSchema.parse({ idleChatUnloadAfterMinutes: 0 })).toEqual({
    idleChatUnloadAfterMinutes: 0,
  });
});
test.each([-1, 1.5, 1441, "2", null])("invalid idle minutes rejected: %j", (value) => {
  expect(
    MutableDaemonConfigPatchSchema.safeParse({ idleChatUnloadAfterMinutes: value }).success,
  ).toBe(false);
});

test("heartbeat in-use chats are optional and bounded; request and response parse", () => {
  const base = {
    type: "client_heartbeat",
    deviceType: "web",
    focusedAgentId: null,
    lastActivityAt: "2026-10-26T00:00:00Z",
    appVisible: true,
  };
  expect(ClientHeartbeatMessageSchema.safeParse(base).success).toBe(true);
  expect(ClientHeartbeatMessageSchema.safeParse({ ...base, inUseAgentIds: ["a"] }).success).toBe(
    true,
  );
  expect(
    ClientHeartbeatMessageSchema.safeParse({ ...base, inUseAgentIds: Array(65).fill("a") }).success,
  ).toBe(false);
  expect(
    AgentUnloadRequestMessageSchema.safeParse({
      type: "agent.unload.request",
      agentId: "a",
      requestId: "r",
    }).success,
  ).toBe(true);
  expect(
    AgentUnloadResponseMessageSchema.safeParse({
      type: "agent.unload.response",
      payload: { requestId: "r", agentId: "a", accepted: true, unloaded: false, error: null },
    }).success,
  ).toBe(true);
});
