import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Options, Query, SDKMessage, SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, expect, test, vi } from "vitest";
import { asInternals } from "../../../test-utils/class-mocks.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { ClaudeAgentClient } from "./agent.js";
import { claudeProjectDirSync } from "./project-dir.js";
import type { AgentSession } from "../../agent-sdk-types.js";
import { wrapSessionProvider } from "../../provider-session-mapping.js";

const sessions: AgentSession[] = [];
const directories: string[] = [];
afterEach(async () => {
  for (const session of sessions.splice(0)) await session.close();
  for (const directory of directories.splice(0))
    fs.rmSync(directory, { recursive: true, force: true });
});

async function fixture(persistSession = true, resume = false) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "claude-idle-provider-"));
  directories.push(directory);
  const cwd = path.join(directory, "project");
  const home = path.join(directory, "home");
  fs.mkdirSync(cwd);
  const sessionId = "idle-session";
  const historyPath = path.join(
    claudeProjectDirSync(cwd, { configDir: home }),
    `${sessionId}.jsonl`,
  );
  fs.mkdirSync(path.dirname(historyPath), { recursive: true });
  fs.writeFileSync(
    historyPath,
    JSON.stringify({
      type: "assistant",
      sessionId,
      cwd,
      uuid: "assistant-uuid",
      message: { content: [{ type: "text", text: "retained history" }] },
    }) + "\n",
  );
  let options!: Options;
  let nextPrompt!: Promise<IteratorResult<SDKUserMessage>>;
  let resolveNext: ((result: IteratorResult<SDKMessage, void>) => void) | undefined;
  const queued: IteratorResult<SDKMessage, void>[] = [];
  const send = (value: unknown) => {
    const result: IteratorResult<SDKMessage, void> = {
      done: false,
      value: asInternals<SDKMessage>(value),
    };
    if (resolveNext) {
      const resolve = resolveNext;
      resolveNext = undefined;
      resolve(result);
    } else queued.push(result);
  };
  const query = asInternals<Query>({
    [Symbol.asyncIterator]() {
      return this;
    },
    next: () =>
      queued.length
        ? Promise.resolve(queued.shift()!)
        : new Promise<IteratorResult<SDKMessage, void>>((resolve) => {
            resolveNext = resolve;
          }),
    return: async () => {
      resolveNext?.({ done: true, value: undefined });
      return { done: true, value: undefined };
    },
    close: vi.fn(),
    interrupt: async () => undefined,
    setModel: async () => undefined,
  });
  const client = new ClaudeAgentClient({
    logger: createTestLogger(),
    resolveBinary: async () => "/fixture/claude",
    queryFactory: (input) => {
      options = input.options;
      if (typeof input.prompt === "string") throw new Error("Fixture expects streaming input");
      nextPrompt = input.prompt[Symbol.asyncIterator]().next();
      return query;
    },
  });
  const session = resume
    ? await client.resumeSession(
        { provider: "claude", sessionId, metadata: { cwd } },
        undefined,
        { env: { CLAUDE_CONFIG_DIR: home } },
        { purpose: "history" },
      )
    : await client.createSession(
        { provider: "claude", cwd },
        { env: { CLAUDE_CONFIG_DIR: home } },
        { persistSession },
      );
  sessions.push(session);
  if (resume)
    expect(await session.listCommands?.()).toEqual([expect.objectContaining({ name: "rewind" })]);
  const run = session.run("hello");
  await vi.waitFor(() => expect(options).toBeDefined());
  const prompt = await nextPrompt;
  if (prompt.done) throw new Error("Fixture prompt ended before delivery");
  send({ type: "command_lifecycle", command_uuid: prompt.value.uuid, state: "started" });
  send({ type: "system", subtype: "init", session_id: sessionId, tools: [], mcp_servers: [] });
  send({
    type: "assistant",
    session_id: sessionId,
    uuid: "assistant-uuid",
    message: { content: [{ type: "text", text: "hello" }] },
  });
  const stop = options.hooks?.Stop?.[0]?.hooks[0];
  expect(stop).toBeTypeOf("function");
  await stop?.(
    {
      hook_event_name: "Stop",
      session_id: sessionId,
      transcript_path: historyPath,
      cwd,
      stop_hook_active: false,
      background_tasks: [],
      session_crons: [],
    },
    undefined,
    { signal: new AbortController().signal },
  );
  send({
    type: "result",
    subtype: "success",
    session_id: sessionId,
    result: "hello",
    usage: {},
    modelUsage: {},
  });
  send({ type: "command_lifecycle", command_uuid: prompt.value.uuid, state: "completed" });
  send({ type: "system", subtype: "session_state_changed", session_id: sessionId, state: "idle" });
  await run;
  // Wait for the post-result frame, rather than interpreting result delivery as idle proof.
  await vi.waitFor(() =>
    expect(
      asInternals<{ idleRuntimeState: { safety(): string } }>(session).idleRuntimeState.safety(),
    ).toBe("safe"),
  );
  return { session, query, historyPath, send, options };
}

