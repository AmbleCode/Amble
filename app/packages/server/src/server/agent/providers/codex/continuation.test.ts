import { mkdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { codexCliIdentity, codexHomeKey, createCodexContinuationResolver } from "./continuation.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});
const threadId = "12345678-1234-1234-1234-123456789abc";
async function fixture(archived = false) {
  const root = await createTempDir("amble-codex-continuation-", { cleanup: "manual" });
  roots.push(root);
  const home = path.join(root, "cli-account-12345678-1234-1234-1234-123456789abc");
  const cwd = path.join(root, "project");
  const directory = path.join(
    home,
    archived ? "archived_sessions" : "sessions",
    "2026",
    "09",
    "30",
  );
  await mkdir(cwd, { recursive: true });
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, `rollout-2026-${threadId}.jsonl`);
  await writeFile(
    file,
    JSON.stringify({ type: "session_meta", payload: { id: threadId, cwd } }) + "\n",
  );
  return { root, home, cwd, file, input: { homeKey: codexHomeKey(home), threadId, cwd } };
}
test.each([false, true])(
  "resolves only the exact native conversation/project, including retained managed homes (archived: %s)",
  async (archived) => {
    const f = await fixture(archived);
    const resolve = createCodexContinuationResolver(() => [], f.root);
    expect(await resolve(f.input)).toEqual({ path: await realpath(f.file), home: f.home });
    const other = path.join(f.root, "other");
    await mkdir(other);
    await expect(resolve({ ...f.input, cwd: other })).rejects.toThrow("CONTINUATION_UNAVAILABLE");
    await expect(createCodexContinuationResolver(() => [])(f.input)).rejects.toThrow(
      "CONTINUATION_UNAVAILABLE",
    );
    await expect(resolve({ ...f.input, threadId: "../outside" })).rejects.toThrow(
      "CONTINUATION_UNAVAILABLE",
    );
    await writeFile(
      f.file,
      JSON.stringify({ type: "session_meta", payload: { id: "different-thread", cwd: f.cwd } }),
    );
    await expect(resolve(f.input)).rejects.toThrow("CONTINUATION_UNAVAILABLE");
  },
);
test("ignores linked rollout files and directories outside the native session roots", async () => {
  const f = await fixture();
  await rm(f.file);
  const outside = path.join(f.root, "outside");
  await mkdir(outside);
  const file = path.join(outside, `rollout-${threadId}.jsonl`);
  await writeFile(
    file,
    JSON.stringify({ type: "session_meta", payload: { id: threadId, cwd: f.cwd } }),
  );
  await symlink(
    outside,
    path.join(f.home, "sessions", "linked"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await expect(createCodexContinuationResolver(() => [f.home])(f.input)).rejects.toThrow(
    "CONTINUATION_UNAVAILABLE",
  );
});
test("CLI metadata identifies homes without exposing paths and excludes every explicit API route", () => {
  const identity = codexCliIdentity({ CODEX_HOME: path.join(tmpdir(), "work") });
  expect(identity).toMatchObject({
    cliAccountSource: "codex",
    cliAccountKey: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  for (const key of ["OPENAI_API_KEY", "CODEX_API_KEY", "CODEX_ACCESS_TOKEN", "OPENAI_BASE_URL"])
    expect(codexCliIdentity({ [key]: "explicit" })).toBeUndefined();
});
