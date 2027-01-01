import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";
import { ClaudeRewindCoverage } from "./coverage.js";
import { RewindFilesystem } from "./filesystem.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDirSync(dir);
});

/** A throwaway repository with one committed file of each kind. */
function repository(files: Record<string, string | Buffer>): string {
  const root = createTempDirSync("amble-rewind-unverifiable-");
  dirs.push(root);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
  git("init");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");
  git("config", "commit.gpgsign", "false");
  for (const [name, content] of Object.entries(files))
    writeFileSync(path.join(root, name), content);
  git("add", "-A");
  git("commit", "-m", "start");
  return root;
}

describe("files a restore cannot check", () => {
  test("each is named with the reason", async () => {
    const root = repository({
      "main.py": "print(1)\n",
      "forgot-password.tsx": "export {};\n",
      "big.ts": "x".repeat(129 * 1024),
      "data.txt": Buffer.from([0, 1, 2, 0]),
    });
    const files = new RewindFilesystem(root);
    await expect(files.read("main.py")).rejects.toThrow(
      "REWIND_FILE_UNVERIFIABLE: Amble cannot check main.py: it does not read files with that type",
    );
    await expect(files.read("forgot-password.tsx")).rejects.toThrow(
      "Amble cannot check forgot-password.tsx",
    );
    await expect(files.read("big.ts")).rejects.toThrow("big.ts: it is larger than 128 KB");
    await expect(files.read("data.txt")).rejects.toThrow("data.txt: it is not a text file");
  });

  test("an agent edit to one is the reason the review gives", async () => {
    const root = repository({ "main.py": "print(1)\n" });
    const coverage = new ClaudeRewindCoverage(new RewindFilesystem(root));
    coverage.begin("message");
    await coverage.observe({
      hook_event_name: "PreToolUse",
      tool_name: "Write",
      tool_use_id: "edit",
      tool_input: { file_path: path.join(root, "main.py"), content: "print(2)\n" },
    });
    await expect(coverage.targets("message", ["main.py"])).rejects.toThrow(
      "Amble cannot check main.py",
    );
  });
});
