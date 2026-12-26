// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { AgentManager } from "../../agent-manager.js";
import { FileCheckpoints } from "../../../file-explorer/checkpoints.js";
import type { AgentClient } from "../../agent-sdk-types.js";
import { writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import type { Options } from "@anthropic-ai/claude-agent-sdk";
import { describe, expect, test, vi } from "vitest";

import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { ClaudeAgentClient } from "./agent.js";
import { claudeProjectDir } from "./project-dir.js";
import { FakeClaudeSdk } from "./test-rewind-claude-sdk.js";
import { streamSession } from "../test-utils/session-stream-adapter.js";
import {
  RewindNotAppliedError,
  type AgentSession,
  type ConversationRewindCut,
} from "../../agent-sdk-types.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";

const SESSION_ID = "session-1";

/** Claude Code replies to a turn either with an assistant message or with nothing at all. */
type TurnOutcome = { assistantMessageId: string; subagentMessageId?: string } | "no-response";

function initMessage(): Record<string, unknown> {
  return {
    type: "system",
    subtype: "init",
    session_id: SESSION_ID,
    permissionMode: "default",
    model: "claude-sonnet-4-6",
  };
}

/** Claude Code echoes the user message back under the uuid Amble minted for it. */
function userEcho(uuid: string): Record<string, unknown> {
  return {
    type: "user",
    uuid,
    session_id: SESSION_ID,
    message: { role: "user", content: [{ type: "text", text: "prompt" }] },
  };
}

function assistantReply(uuid: string): Record<string, unknown> {
  return {
    type: "assistant",
    uuid,
    session_id: SESSION_ID,
    message: { id: uuid, role: "assistant", content: [{ type: "text", text: "ok" }] },
  };
}

/**
 * A message from a Task subagent. The CLI streams these on the same query as the main
 * conversation, and their uuids live on the subagent's sidechain, not on the session's
 * own message chain, so `forkSession` cannot resolve one.
 */
function subagentReply(uuid: string): Record<string, unknown> {
  return {
    type: "assistant",
    uuid,
    session_id: SESSION_ID,
    parent_tool_use_id: "toolu_subagent_1",
    message: { id: uuid, role: "assistant", content: [{ type: "text", text: "subagent work" }] },
  };
}

function successResult(): Record<string, unknown> {
  return {
    type: "result",
    subtype: "success",
    uuid: "result-ok",
    session_id: SESSION_ID,
    duration_ms: 1,
    duration_api_ms: 1,
    is_error: false,
    num_turns: 1,
    result: "",
    total_cost_usd: 0,
    usage: { input_tokens: 1, cache_read_input_tokens: 0, output_tokens: 1 },
    permission_denials: [],
  };
}

/** A turn that dies upstream before the model emits its first token. */
function failedResult(): Record<string, unknown> {
  return {
    type: "result",
    subtype: "error_during_execution",
    uuid: "result-failed",
    session_id: SESSION_ID,
    duration_ms: 1,
    duration_api_ms: 1,
    is_error: true,
    num_turns: 1,
    errors: ["upstream gateway returned 503"],
    total_cost_usd: 0,
    usage: { input_tokens: 1, cache_read_input_tokens: 0, output_tokens: 0 },
    permission_denials: [],
  };
}

interface Conversation {
  queryFactory: ReturnType<typeof vi.fn>;
  /** The uuid Amble minted for each prompt, in the order the turns ran. */
  userMessageIds: string[];
}

function createConversation(
  outcomes: TurnOutcome[],
  observe?: (options: Options, uuid: string) => Promise<void>,
): Conversation {
  const userMessageIds: string[] = [];
  const queryFactory = vi.fn(
    ({ prompt, options }: { prompt: AsyncIterable<unknown>; options: Options }) => {
      const queued: Array<Record<string, unknown>> = [];
      const waiters: Array<() => void> = [];
      const closedRef = { value: false };
      let turnIndex = 0;

      const wake = () => waiters.shift()?.();
      const enqueue = (message: Record<string, unknown>) => {
        queued.push(message);
        wake();
      };

      void (async () => {
        for await (const sent of prompt) {
          const userMessageId = String((sent as { uuid?: unknown }).uuid);
          userMessageIds.push(userMessageId);
          const outcome = outcomes[turnIndex];
          turnIndex += 1;
          if (turnIndex === 1) {
            enqueue(initMessage());
          }
          enqueue(userEcho(userMessageId));
          await observe?.(options, userMessageId);
          if (outcome === "no-response" || !outcome) {
            enqueue(failedResult());
            continue;
          }
          enqueue(assistantReply(outcome.assistantMessageId));
          if (outcome.subagentMessageId) {
            enqueue(subagentReply(outcome.subagentMessageId));
          }
          enqueue(successResult());
        }
        closedRef.value = true;
        wake();
      })();

      return {
        next: vi.fn(async () => {
          while (queued.length === 0 && !closedRef.value) {
            await new Promise<void>((resolve) => {
              waiters.push(resolve);
            });
          }
          if (queued.length === 0) {
            return { done: true, value: undefined };
          }
          return { done: false, value: queued.shift() };
        }),
        interrupt: vi.fn(async () => undefined),
        return: vi.fn(async () => {
          closedRef.value = true;
          wake();
          return undefined;
        }),
        close: vi.fn(() => {
          closedRef.value = true;
          wake();
        }),
        setPermissionMode: vi.fn(async () => undefined),
        setModel: vi.fn(async () => undefined),
        supportedModels: vi.fn(async () => []),
        supportedCommands: vi.fn(async () => []),
        rewindFiles: vi.fn(async () => ({ canRewind: true })),
        [Symbol.asyncIterator]() {
          return this;
        },
      };
    },
  );
  return { queryFactory, userMessageIds };
}

async function createSession(
  conversation: Conversation,
  rewindSdk: FakeClaudeSdk,
  cwd = process.cwd(),
): Promise<AgentSession> {
  const client = new ClaudeAgentClient({
    logger: createTestLogger(),
    queryFactory: conversation.queryFactory as never,
    resolveBinary: async () => "/test/claude/bin",
    rewindSdk,
  });
  return client.createSession({
    provider: "claude",
    cwd,
    model: "claude-sonnet-4-6",
  });
}

async function runTurns(session: AgentSession, count: number): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    for await (const _ of streamSession(session, `turn ${index + 1}`)) {
      // drain to the terminal event
    }
  }
}

