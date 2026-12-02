import { mkdir, mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { expect, test } from "vitest";
import { resolveProviderLaunch, checkProviderLaunchAvailable } from "../provider-launch-config.js";
import { spawnProcess } from "../../../utils/spawn.js";
import { claudeProjectDir } from "./claude/project-dir.js";
import { claudeHomeKey, createClaudeContinuationResolver } from "./claude/index.js";

// Native parser/writer acceptance with a local slash command; no login or model inference.
test("native Claude continues the exact origin transcript using another credential-free home", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-claude-offline-"));
  let child: ChildProcessWithoutNullStreams | undefined;
  try {
    const cwd = path.join(root, "project"),
      origin = path.join(root, "work"),
      selected = path.join(root, "personal");
    await Promise.all([mkdir(cwd), mkdir(origin), mkdir(selected)]);
    const sessionId = randomUUID(),
      messageId = randomUUID();
    const directory = await claudeProjectDir(cwd, { configDir: origin });
    await mkdir(directory, { recursive: true });
    const filename = path.join(directory, `${sessionId}.jsonl`);
    await writeFile(
      filename,
      JSON.stringify({
        type: "user",
        parentUuid: null,
        isSidechain: false,
        userType: "external",
        cwd,
        sessionId,
        version: "2.1.282",
        uuid: messageId,
        timestamp: new Date().toISOString(),
        message: { role: "user", content: "offline-original-marker" },
      }) + "\n",
    );
    const continuation = await createClaudeContinuationResolver(() => [origin])({
      homeKey: claudeHomeKey(origin),
      sessionId,
      cwd,
    });
    const launch = await resolveProviderLaunch({ defaultBinary: "claude" });
    const availability = await checkProviderLaunchAvailable(launch);
    if (!availability.available)
      throw new Error("Native Claude must be installed for this local acceptance test.");
    const baseEnv = Object.fromEntries(
      Object.entries(process.env).filter(([key]) =>
        ["PATH", "SYSTEMROOT", "WINDIR", "PATHEXT", "TEMP", "TMP", "COMSPEC"].includes(
          key.toUpperCase(),
        ),
      ),
    );
    child = spawnProcess(
      availability.resolvedPath ?? launch.command,
      [
        ...launch.args,
        "-p",
        "--resume",
        continuation.path,
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--verbose",
        "--settings",
        '{"apiKeyHelper":"","disableAllHooks":true}',
        "--setting-sources",
        "",
        "--tools",
        "",
      ],
      {
        cwd,
        stdio: ["pipe", "pipe", "pipe"],
        baseEnv,
        envOverlay: {
          HOME: root,
          USERPROFILE: root,
          CLAUDE_CONFIG_DIR: selected,
          ANTHROPIC_API_KEY: "offline-fixture",
          ANTHROPIC_BASE_URL: "http://127.0.0.1:1",
          CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
          DISABLE_AUTOUPDATER: "1",
        },
      },
    ) as ChildProcessWithoutNullStreams;
    let output = "",
      stderr = "";
    child.stdout.on("data", (data) => {
      output += data;
    });
    child.stderr.on("data", (data) => {
      stderr += data;
    });
    const completion = new Promise<number | null>((resolve, reject) => {
      child!.once("exit", resolve);
      child!.once("error", reject);
    });
    child.stdin.write(
      JSON.stringify({
        type: "control_request",
        request_id: "init",
        request: { subtype: "initialize" },
      }) + "\n",
    );
    child.stdin.end(
      JSON.stringify({
        type: "user",
        session_id: sessionId,
        message: { role: "user", content: "/help" },
      }) + "\n",
    );
    const timeout = setTimeout(() => child?.kill(), 15_000);
    let code: number | null;
    try {
      code = await completion;
    } finally {
      clearTimeout(timeout);
    }
    expect(code, stderr).toBe(0);
    const frames = output
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    expect(
      frames.find((frame) => frame.type === "system" && frame.subtype === "init"),
    ).toMatchObject({ session_id: sessionId });
    expect(frames.find((frame) => frame.type === "result")).toMatchObject({
      session_id: sessionId,
      total_cost_usd: 0,
      duration_api_ms: 0,
      num_turns: 0,
    });
    const records = (await readFile(filename, "utf8"))
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    expect(records[0]).toMatchObject({
      sessionId,
      uuid: messageId,
      message: { content: "offline-original-marker" },
    });
    expect(records.some((record) => record.parentUuid === messageId)).toBe(true);
    expect(
      frames.some(
        (frame) => frame.type === "assistant" && JSON.stringify(frame.message).includes("/help"),
      ),
    ).toBe(true);
    expect(
      (
        await createClaudeContinuationResolver(() => [origin])({
          homeKey: claudeHomeKey(origin),
          sessionId,
          cwd,
        })
      ).path,
    ).toBe(filename);
  } finally {
    child?.kill();
    await rm(root, { force: true, recursive: true, maxRetries: 20, retryDelay: 100 });
  }
}, 25_000);
