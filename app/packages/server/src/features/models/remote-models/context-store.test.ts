import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";

import { RemoteContextStore, type RemoteContextIdentity } from "./context-store.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});

async function fixture() {
  const root = await createTempDir("amble-remote-context-", { cleanup: "manual" });
  roots.push(root);
  const identity: RemoteContextIdentity = {
    agentId: "agent-1",
    provider: "remote-1234567890abcdef12345678",
    workspaceId: "workspace-1",
    cwd: join(root, "project"),
    owner: { kind: "device", principalId: "developer-1" },
  };
  return { root, identity, store: new RemoteContextStore(root) };
}

test("commits only completed conversation and retains an uncertain tool turn for explicit recovery", async () => {
  const { root, identity, store } = await fixture();
  const created = await store.create(identity);
  await expect(store.create(identity)).rejects.toMatchObject({
    code: "REMOTE_CONTEXT_UNAVAILABLE",
  });
  await created.beginTurn("edit a file");
  await created.beforeTool({ callId: "host-call-1", name: "edit_file" });
  const reopened = await store.open(identity, created.sessionId);
  expect(reopened.messages).toEqual([]);
  expect(reopened.interrupted).toEqual({ prompt: "edit a file", toolMayHaveRun: true });
  await reopened.failTurn();
  const afterFailure = await store.open(identity, created.sessionId);
  expect(afterFailure.interrupted?.toolMayHaveRun).toBe(true);
  await afterFailure.beginTurn("inspect before retrying");
  await afterFailure.completeTurn(
    [
      { role: "system", content: "old Design.md instructions must not persist" },
      { role: "user", content: "inspect before retrying" },
      {
        role: "assistant",
        content: "",
        toolCalls: [{ id: "host-call-1", name: "read_file", arguments: '{"path":"a.txt"}' }],
      },
      { role: "tool", content: "current state", toolCallId: "host-call-1" },
      { role: "assistant", content: "inspected" },
    ],
    [
      { type: "user_message", text: "inspect before retrying" },
      { type: "assistant_message", text: "inspected" },
    ],
  );
  const complete = await store.open(identity, created.sessionId);
  expect(complete.interrupted).toBeNull();
  expect(complete.messages).toHaveLength(4);
  expect(complete.messages[1]?.toolCalls?.[0]?.id).toBe("host-call-1");
  expect(complete.messages[2]?.toolCallId).toBe("host-call-1");
  expect(
    complete.timeline.some(
      (item) =>
        item.type === "tool_call" && item.status === "canceled" && item.callId === "host-call-1",
    ),
  ).toBe(true);
  const names = await readdir(join(root, "remote-context"));
  expect(names).toHaveLength(1);
  expect(names[0]).toMatch(/^[0-9a-f]{64}\.context$/);
  const stored = await readFile(join(root, "remote-context", names[0]!), "utf8");
  expect(stored).not.toContain("old Design.md instructions");
  expect(stored).not.toContain("developer-secret");
});

test("refuses an oversized file before parsing and rejects a stale simultaneous writer", async () => {
  const { root, identity, store } = await fixture();
  const created = await store.create(identity);
  const concurrent = await store.open(identity, created.sessionId);
  await created.beginTurn("first");
  await expect(concurrent.beginTurn("stale overwrite")).rejects.toMatchObject({
    code: "REMOTE_CONTEXT_UNAVAILABLE",
  });
  const preserved = await store.open(identity, created.sessionId);
  expect(preserved.interrupted?.prompt).toBe("first");
  const file = join(root, "remote-context", (await readdir(join(root, "remote-context")))[0]!);
  await writeFile(file, "x".repeat(2 * 1024 * 1024 + 1), "utf8");
  await expect(store.open(identity, created.sessionId)).rejects.toMatchObject({
    code: "REMOTE_CONTEXT_UNAVAILABLE",
  });
});

test("rejects missing, changed-identity and corrupt context without creating a new session", async () => {
  const { root, identity, store } = await fixture();
  await expect(store.open(identity, "00000000-0000-0000-0000-000000000000")).rejects.toMatchObject({
    code: "REMOTE_CONTEXT_UNAVAILABLE",
  });
  const created = await store.create(identity);
  await expect(
    store.open({ ...identity, owner: { kind: "device", principalId: "other" } }, created.sessionId),
  ).rejects.toMatchObject({ code: "REMOTE_CONTEXT_UNAVAILABLE" });
  await expect(
    store.open({ ...identity, cwd: join(root, "other") }, created.sessionId),
  ).rejects.toMatchObject({ code: "REMOTE_CONTEXT_UNAVAILABLE" });
  const file = join(root, "remote-context", (await readdir(join(root, "remote-context")))[0]!);
  await writeFile(file, "{bad-json", "utf8");
  await expect(store.open(identity, created.sessionId)).rejects.toMatchObject({
    code: "REMOTE_CONTEXT_UNAVAILABLE",
  });
  await store.delete(identity.agentId);
  expect(await readdir(join(root, "remote-context"))).toEqual([]);
});

test("round-trips opaque reasoning and original vendor IDs without broadening aggregate bounds", async () => {
  const { identity, store } = await fixture();
  const context = await store.create(identity);
  const messages = [
    {
      role: "assistant" as const,
      content: "",
      reasoning: "raw",
      reasoningDetails: [
        {
          type: "reasoning.encrypted",
          id: "vendor-1",
          data: "opaque",
          custom: { signature: "signed" },
        },
      ],
      toolCalls: [{ id: "host-1", vendorId: "vendor-1", name: "read_file", arguments: "{}" }],
    },
    {
      role: "tool" as const,
      content: "result",
      toolCallId: "host-1",
      vendorToolCallId: "vendor-1",
    },
  ];
  await context.beginTurn("inspect");
  await context.completeTurn(messages, []);
  expect((await store.open(identity, context.sessionId)).messages).toEqual(messages);
  await context.beginTurn("oversized");
  await expect(
    context.completeTurn(
      [{ ...messages[0], reasoningDetails: [{ data: "x".repeat(256 * 1024) }] }],
      [],
    ),
  ).rejects.toMatchObject({ code: "REMOTE_CONTEXT_UNAVAILABLE" });
});