describe("Claude rewind across a turn that produced no response", () => {
  test("forks at the most recent turn that did produce a response", async () => {
    const conversation = createConversation([
      { assistantMessageId: "assistant-1" },
      "no-response",
      { assistantMessageId: "assistant-3" },
    ]);
    const rewindSdk = new FakeClaudeSdk();
    const session = await createSession(conversation, rewindSdk);

    let cut: ConversationRewindCut | void;
    try {
      await runTurns(session, 3);
      cut = await session.revertConversation?.({ messageId: conversation.userMessageIds[2] });
    } finally {
      await session.close();
    }

    expect(rewindSdk.recordedForks).toEqual([{ upToMessageId: "assistant-1" }]);
    // The unanswered turn goes with the target, so the fork keeps only the first prompt.
    expect(cut).toEqual({ kind: "after", retainedMessageId: conversation.userMessageIds[0] });
  });

  test("starts a fresh session when no earlier turn produced a response", async () => {
    const conversation = createConversation(["no-response", { assistantMessageId: "assistant-2" }]);
    const rewindSdk = new FakeClaudeSdk();
    const session = await createSession(conversation, rewindSdk);

    let cut: ConversationRewindCut | void;
    try {
      await runTurns(session, 2);
      cut = await session.revertConversation?.({ messageId: conversation.userMessageIds[1] });
    } finally {
      await session.close();
    }

    expect(rewindSdk.recordedForks).toEqual([]);
    expect(cut).toEqual({ kind: "after", retainedMessageId: null });
  });

  test("still forks at the previous turn when every turn produced a response", async () => {
    const conversation = createConversation([
      { assistantMessageId: "assistant-1" },
      { assistantMessageId: "assistant-2" },
    ]);
    const rewindSdk = new FakeClaudeSdk();
    const session = await createSession(conversation, rewindSdk);

    let cut: ConversationRewindCut | void;
    try {
      await runTurns(session, 2);
      cut = await session.revertConversation?.({ messageId: conversation.userMessageIds[1] });
    } finally {
      await session.close();
    }

    expect(rewindSdk.recordedForks).toEqual([{ upToMessageId: "assistant-1" }]);
    expect(cut).toEqual({ kind: "at_target" });
  });
});

