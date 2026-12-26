import { createHash, randomUUID } from "node:crypto";
import { mkdir, realpath, rm, writeFile, readFile, symlink } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import {
  geminiHomeKey,
  geminiCliIdentity,
  isGeminiCommand,
  transferGeminiHistory,
} from "./accounts.js";
import { GeminiACPAgentClient } from "./agent.js";
import { GenericACPAgentClient } from "../generic-acp-agent.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import type { AgentSession, AgentPersistenceHandle } from "../../agent-sdk-types.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
const roots: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const root of roots.splice(0)) await removeTempDir(root);
});
async function fixture() {
  const root = await realpath(await createTempDir("amble-gemini-", { cleanup: "manual" }));
  roots.push(root);
  const cwd = path.join(root, "project");
  await mkdir(cwd);
  const source = path.join(root, "source"),
    selected = path.join(root, "selected");
  const projectHash = createHash("sha256").update(cwd).digest("hex");
  async function history(home: string, id: string, message: boolean) {
    const chats = path.join(home, ".gemini/tmp/project-slug/chats");
    await mkdir(chats, { recursive: true });
    await writeFile(
      path.join(home, ".gemini/projects.json"),
      JSON.stringify({ projects: { [cwd]: "project-slug" } }),
    );
    const filename = path.join(chats, `session-2026-10-02T00-00-${id.slice(0, 8)}.jsonl`);
    await writeFile(
      filename,
      JSON.stringify({
        sessionId: id,
        projectHash,
        startTime: "2026-10-02T00:00:00Z",
        lastUpdated: "2026-10-02T00:00:00Z",
        kind: "main",
      }) +
        "\n" +
        (message
          ? JSON.stringify({
              id: "original-user",
              type: "user",
              content: [{ text: "Keep the exact original requirements." }],
            }) +
            "\n" +
            JSON.stringify({
              id: "original-tool",
              type: "gemini",
              toolCalls: [{ id: "tool-1", result: [{ text: "Tests already passed." }] }],
            }) +
            "\n"
          : ""),
    );
    return filename;
  }
  const sourceId = randomUUID(),
    targetId = randomUUID();
  const sourceFile = await history(source, sourceId, true),
    targetFile = await history(selected, targetId, false);
  const input = {
    knownHomes: [source, selected],
    sourceKey: geminiHomeKey(source),
    sourceId,
    selectedHome: selected,
    targetId,
    cwd,
  };
  return {
    root,
    cwd,
    source,
    selected,
    sourceId,
    targetId,
    sourceFile,
    targetFile,
    history,
    input,
  };
}
test("Gemini native history transfers exact messages/tools into a fresh target without copying authentication", async () => {
  const f = await fixture();
  const original = await readFile(f.sourceFile, "utf8");
  await writeFile(path.join(f.source, ".gemini/oauth_creds.json"), "private credential fixture");
  await transferGeminiHistory(f.input);
  const transferred = await readFile(f.targetFile, "utf8");
  expect(transferred).toContain("Keep the exact original requirements.");
  expect(transferred).toContain("Tests already passed.");
  expect(JSON.parse(transferred.split("\n")[0]!).sessionId).toBe(f.targetId);
  expect(await readFile(f.sourceFile, "utf8")).toBe(original);
  await expect(readFile(path.join(f.selected, ".gemini/oauth_creds.json"))).rejects.toThrow();
  // A later switch starts from the selected native transcript, including new work.
  await writeFile(
    f.targetFile,
    transferred +
      JSON.stringify({
        id: "later-user",
        type: "user",
        content: [{ text: "Later work survives." }],
      }) +
      "\n",
  );
  const returnId = randomUUID();
  const returnFile = await f.history(f.source, returnId, false);
  await transferGeminiHistory({
    ...f.input,
    sourceKey: geminiHomeKey(f.selected),
    sourceId: f.targetId,
    selectedHome: f.source,
    targetId: returnId,
  });
  expect(await readFile(returnFile, "utf8")).toContain("Later work survives.");
});
test("Gemini transfers history above 32 MiB intact", async () => {
  const f = await fixture();
  const original = await readFile(f.sourceFile, "utf8");
  const text = "x".repeat(32 * 1024 * 1024 + 1);
  const content =
    original + JSON.stringify({ id: "large-user", type: "user", content: [{ text }] }) + "\n";
  await writeFile(f.sourceFile, content);
  await transferGeminiHistory(f.input);
  const rows = (await readFile(f.targetFile, "utf8"))
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(rows.at(-1)).toEqual({ id: "large-user", type: "user", content: [{ text }] });
  expect(rows[0].sessionId).toBe(f.targetId);
  expect(await readFile(f.sourceFile, "utf8")).toBe(content);
});

