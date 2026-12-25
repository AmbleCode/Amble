import { execFileSync } from "node:child_process";
import { writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  DiffOpcode,
  type DiffFrame,
  type DiffReview,
} from "@getpaseo/protocol/binary-frames/index";
import { DiffSubscriptions } from "./index.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

describe("diff review frames", () => {
  let cwd: string;
  let subscriptions: DiffSubscriptions;
  const run = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

  beforeEach(async () => {
    cwd = await createTempDir("diff-review-", { cleanup: "manual" });
    subscriptions = new DiffSubscriptions({
      requestWorkingTreeWatch: async (root) => ({ repoRoot: root, unsubscribe() {} }),
    });
    run("init", "-b", "main");
    run("config", "user.email", "test@example.com");
    run("config", "user.name", "Test");
    await writeFile(join(cwd, "a.ts"), "one\n");
    run("add", ".");
    run("-c", "commit.gpgsign=false", "commit", "-m", "base");
  });
  afterEach(async () => {
    await subscriptions.close();
    await removeTempDir(cwd);
  });

  async function read(review: boolean | undefined, overrides: object = {}): Promise<DiffFrame[]> {
    const frames: DiffFrame[] = [];
    const subscription = await subscriptions.subscribe(
      {
        cwd,
        base: { kind: "rev", rev: "HEAD" },
        head: { kind: "worktree" },
        review,
        ...overrides,
      },
      async (frame) => {
        frames.push(frame);
      },
    );
    await subscription.start();
    await subscription.release();
    return frames;
  }
  const reviewOf = (frames: DiffFrame[]) =>
    frames.find((frame): frame is DiffReview => frame.opcode === DiffOpcode.Review);

  test("sends a Review frame before End only when the subscription asked for it", async () => {
    await writeFile(join(cwd, "a.ts"), "two\n");
    const frames = await read(true);
    const opcodes = frames.map((frame) => frame.opcode);
    expect(opcodes.indexOf(DiffOpcode.Review)).toBeGreaterThan(opcodes.indexOf(DiffOpcode.Bodies));
    expect(opcodes.indexOf(DiffOpcode.Review)).toBeLessThan(opcodes.indexOf(DiffOpcode.End));
    const review = reviewOf(frames)!;
    expect(review.branch).toBe("main");
    expect(review.snapshot).toMatch(/^[a-f0-9]{64}$/);
    expect(review.files.map((file) => file.path)).toEqual(["a.ts"]);
    expect(review.files[0]!.contentRevision).toMatch(/^[a-f0-9]{64}$/);
    expect(reviewOf(await read(undefined))).toBeUndefined();
  });

  test("identity is stable for equal content and changes with the diff", async () => {
    await writeFile(join(cwd, "a.ts"), "two\n");
    const first = reviewOf(await read(true))!;
    const again = reviewOf(await read(true))!;
    expect(again.snapshot).toBe(first.snapshot);
    await writeFile(join(cwd, "a.ts"), "three\n");
    const changed = reviewOf(await read(true))!;
    expect(changed.snapshot).not.toBe(first.snapshot);
    expect(changed.files[0]!.contentRevision).not.toBe(first.files[0]!.contentRevision);
  });

  test("qualifies untracked files and recovers after an oversized sibling is removed", async () => {
    await writeFile(join(cwd, "n.ts"), "const value = 1;\n");
    expect(reviewOf(await read(true))?.files.map((file) => file.path)).toEqual(["n.ts"]);
    await writeFile(join(cwd, "big.txt"), "x".repeat(1024 * 1024 + 1));
    expect(reviewOf(await read(true))).toBeUndefined();
  });

  test("withholds identity for unqualified comparisons", async () => {
    await writeFile(join(cwd, "a.ts"), "two\n");
    await writeFile(join(cwd, "bin.dat"), Buffer.from([0, 1, 2, 0, 3]));
    expect(reviewOf(await read(true))).toBeUndefined(); // a binary file is not "ok"
    await rm(join(cwd, "bin.dat"));
    expect(reviewOf(await read(true, { ignoreWhitespace: true }))).toBeUndefined();
    expect(reviewOf(await read(true, { mergeBase: true }))).toBeUndefined(); // "all" mode
  });
});