test("Claude provider releases normal safe idle with native persistence without changing close semantics", async () => {
  const { session, query } = await fixture();
  const internals = session as unknown as {
    idleRuntimeState?: { safety(): string; latestTranscriptUuid: string | null };
    query?: unknown;
    claudeSessionId?: string | null;
    persistSession?: boolean;
    resolveHistoryPath?(id: string): Promise<string | null>;
  };
  console.log(
    "DEBUG-IDLE",
    JSON.stringify({
      safety: internals.idleRuntimeState?.safety(),
      latest: internals.idleRuntimeState?.latestTranscriptUuid,
      query: Boolean(internals.query),
      id: internals.claudeSessionId,
      persist: internals.persistSession,
      path: internals.claudeSessionId
        ? await internals.resolveHistoryPath?.(internals.claudeSessionId)
        : null,
    }),
  );
  expect(await session.getIdleRuntimeReleaseSafety?.()).toBe("safe");
  expect(query.close).not.toHaveBeenCalled();
  expect(session.describePersistence()?.sessionId).toBe("idle-session");
  const named = wrapSessionProvider("claude:fixture-account", session);
  expect(await named.getIdleRuntimeReleaseSafety?.()).toBe("safe");
  expect(named.describePersistence()?.provider).toBe("claude:fixture-account");
});

test("history-only Claude resume preserves chat and becomes safely releasable after an explicit prompt", async () => {
  const { session } = await fixture(true, true);
  expect(await session.getIdleRuntimeReleaseSafety?.()).toBe("safe");
  const history = [];
  for await (const event of session.streamHistory()) history.push(event);
  expect(JSON.stringify(history)).toContain("retained history");
});

test("Claude provider retains active children, shells, monitors and workflows after a foreground turn", async () => {
  const { session, send } = await fixture();
  send({
    type: "system",
    subtype: "background_tasks_changed",
    tasks: [{ task_id: "shell", task_type: "local_bash" }],
  });
  await vi.waitFor(async () => expect(await session.getIdleRuntimeReleaseSafety?.()).toBe("busy"));
  send({ type: "system", subtype: "background_tasks_changed", tasks: [] });
  await vi.waitFor(async () => expect(await session.getIdleRuntimeReleaseSafety?.()).toBe("safe"));
});

test("Claude provider retains missing or stale persistence and ephemeral sessions", async () => {
  const { session, historyPath } = await fixture();
  fs.writeFileSync(historyPath, JSON.stringify({ uuid: "old", sessionId: "idle-session" }) + "\n");
  expect(await session.getIdleRuntimeReleaseSafety?.()).toBe("unknown");
  fs.rmSync(historyPath);
  expect(await session.getIdleRuntimeReleaseSafety?.()).toBe("unknown");
  const ephemeral = await fixture(false);
  expect(await ephemeral.session.getIdleRuntimeReleaseSafety?.()).toBe("unknown");
});

test("Claude provider retains pending permissions, interruption, steers, compaction and SDK control operations", async () => {
  const { session, query } = await fixture();
  const internals = asInternals<{
    pendingPermissions: Map<string, unknown>;
    pendingInterruptAbort: boolean;
    unstartedMessageUuids: Set<string>;
    compacting: boolean;
  }>(session);
  internals.pendingPermissions.set("request", {});
  expect(await session.getIdleRuntimeReleaseSafety?.()).toBe("busy");
  internals.pendingPermissions.clear();
  internals.pendingInterruptAbort = true;
  expect(await session.getIdleRuntimeReleaseSafety?.()).toBe("busy");
  internals.pendingInterruptAbort = false;
  internals.unstartedMessageUuids.add("steer");
  expect(await session.getIdleRuntimeReleaseSafety?.()).toBe("busy");
  internals.unstartedMessageUuids.clear();
  internals.compacting = true;
  expect(await session.getIdleRuntimeReleaseSafety?.()).toBe("busy");
  internals.compacting = false;
  let finish!: () => void;
  query.setModel = () =>
    new Promise<void>((resolve) => {
      finish = resolve;
    });
  const operation = session.setModel?.("opus");
  await vi.waitFor(async () => expect(await session.getIdleRuntimeReleaseSafety?.()).toBe("busy"));
  finish();
  await operation;
  expect(await session.getIdleRuntimeReleaseSafety?.()).toBe("safe");
});

test("history-only and uninitialized Claude sessions cannot claim complete runtime observations", async () => {
  const client = new ClaudeAgentClient({
    logger: createTestLogger(),
    resolveBinary: async () => "/fixture/claude",
    queryFactory: () => {
      throw new Error("history inspection must not launch");
    },
  });
  const session = await client.createSession({ provider: "claude", cwd: os.tmpdir() });
  sessions.push(session);
  expect(await session.getIdleRuntimeReleaseSafety?.()).toBe("unknown");
  const history = await client.resumeSession(
    { provider: "claude", sessionId: "history-session", metadata: { cwd: os.tmpdir() } },
    undefined,
    undefined,
    { purpose: "history" },
  );
  sessions.push(history);
  expect(await history.listCommands?.()).toEqual([expect.objectContaining({ name: "rewind" })]);
  expect(await history.getIdleRuntimeReleaseSafety?.()).toBe("unknown");
});
