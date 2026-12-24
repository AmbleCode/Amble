import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";

import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { ClaudeAgentClient } from "./agent.js";
import { claudeProjectDirSync } from "./project-dir.js";
import { SCRATCH_CWD_PREFIX, scratchTranscriptDir } from "./scratch-transcript.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const folders: string[] = [];

async function folder(prefix: string): Promise<string> {
  const created = await createTempDir(prefix, { cleanup: "manual" });
  folders.push(created);
  return created;
}

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(folders.splice(0).map((dir) => removeTempDir(dir)));
});

async function oneTimeSession() {
  const home = await folder("claude-home-");
  const cwd = await folder(SCRATCH_CWD_PREFIX);
  const client = new ClaudeAgentClient({
    logger: createTestLogger(),
    resolveBinary: async () => "claude",
  });
  const session = await client.createSession(
    { provider: "claude", cwd, internal: true, remoteInference: true },
    { env: { CLAUDE_CONFIG_DIR: home } },
    { persistSession: false },
  );
  const transcripts = claudeProjectDirSync(cwd, { configDir: home });
  await mkdir(transcripts, { recursive: true });
  await writeFile(path.join(transcripts, "session.jsonl"), "captured text\n");
  return { session, transcripts };
}

describe("one-time Claude transcripts", () => {
  test("closing removes the transcript even when no session id was seen", async () => {
    const { session, transcripts } = await oneTimeSession();
    await session.close();
    expect(existsSync(transcripts)).toBe(false);
  });

  test("the transcript is removed when closing the runtime fails", async () => {
    const { session, transcripts } = await oneTimeSession();
    vi.spyOn(
      session as unknown as { closeRuntime(): Promise<void> },
      "closeRuntime",
    ).mockRejectedValue(new Error("close failed"));
    await expect(session.close()).rejects.toThrow("close failed");
    expect(existsSync(transcripts)).toBe(false);
  });

  test("only a one-time folder directly inside the temp folder qualifies", () => {
    const home = path.join(os.tmpdir(), "home");
    expect(scratchTranscriptDir(process.cwd(), home)).toBeNull();
    expect(scratchTranscriptDir(os.tmpdir(), home)).toBeNull();
    expect(
      scratchTranscriptDir(path.join(os.homedir(), `${SCRATCH_CWD_PREFIX}mine`), home),
    ).toBeNull();
  });
});
