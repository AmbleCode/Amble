import { mkdir, writeFile, rm, symlink, realpath } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import {
  createClaudeContinuationResolver,
  claudeHomeKey,
  claudeCliIdentity,
} from "./continuation.js";
import { claudeProjectDir } from "./project-dir.js";
import { ClaudeAgentClient } from "./agent.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import type { ClaudeQueryFactory } from "./query.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});
async function fixture() {
  const root = await realpath(
    await createTempDir("amble-claude-continuation-", { cleanup: "manual" }),
  );
  roots.push(root);
  const home = path.join(root, "work"),
    selected = path.join(root, "personal"),
    cwd = path.join(root, "project");
  await Promise.all([mkdir(home), mkdir(selected), mkdir(cwd)]);
  const sessionId = randomUUID();
  const directory = await claudeProjectDir(cwd, { configDir: home });
  await mkdir(directory, { recursive: true });
  const filename = path.join(directory, `${sessionId}.jsonl`);
  const record = {
    type: "user",
    uuid: randomUUID(),
    parentUuid: null,
    sessionId,
    cwd,
    message: { role: "user", content: "exact original marker" },
  };
  await writeFile(filename, JSON.stringify(record) + "\n");
  return {
    root,
    home,
    selected,
    cwd,
    sessionId,
    filename,
    record,
    resolve: createClaudeContinuationResolver(() => [home, selected]),
  };
}
test("Claude continuation requires known home, exact native session and approved project", async () => {
  const f = await fixture();
  const input = { homeKey: claudeHomeKey(f.home), sessionId: f.sessionId, cwd: f.cwd };
  expect(await f.resolve(input)).toEqual({ home: f.home, path: f.filename });
  await expect(f.resolve({ ...input, homeKey: "f".repeat(64) })).rejects.toThrow(
    "CLAUDE_ACCOUNT_CONTINUATION_UNAVAILABLE",
  );
  await expect(f.resolve({ ...input, sessionId: "../../outside" })).rejects.toThrow(
    "CLAUDE_ACCOUNT_CONTINUATION_UNAVAILABLE",
  );
  await writeFile(f.filename, JSON.stringify({ ...f.record, cwd: f.selected }) + "\n");
  await expect(f.resolve(input)).rejects.toThrow("CLAUDE_ACCOUNT_CONTINUATION_UNAVAILABLE");
});
test("Claude continuation refuses transcript links escaping the approved project directory", async () => {
  const f = await fixture();
  const external = path.join(f.root, "external.jsonl");
  await writeFile(external, JSON.stringify(f.record) + "\n");
  await rm(f.filename);
  // A directory junction is available without elevated Windows symlink privileges.
  const projects = path.dirname(f.filename);
  await rm(projects, { recursive: true });
  const externalDir = path.join(f.root, "outside");
  await mkdir(externalDir);
  await writeFile(path.join(externalDir, `${f.sessionId}.jsonl`), JSON.stringify(f.record) + "\n");
  await symlink(externalDir, projects, process.platform === "win32" ? "junction" : "dir");
  await expect(
    f.resolve({ homeKey: claudeHomeKey(f.home), sessionId: f.sessionId, cwd: f.cwd }),
  ).rejects.toThrow("CLAUDE_ACCOUNT_CONTINUATION_UNAVAILABLE");
});
test("isolated Claude homes qualify; inherited API, token and cloud endpoints do not", () => {
  const env = { CLAUDE_CONFIG_DIR: path.join(tmpdir(), "claude-work") };
  expect(claudeCliIdentity(env)).toEqual({
    cliAccountSource: "claude",
    cliAccountKey: claudeHomeKey(env.CLAUDE_CONFIG_DIR),
  });
  for (const name of [
    "ANTHROPIC_API_KEY",
    "CLAUDE_CODE_OAUTH_TOKEN",
    "ANTHROPIC_AUTH_TOKEN",
    "ANTHROPIC_BASE_URL",
    "CLAUDE_CODE_USE_VERTEX",
    "CLAUDE_CODE_USE_BEDROCK",
    "CLAUDE_CODE_USE_FOUNDRY",
    "CLAUDE_CODE_OAUTH_TOKEN_FD",
  ])
    expect(claudeCliIdentity({ ...env, [name]: "fixture" })).toBeUndefined();
});
test("Claude adapter restores exact history and binds the next native query to the checked transcript without replay", async () => {
  const f = await fixture();
  const queryFactory = vi.fn<ClaudeQueryFactory>(
    () =>
      ({
        close: vi.fn(),
        // A live process keeps its stream open; one that ends at once is a failed start.
        next: () => new Promise<never>(() => {}),
        [Symbol.asyncIterator]() {
          return this;
        },
        return: vi.fn(async () => undefined),
      }) as unknown as ReturnType<ClaudeQueryFactory>,
  );
  const client = new ClaudeAgentClient({
    logger: createTestLogger(),
    resolveContinuation: f.resolve,
    runtimeSettings: { env: { CLAUDE_CONFIG_DIR: f.selected } },
    resolveBinary: async () => "fixture-claude",
    queryFactory,
  });
  const session = await client.resumeSession({
    provider: "claude",
    sessionId: f.sessionId,
    nativeHandle: f.sessionId,
    metadata: { cwd: f.cwd, claudeHomeKey: claudeHomeKey(f.home) },
  });
  const sessionLogger = (session as unknown as { logger: ReturnType<typeof createTestLogger> })
    .logger;
  const stderrLog = vi.spyOn(sessionLogger, "error");
  try {
    expect(session.id).toBe(f.sessionId);
    expect(session.describePersistence()?.metadata?.claudeHomeKey).toBe(claudeHomeKey(f.home));
    expect(queryFactory).not.toHaveBeenCalled();
    const history = [];
    for await (const event of session.streamHistory()) history.push(event);
    expect(JSON.stringify(history)).toContain("exact original marker");
    await session.startTurn("explicit next user message");
    await vi.waitFor(() => expect(queryFactory).toHaveBeenCalled());
    expect(vi.mocked(queryFactory).mock.calls[0][0].options.resume).toBe(f.filename);
    expect(vi.mocked(queryFactory).mock.calls[0][0].options.env?.CLAUDE_CONFIG_DIR).toBe(
      f.selected,
    );
    vi.mocked(queryFactory).mock.calls[0][0].options.stderr?.(`private native path ${f.filename}`);
    expect(stderrLog).toHaveBeenCalledWith(
      { stderr: "CLAUDE_ACCOUNT_CONTINUATION_UNAVAILABLE" },
      "Claude Agent SDK stderr",
    );
    expect(JSON.stringify(stderrLog.mock.calls)).not.toContain(f.root);
    const destinationDir = await claudeProjectDir(f.cwd, { configDir: f.selected });
    await mkdir(destinationDir, { recursive: true });
    await writeFile(
      path.join(destinationDir, `${f.sessionId}.jsonl`),
      JSON.stringify(f.record) + "\n",
    );
    // An unrelated destination copy cannot supersede the native origin writer.
    expect(session.describePersistence()?.metadata?.claudeHomeKey).toBe(claudeHomeKey(f.home));
  } finally {
    await session.close();
  }
});
test("cross-account native failures preserve recovery and never expose transcript paths or stderr", async () => {
  const f = await fixture();
  const client = new ClaudeAgentClient({
    logger: createTestLogger(),
    resolveContinuation: f.resolve,
    runtimeSettings: { env: { CLAUDE_CONFIG_DIR: f.selected } },
    resolveBinary: async () => "fixture-claude",
  });
  const session = await client.resumeSession({
    provider: "claude",
    sessionId: f.sessionId,
    metadata: { cwd: f.cwd, claudeHomeKey: claudeHomeKey(f.home) },
  });
  const internal = session as unknown as {
    logger: ReturnType<typeof createTestLogger>;
    captureStderr(text: string): void;
    buildTurnFailedEvent(text: string): { error: string; diagnostic?: string };
    handleMissingResumedConversation(message: unknown, query: unknown): Promise<boolean>;
  };
  const missingLog = vi.spyOn(internal.logger, "warn");
  try {
    internal.captureStderr(`sensitive native path ${f.filename}`);
    const failure = internal.buildTurnFailedEvent(
      `No conversation found with session ID: ${f.filename}`,
    );
    expect(failure.error).toContain("CLAUDE_ACCOUNT_CONTINUATION_UNAVAILABLE");
    expect(failure.diagnostic).toBeUndefined();
    expect(JSON.stringify(failure)).not.toContain(f.root);
    expect(internal.buildTurnFailedEvent(`429 rate limit ${f.filename}`).error).toContain(
      "rate limit",
    );
    expect(internal.buildTurnFailedEvent(`usage limit ${f.filename}`).error).toContain(
      "usage limit",
    );
    expect(
      internal.buildTurnFailedEvent(`401 authentication failed ${f.filename}`).error,
    ).toContain("authentication failed");
    expect(internal.buildTurnFailedEvent(`API key not valid. ${f.filename}`).error).toContain(
      "authentication failed",
    );
    const handle = session.describePersistence();
    const handled = await internal.handleMissingResumedConversation(
      {
        type: "result",
        subtype: "error_during_execution",
        errors: [`No conversation found with session ID: ${f.filename}`],
      },
      { return: async () => undefined },
    );
    expect(handled).toBe(true);
    expect(missingLog).toHaveBeenCalledWith(
      { error: "CLAUDE_ACCOUNT_CONTINUATION_UNAVAILABLE" },
      "Claude resumed session no longer exists",
    );
    expect(JSON.stringify(missingLog.mock.calls)).not.toContain(f.root);
    expect(session.describePersistence()).toEqual(handle);
    const history = [];
    for await (const event of session.streamHistory()) history.push(event);
    expect(JSON.stringify(history)).toContain("exact original marker");
  } finally {
    await session.close();
  }
});
