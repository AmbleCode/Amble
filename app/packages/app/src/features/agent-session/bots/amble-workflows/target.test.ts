import { expect, test, vi } from "vitest";
import {
  botsConversationTarget,
  botsWorkflowError,
  validateBotsConversationTarget,
} from "./target";
import type { DotChat } from "../model";

const dot = { id: "d", name: "Bots", instructions: "", spaceId: null };
const chat: DotChat = {
  dotId: "d",
  draftId: "draft",
  serverId: "host",
  workspaceId: "workspace",
  agentId: "agent",
  pageId: null,
  title: "Chat",
  createdAt: 1,
};
const target = botsConversationTarget(chat, dot)!;

test("uncertain effects require inspection and raw provider diagnostics remain private", () => {
  expect(botsWorkflowError(new Error("SONG_TERMINAL_OUTCOME_UNKNOWN"))).toContain("Inspect");
  expect(botsWorkflowError(new Error("token=private"))).not.toContain("private");
});

test("a workflow requires exact resolved specialist/conversation binding", () => {
  expect(botsConversationTarget({ ...chat, agentId: null }, dot)).toBeNull();
  expect(botsConversationTarget(chat, { ...dot, id: "other" })).toBeNull();
});

test("fresh host fetch validates the workspace and does not guess another conversation", async () => {
  const client = {
    fetchAgent: vi.fn().mockResolvedValue({ agent: { id: "agent", workspaceId: "other" } }),
  };
  await expect(
    validateBotsConversationTarget(target, {
      getClient: () => client,
      isConnected: () => true,
      isCurrent: () => true,
    }),
  ).rejects.toThrow("SONG_WORKFLOW_CONVERSATION_UNAVAILABLE");
  expect(client.fetchAgent).toHaveBeenCalledWith({ agentId: "agent", timeout: 10000 });
});

test("selection changes, access withdrawal and replaced clients fence late actions", async () => {
  let finish!: (value: { agent: { workspaceId: string } }) => void;
  let current = true;
  const client = {
    fetchAgent: () =>
      new Promise<{ agent: { workspaceId: string } }>((resolve) => {
        finish = resolve;
      }),
  };
  const pending = validateBotsConversationTarget(target, {
    getClient: () => client,
    isConnected: () => true,
    isCurrent: () => current,
  });
  current = false;
  finish({ agent: { workspaceId: "workspace" } });
  await expect(pending).rejects.toThrow("SONG_WORKFLOW_TARGET_CHANGED");
  const offline = { getClient: () => client, isConnected: () => false, isCurrent: () => true };
  await expect(validateBotsConversationTarget(target, offline)).rejects.toThrow(
    "SONG_WORKFLOW_HOST_UNAVAILABLE",
  );
});