describe("Claude rewind outcome", () => {
  test("a failed fork leaves the session on its conversation and reports nothing applied", async () => {
    const conversation = createConversation([
      { assistantMessageId: "assistant-1" },
      { assistantMessageId: "assistant-2" },
    ]);
    const rewindSdk = new FakeClaudeSdk();
    rewindSdk.forkError = new Error("transcript is locked");
    const session = await createSession(conversation, rewindSdk);

    try {
      await runTurns(session, 2);
      const rewind = session.revertConversation?.({ messageId: conversation.userMessageIds[1] });
      await expect(rewind).rejects.toBeInstanceOf(RewindNotAppliedError);
      await expect(rewind).rejects.toThrow("transcript is locked");
      expect((await session.getRuntimeInfo()).sessionId).toBe(SESSION_ID);
    } finally {
      await session.close();
    }
  });

  test("an unknown target is reported as not applied", async () => {
    const conversation = createConversation([{ assistantMessageId: "assistant-1" }]);
    const session = await createSession(conversation, new FakeClaudeSdk());

    try {
      await runTurns(session, 1);
      await expect(session.revertConversation?.({ messageId: "unknown" })).rejects.toBeInstanceOf(
        RewindNotAppliedError,
      );
    } finally {
      await session.close();
    }
  });
});

describe("Claude rewind after a turn whose last assistant message came from a subagent", () => {
  test("forks at the turn's own reply, not at the subagent message", async () => {
    const conversation = createConversation([
      { assistantMessageId: "assistant-1", subagentMessageId: "subagent-1" },
      { assistantMessageId: "assistant-2" },
    ]);
    const rewindSdk = new FakeClaudeSdk();
    const session = await createSession(conversation, rewindSdk);

    try {
      await runTurns(session, 2);
      await session.revertConversation?.({ messageId: conversation.userMessageIds[1] });
    } finally {
      await session.close();
    }

    expect(rewindSdk.recordedForks).toEqual([{ upToMessageId: "assistant-1" }]);
  });
});

describe("Claude rewind to a message steered into a running turn", () => {
  test("forks at the entry Claude read the message after", async () => {
    const configDir = createTempDirSync("claude-rewind-steer-", { cleanup: "manual" });
    const previousConfigDir = process.env.CLAUDE_CONFIG_DIR;
    process.env.CLAUDE_CONFIG_DIR = configDir;
    const conversation = createConversation([{ assistantMessageId: "assistant-1" }]);
    const rewindSdk = new FakeClaudeSdk();
    const session = await createSession(conversation, rewindSdk);

    try {
      await runTurns(session, 1);
      // A steered message opens no turn: Claude Code records it as a queued_command attachment
      // under the uuid Amble minted for it, hung off the entry it was read after.
      const projectDir = await claudeProjectDir(process.cwd(), { configDir });
      mkdirSync(projectDir, { recursive: true });
      const entries = [
        { type: "user", uuid: conversation.userMessageIds[0], parentUuid: null },
        { type: "assistant", uuid: "assistant-1", parentUuid: conversation.userMessageIds[0] },
        { type: "user", uuid: "tool-result-1", parentUuid: "assistant-1" },
        {
          type: "attachment",
          uuid: "queued-command-1",
          parentUuid: "tool-result-1",
          attachment: { type: "queued_command", source_uuid: "steered-message-1" },
        },
      ];
      writeFileSync(
        path.join(projectDir, `${SESSION_ID}.jsonl`),
        entries.map((entry) => `${JSON.stringify(entry)}\n`).join(""),
      );

      await session.revertConversation?.({ messageId: "steered-message-1" });
    } finally {
      await session.close();
      if (previousConfigDir === undefined) {
        delete process.env.CLAUDE_CONFIG_DIR;
      } else {
        process.env.CLAUDE_CONFIG_DIR = previousConfigDir;
      }
      removeTempDirSync(configDir);
    }

    expect(rewindSdk.recordedForks).toEqual([{ upToMessageId: "tool-result-1" }]);
  });
});

