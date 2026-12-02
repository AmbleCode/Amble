import { describe, expect, test, vi } from "vitest";
import {
  MAX_FILE_GIT_STATUS_ENTRIES,
  FileGitStatusSnapshotSchema,
} from "@getpaseo/protocol/file-git-status";
import type { GitCommandResult, RunGitCommand } from "../../../utils/run-git-command.js";
import { parseFileGitStatus, readFileGitStatus } from "./index.js";

const result = (stdout: string, extra: Partial<GitCommandResult> = {}): GitCommandResult => ({
  stdout,
  stderr: "",
  truncated: false,
  exitCode: 0,
  signal: null,
  ...extra,
});
const parse = (stdout: string, prefix = "") => parseFileGitStatus({ cwd: "/repo", prefix, stdout });

describe("Files Git metadata reader", () => {
  test("uses bounded fixed read-only argv and preserves spaces in the cwd prefix", async () => {
    const run = vi
      .fn<RunGitCommand>()
      .mockResolvedValueOnce(result("nested folder/\n"))
      .mockResolvedValueOnce(result(" M nested folder/file.ts\0"));
    const snapshot = await readFileGitStatus("/repo/nested folder", run);
    expect(snapshot.files.map((file) => file.path)).toEqual(["file.ts"]);
    expect(run.mock.calls.map(([args]) => args)).toEqual([
      ["rev-parse", "--show-prefix"],
      ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--", "."],
    ]);
    for (const [, options] of run.mock.calls) {
      expect(options.cwd).toBe("/repo/nested folder");
      expect(options.envOverlay).toMatchObject({ GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" });
      expect(options.maxOutputBytes).toBeLessThanOrEqual(512 * 1024);
    }
    expect(FileGitStatusSnapshotSchema.safeParse(snapshot).success).toBe(true);
  });

  test.each(["DD", "AU", "UD", "UA", "DU", "AA", "UU"])("marks %s as conflicted", (xy) => {
    expect(parse(`${xy} conflict.ts\0`).files[0]?.conflicted).toBe(true);
  });

  test("retains both staged and working codes, untracked and unusual literal filenames", () => {
    const snapshot = parse(
      "AM added.ts\0 D deleted.ts\0?? tab\tand\nユニコード.ts\0 M literal\\name.ts\0",
    );
    expect(snapshot.state).toBe("ready");
    expect(snapshot.files).toMatchObject([
      { path: "added.ts", indexStatus: "A", workingStatus: "M" },
      { path: "deleted.ts", workingStatus: "D" },
      { path: "tab\tand\nユニコード.ts", indexStatus: "?", workingStatus: "?" },
      { path: "literal\\name.ts", conflicted: false },
    ]);
    expect(snapshot.pathStyle).toBe("posix");
  });

  test("consumes rename/copy source records and omits outside-root rename sources", () => {
    const snapshot = parse(
      "R  sub/new.ts\0outside/old.ts\0 C sub/copy.ts\0sub/original.ts\0",
      "sub/",
    );
    expect(snapshot.files).toMatchObject([
      { path: "new.ts", indexStatus: "R" },
      { path: "copy.ts", originalPath: "original.ts", workingStatus: "C" },
    ]);
    expect(snapshot.files[0]).not.toHaveProperty("originalPath");
    expect(snapshot.state).toBe("ready");
  });

  test.each([
    " M ../escape.ts\0",
    " M /outside.ts\0",
    " M C:/outside.ts\0",
    " M sub/../../outside.ts\0",
  ])("never emits out-of-root metadata %j", (stdout) => {
    const snapshot = parse(stdout, "sub/");
    expect(snapshot.files).toEqual([]);
    expect(snapshot.state).toBe("limited");
  });

  test("does not prefix-match a sibling directory", () => {
    const snapshot = parse(" M sub-sibling/private.ts\0 M sub/allowed.ts\0", "sub/");
    expect(snapshot.files.map((file) => file.path)).toEqual(["allowed.ts"]);
    expect(snapshot.omitted).toBe(1);
    expect(snapshot.state).toBe("limited");
  });

  test("never presents malformed or incomplete output as clean", () => {
    for (const stdout of [" M file.ts", "broken\0", "R  new.ts\0", "ZZ file.ts\0"]) {
      expect(parse(stdout)).toMatchObject({ state: "unavailable", files: [], revision: null });
    }
    const truncated = parseFileGitStatus({
      cwd: "/repo",
      prefix: "",
      stdout: " M good.ts\0 M part",
      truncated: true,
    });
    expect(truncated).toMatchObject({ state: "limited", omitted: 1 });
    expect(truncated.files.map((file) => file.path)).toEqual(["good.ts"]);
  });

  test("caps entries without converting a partial inventory into clean", () => {
    const stdout = Array.from(
      { length: MAX_FILE_GIT_STATUS_ENTRIES + 3 },
      (_, index) => ` M file-${index}.ts\0`,
    ).join("");
    const snapshot = parse(stdout);
    expect(snapshot.state).toBe("limited");
    expect(snapshot.files.length).toBeLessThanOrEqual(MAX_FILE_GIT_STATUS_ENTRIES);
    expect(snapshot.omitted).toBeGreaterThanOrEqual(3);
    expect(Buffer.byteLength(JSON.stringify(snapshot))).toBeLessThanOrEqual(512 * 1024);
  });

  test("status identity changes for another dirty path but not capture time", () => {
    expect(parse(" M a.ts\0").revision).toBe(parse(" M a.ts\0").revision);
    expect(parse(" M a.ts\0").revision).not.toBe(parse(" M a.ts\0 M b.ts\0").revision);
  });

  test("distinguishes a non-repository from failed Git and sanitizes errors", async () => {
    const run = vi.fn<RunGitCommand>().mockResolvedValue(
      result("", {
        exitCode: 128,
        stderr: "fatal: not a git repository (or any of the parent directories): .git",
      }),
    );
    expect(await readFileGitStatus("/repo", run)).toMatchObject({ state: "not-git", files: [] });
    run.mockRejectedValue(new Error("credential source /outside/private"));
    const failed = await readFileGitStatus("/repo", run);
    expect(failed).toMatchObject({ state: "unavailable", code: "FILE_GIT_STATUS_UNAVAILABLE" });
    expect(JSON.stringify(failed)).not.toContain("credential");
    expect(JSON.stringify(failed)).not.toContain("/outside");
  });

  test("labels Windows path style while Git paths retain forward separators", async () => {
    const run = vi
      .fn<RunGitCommand>()
      .mockResolvedValueOnce(result("\n"))
      .mockResolvedValueOnce(result(" M src/file.ts\0"));
    expect(await readFileGitStatus("C:\\repo", run)).toMatchObject({
      pathStyle: "windows",
      files: [{ path: "src/file.ts" }],
    });
    expect(
      parseFileGitStatus({ cwd: "C:\\repo", prefix: "", stdout: " M ..\\secret.ts\0" }),
    ).toMatchObject({ state: "limited", files: [] });
  });
});
