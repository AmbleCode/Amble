import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test, vi } from "vitest";
import { claudeHomeKey, checkedClaudeTranscript } from "./continuation.js";
import { claudeProjectDir } from "./project-dir.js";
import { ClaudeAgentClient } from "./agent.js";
import { createClaudeContinuationResolver } from "./continuation.js";
import type { ClaudeQueryFactory } from "./query.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import {
  createTempDir,
  removeTempDir,
} from "../../../../test-utils/temp-dir.js";

test("native SDK rewind forks in the original account home and rebinds cross-account history and query", async () => {
  const root = await createTempDir("amble-claude-fork-", { cleanup: "manual" });
  try {
    const cwd = path.join(root, "project"),
      home = path.join(root, "work"),
      selected = path.join(root, "personal");
    await Promise.all([mkdir(cwd), mkdir(home), mkdir(selected)]);
    const sessionId = randomUUID(),
      firstId = randomUUID(),
      assistantId = randomUUID(),
      secondId = randomUUID();
    const directory = await claudeProjectDir(cwd, { configDir: home });
    await mkdir(directory, { recursive: true });
    const filename = path.join(directory, `${sessionId}.jsonl`);
    const common = {
      sessionId,
      cwd,
      isSidechain: false,
      timestamp: new Date().toISOString(),
      version: "2.1.282",
    };
    await writeFile(
      filename,
      [
        {
          ...common,
          type: "user",
          parentUuid: null,
          uuid: firstId,
          message: { role: "user", content: "retain-original-marker" },
        },
        {
          ...common,
          type: "assistant",
          parentUuid: firstId,
          uuid: assistantId,
          message: {
            role: "assistant",
            id: "msg_fixture",
            content: [{ type: "text", text: "original answer" }],
          },
        },
        {
          ...common,
          type: "user",
          parentUuid: assistantId,
          uuid: secondId,
          message: { role: "user", content: "rewind-away-marker" },
        },
      ]
        .map((row) => JSON.stringify(row))
        .join("\n") + "\n"
    );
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
        } as unknown as ReturnType<ClaudeQueryFactory>)
    );
    const client = new ClaudeAgentClient({
      logger: createTestLogger(),
      runtimeSettings: { env: { CLAUDE_CONFIG_DIR: selected } },
      resolveContinuation: createClaudeContinuationResolver(() => [
        home,
        selected,
      ]),
      resolveBinary: async () => "fixture-claude",
      queryFactory,
    });
    const session = await client.resumeSession({
      provider: "claude",
      sessionId,
      metadata: { cwd, claudeHomeKey: claudeHomeKey(home) },
    });
    try {
      const ambientHome = process.env.CLAUDE_CONFIG_DIR;
      await session.revertConversation!({ messageId: secondId });
      expect(process.env.CLAUDE_CONFIG_DIR).toBe(ambientHome);
      expect(session.id).not.toBe(sessionId);
      const forkPath = checkedClaudeTranscript(home, session.id!, cwd);
      expect(forkPath).not.toBeNull();
      const fork = await readFile(forkPath!, "utf8");
      expect(fork).toContain("retain-original-marker");
      expect(fork).not.toContain("rewind-away-marker");
      expect(await readFile(filename, "utf8")).toContain("rewind-away-marker");
      expect(session.describePersistence()?.metadata?.claudeHomeKey).toBe(
        claudeHomeKey(home)
      );
      const history = [];
      for await (const event of session.streamHistory()) history.push(event);
      expect(JSON.stringify(history)).toContain("retain-original-marker");
      expect(JSON.stringify(history)).not.toContain("rewind-away-marker");
      expect(queryFactory).not.toHaveBeenCalled();
      await session.startTurn("explicit next message");
      await vi.waitFor(() => expect(queryFactory).toHaveBeenCalled());
      expect(queryFactory.mock.calls[0][0].options.resume).toBe(forkPath);
      expect(queryFactory.mock.calls[0][0].options.env?.CLAUDE_CONFIG_DIR).toBe(
        selected
      );
    } finally {
      await session.close();
    }
  } finally {
    await removeTempDir(root);
  }
});