test("native Claude preview uses only dryRun metadata and host-observed bytes without starting inspection transport", async () => {
  const root = await createTempDir("amble-native-rewind-");
  execFileSync("git", ["init", "-q", root]);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root });
  git("config", "core.autocrlf", "false");
  await writeFile(path.join(root, "file.txt"), "BASE\n");
  git("add", ".");
  git("-c", "user.name=Fixture", "-c", "user.email=fixture@invalid", "commit", "-qm", "base");
  const conversation = createConversation(
    [{ assistantMessageId: "assistant-1" }],
    async (options) => {
      const input = {
        tool_name: "Write",
        tool_use_id: "t1",
        tool_input: { file_path: path.join(root, "file.txt"), content: "AGENT\n" },
        session_id: SESSION_ID,
        cwd: root,
        transcript_path: "fixture",
      };
      for (const matcher of options.hooks?.PreToolUse ?? [])
        for (const hook of matcher.hooks)
          await hook({ ...input, hook_event_name: "PreToolUse" }, "t1", {
            signal: new AbortController().signal,
          });
      await writeFile(path.join(root, "file.txt"), "AGENT\n");
      for (const matcher of options.hooks?.PostToolUse ?? [])
        for (const hook of matcher.hooks)
          await hook({ ...input, hook_event_name: "PostToolUse", tool_response: {} }, "t1", {
            signal: new AbortController().signal,
          });
    },
  );
  const session = await createSession(conversation, new FakeClaudeSdk(), root);
  const checkpointHome = await createTempDir("amble-rewind-store-");
  try {
    await expect(session.previewRewindFiles?.({ messageId: "retained" })).rejects.toThrow(
      "REWIND_PREVIEW_UNAVAILABLE",
    );
    expect(conversation.queryFactory).not.toHaveBeenCalled();
    await runTurns(session, 1);
    const query = conversation.queryFactory.mock.results[0]!.value;
    query.rewindFiles.mockResolvedValue({
      canRewind: true,
      filesChanged: [path.join(root, "file.txt")],
      insertions: 1,
      deletions: 1,
    });
    const count = conversation.queryFactory.mock.calls.length;
    expect(
      await session.previewRewindFiles?.({ messageId: conversation.userMessageIds[0]! }),
    ).toMatchObject({
      files: [{ path: "file.txt", current: "AGENT\n", target: "BASE\n" }],
      insertions: 1,
    });
    expect(query.rewindFiles).toHaveBeenCalledExactlyOnceWith(conversation.userMessageIds[0], {
      dryRun: true,
    });
    expect(conversation.queryFactory).toHaveBeenCalledTimes(count);
    await expect(
      session.revertFiles?.({ messageId: conversation.userMessageIds[0]! }),
    ).rejects.toThrow("REWIND_REVIEW_REQUIRED");
    // Qualify the actual native adapter port, manager lock/review, and filesystem writer together.
    const client: AgentClient = {
      provider: "claude",
      capabilities: session.capabilities,
      createSession: async () => session,
      resumeSession: async () => session,
      fetchCatalog: async () => ({ models: [], modes: [] }),
      isAvailable: async () => true,
    };
    const manager = new AgentManager({ clients: { claude: client }, logger: createTestLogger() });
    const managed = await manager.createAgent({ provider: "claude", cwd: root }, undefined, {
      workspaceId: "workspace",
    });
    const actor = {};
    const authorize = async () => true;
    query.rewindFiles.mockClear();
    const reviewed = await manager.previewRewind(
      managed.id,
      conversation.userMessageIds[0]!,
      "files",
      actor,
      authorize,
    );
    await manager.rewind(managed.id, conversation.userMessageIds[0]!, "files", {
      actor,
      reviewToken: reviewed.reviewToken,
      authorize,
      write: async (file, cwd) => {
        const result = await new FileCheckpoints(checkpointHome).write({
          root: cwd,
          relativePath: file.path,
          content: file.target,
          expectedRevision: file.revision,
          expectedModifiedAt: "",
          authorizeWrite: authorize,
        });
        expect(result.status).toBe("written");
      },
    });
    expect(query.rewindFiles).toHaveBeenCalledExactlyOnceWith(conversation.userMessageIds[0], {
      dryRun: true,
    });
    expect(conversation.queryFactory).toHaveBeenCalledTimes(count);
  } finally {
    await session.close();
    await removeTempDir(root);
    await removeTempDir(checkpointHome);
  }
});