test.each(["unknown-home", "wrong-project", "malformed", "target-has-work", "escaped-file"])(
  "Gemini continuation fails closed for %s and leaves the target intact",
  async (condition) => {
    const f = await fixture();
    const before = await readFile(f.targetFile, "utf8");
    let input = f.input;
    if (condition === "unknown-home") input = { ...input, sourceKey: "a".repeat(64) };
    if (condition === "wrong-project")
      await writeFile(
        f.sourceFile,
        JSON.stringify({ sessionId: f.sourceId, projectHash: "b".repeat(64) }) + "\n",
      );
    if (condition === "malformed") await writeFile(f.sourceFile, "broken native history\n");
    if (condition === "target-has-work")
      await writeFile(
        f.targetFile,
        before +
          JSON.stringify({ id: "existing-work", type: "user", content: "Retain this." }) +
          "\n",
      );
    if (condition === "escaped-file") {
      const external = path.join(f.root, "outside.jsonl");
      await writeFile(external, await readFile(f.sourceFile));
      await rm(f.sourceFile);
      await symlink(external, f.sourceFile);
    }
    const expectedTarget = await readFile(f.targetFile, "utf8");
    await expect(transferGeminiHistory(input)).rejects.toThrow(
      "GEMINI_ACCOUNT_CONTINUATION_UNAVAILABLE",
    );
    expect(await readFile(f.targetFile, "utf8")).toBe(expectedTarget);
  },
);
test("Gemini identity is native-only and command detection cannot opt arbitrary ACP scripts into account switching", () => {
  expect(isGeminiCommand(["gemini", "--acp"])).toBe(true);
  expect(isGeminiCommand(["npx", "-y", "@google/gemini-cli@0.41.1", "--acp"])).toBe(true);
  for (const command of [
    ["other", "--acp"],
    ["npx", "-y", "untrusted-gemini", "--acp"],
    ["gemini", "--acp", "--yolo"],
  ])
    expect(isGeminiCommand(command)).toBe(false);
  const env = { GEMINI_CLI_HOME: "/native/selected" };
  expect(geminiCliIdentity(env)?.cliAccountSource).toBe("gemini");
  for (const key of [
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "GOOGLE_APPLICATION_CREDENTIALS",
    "GOOGLE_GENAI_USE_VERTEXAI",
    "GOOGLE_GEMINI_BASE_URL",
  ])
    expect(geminiCliIdentity({ ...env, [key]: "alternate" })).toBeUndefined();
});
test("Gemini adapter loads the new native context under the selected home without sending/replaying a prompt", async () => {
  const f = await fixture();
  const target: AgentPersistenceHandle = {
    provider: "acp",
    sessionId: f.targetId,
    metadata: { cwd: f.cwd },
  };
  const close = vi.fn(async () => {}),
    startTurn = vi.fn();
  const session = {
    describePersistence: () => target,
    close,
    startTurn,
  } as unknown as AgentSession;
  const create = vi
    .spyOn(GenericACPAgentClient.prototype, "createSession")
    .mockResolvedValue(session);
  const resume = vi
    .spyOn(GenericACPAgentClient.prototype, "resumeSession")
    .mockResolvedValue(session);
  const client = new GeminiACPAgentClient({
    logger: createTestLogger(),
    command: ["gemini", "--acp"],
    env: { GEMINI_CLI_HOME: f.selected },
    knownHomes: () => [f.source, f.selected],
  });
  const resumed = await client.resumeSession({
    provider: "acp",
    sessionId: f.sourceId,
    metadata: { cwd: f.cwd, geminiHomeKey: geminiHomeKey(f.source) },
  });
  expect(create).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
  expect(resume).toHaveBeenCalledWith(target, undefined, undefined, undefined);
  expect(resumed.describePersistence()?.metadata?.geminiHomeKey).toBe(geminiHomeKey(f.selected));
  expect(startTurn).not.toHaveBeenCalled();
});

test("Gemini legacy JSON transcripts retain metadata and messages when loaded by a JSONL runtime", async () => {
  const f = await fixture();
  const rows = (await readFile(f.sourceFile, "utf8"))
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  await rm(f.sourceFile);
  await writeFile(
    f.sourceFile.replace(/jsonl$/, "json"),
    JSON.stringify({ ...rows[0], summary: "Retained summary", messages: rows.slice(1) }),
  );
  await transferGeminiHistory(f.input);
  const content = await readFile(f.targetFile, "utf8");
  expect(content).toContain("Retained summary");
  expect(content).toContain("Tests already passed.");
  expect(JSON.parse(content.split("\n")[0]!).sessionId).toBe(f.targetId);
});

test("Gemini oversized history fails without truncating or replacing either native transcript", async () => {
  const f = await fixture();
  const target = await readFile(f.targetFile, "utf8");
  await writeFile(f.sourceFile, Buffer.alloc(32 * 1024 * 1024 + 1, "x"));
  await expect(transferGeminiHistory(f.input)).rejects.toThrow(
    "GEMINI_ACCOUNT_CONTINUATION_UNAVAILABLE",
  );
  expect(await readFile(f.targetFile, "utf8")).toBe(target);
});
