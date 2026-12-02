import { expect, test, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createBotsPagesHost, type BotsAgentScope } from "./index.js";

async function fixture() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "amble-song-host-test-"));
  let owner = true;
  let workspace = true;
  let scope: BotsAgentScope = {
    agentId: "agent-one",
    principalId: "paired-owner",
    workspaceId: null,
    active: true,
    foreignExecution: false,
  };
  const readTimeline = vi.fn(async () => ({
    epoch: "epoch-one",
    sequence: 4,
    rows: [
      { item: { type: "user_message", text: "Question" } },
      { item: { type: "reasoning", text: "Do not export this" } },
      { item: { type: "tool_call", text: "Do not export this either" } },
      { item: { type: "assistant_message", text: "Answer" } },
    ],
  }));
  const host = createBotsPagesHost({
    directory,
    agentScope: async () => scope,
    principalIsOwner: () => owner,
    workspaceCurrent: async () => workspace,
    readTimeline,
  });
  return {
    host,
    readTimeline,
    setOwner: (value: boolean) => {
      owner = value;
    },
    setScope: (value: Partial<BotsAgentScope>) => {
      scope = { ...scope, ...value };
    },
    setWorkspace: (value: boolean) => {
      workspace = value;
    },
    dispose: () => rm(directory, { recursive: true, force: true }),
  };
}

test("allows a nonproject canonical chat and rechecks full-owner revocation", async () => {
  const f = await fixture();
  try {
    expect(await f.host.authorizeAgent("agent-one")).toBe(true);
    const access = await f.host.tools.resolveAccess("agent-one");
    expect(access?.ownerId).toBe("owner");
    f.setOwner(false);
    expect(await access?.authorize()).toBe(false);
    expect(await f.host.tools.resolveAccess("agent-one")).toBeNull();
  } finally {
    await f.dispose();
  }
});

test("denies foreign/archived/replaced agents and unavailable project workspaces", async () => {
  const f = await fixture();
  try {
    f.setScope({ foreignExecution: true });
    expect(await f.host.authorizeAgent("agent-one")).toBe(false);
    f.setScope({ foreignExecution: false, active: false });
    expect(await f.host.authorizeAgent("agent-one")).toBe(false);
    f.setScope({ active: true, workspaceId: "workspace-one" });
    f.setWorkspace(false);
    expect(await f.host.authorizeAgent("agent-one")).toBe(false);
    f.setWorkspace(true);
    expect(await f.host.authorizeAgent("another-agent")).toBe(false);
  } finally {
    await f.dispose();
  }
});

test("exports committed user/assistant text only as a reviewed proposal", async () => {
  const f = await fixture();
  const access = {
    ownerId: "owner",
    actor: "owner" as const,
    authorize: async () => true,
    authorizeAgent: f.host.authorizeAgent,
  };
  try {
    await f.host.service.execute(access, {
      action: "link_space",
      spaceId: "space-one",
      name: "Space",
      description: "",
    });
    const result = await f.host.service.execute(access, {
      action: "export_conversation",
      requestId: "export-one",
      agentId: "agent-one",
      spaceId: "space-one",
      title: "Saved discussion",
      parentId: null,
    });
    expect(result.type).toBe("review");
    if (result.type !== "review") throw new Error("Expected a proposal");
    expect(result.review.decision).toBe("pending");
    expect(result.review.draft.content).toContain("Question");
    expect(result.review.draft.content).toContain("Answer");
    expect(result.review.draft.content).not.toContain("Do not export");
    expect(result.review.source?.epoch).toBe("epoch-one");
    f.setOwner(false);
    await expect(
      f.host.service.execute(access, {
        action: "export_conversation",
        requestId: "export-two",
        agentId: "agent-one",
        spaceId: "space-one",
        title: "Denied",
        parentId: null,
      }),
    ).rejects.toThrow("SONG_PAGES_DENIED");
    expect(f.readTimeline).toHaveBeenCalledTimes(1);
  } finally {
    await f.dispose();
  }
});
