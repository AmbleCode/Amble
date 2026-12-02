import { mkdtemp, mkdir, writeFile, readFile, rename, link, symlink, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { promises as fs } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { FileCheckpoints } from "../../../server/file-explorer/checkpoints.js";
import { RewindFilesystem } from "./filesystem.js";
import { reviewedRewindWriteAuthorization, reviewedRewindFailure } from "./write-authorization.js";

const roots: string[] = [];
it("publishes safe restore recovery for gateway/provider failures without source or private details", () => {
  const secret = "Bearer validation-private-error; C:/outside/private/file.txt";
  expect(reviewedRewindFailure(new Error(secret))).toMatch(/^REWIND_APPLY_FAILED:/);
  expect(reviewedRewindFailure(new Error("REWIND_STALE_REVIEW: " + secret))).toMatch(
    /^REWIND_STALE_REVIEW:/,
  );
  expect(reviewedRewindFailure(new Error("REWIND_STALE_REVIEW: " + secret))).not.toContain(secret);
});
afterEach(async () => {
  vi.restoreAllMocks();
  for (const root of roots.splice(0)) {
    if (
      path.dirname(root) !== os.tmpdir() ||
      !path.basename(root).startsWith("amble-rewind-write-")
    )
      throw new Error("Unexpected test cleanup path");
    await rm(root, { recursive: true, force: true });
  }
});

it("denies authority revoked during the gateway's final asynchronous stat", async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "amble-rewind-write-"));
  roots.push(temp);
  const root = path.join(temp, "project");
  await mkdir(root);
  const target = path.join(root, "sample.txt");
  await writeFile(target, "AGENT\n");
  const current = await new RewindFilesystem(root).read("sample.txt");
  const file = {
    path: "sample.txt",
    current: current.text,
    target: "BASE\n",
    revision: current.revision,
  };
  let allowed = true;
  let authorizations = 0;
  const permit = Object.assign(
    async () => {
      authorizations++;
      return allowed;
    },
    { current: () => allowed },
  );
  const realStat = fs.stat;
  vi.spyOn(fs, "stat").mockImplementation(async (...args: Parameters<typeof fs.stat>) => {
    const result = await realStat(...args);
    if (String(args[0]) === target && authorizations === 4) allowed = false;
    return result;
  });
  const result = await new FileCheckpoints(path.join(temp, "home")).write({
    root,
    relativePath: file.path,
    content: file.target,
    expectedRevision: file.revision,
    expectedModifiedAt: "",
    authorizeWrite: reviewedRewindWriteAuthorization(root, file, permit),
  });
  expect(allowed).toBe(false);
  expect(result.status).toBe("error");
  expect(await readFile(target, "utf8")).toBe("AGENT\n");
});

it.each(["hard-link", "linked-parent"] as const)(
  "refuses %s introduced at the actual gateway's final authorization wait",
  async (change) => {
    const temp = await mkdtemp(path.join(os.tmpdir(), "amble-rewind-write-"));
    roots.push(temp);
    const root = path.join(temp, "project");
    await mkdir(path.join(root, "src"), { recursive: true });
    const target = path.join(root, "src", "sample.txt");
    await writeFile(target, "AGENT\n");
    const file = {
      path: "src/sample.txt",
      current: "AGENT\n",
      target: "BASE\n",
      ...(await new RewindFilesystem(root).read("src/sample.txt")),
    };
    let calls = 0;
    const authorize = reviewedRewindWriteAuthorization(root, file, async () => {
      if (++calls === 4) {
        if (change === "hard-link") await link(target, path.join(root, "other.txt"));
        else {
          await rename(path.join(root, "src"), path.join(root, "moved"));
          await symlink(path.join(root, "moved"), path.join(root, "src"), "junction");
        }
      }
      return true;
    });
    const result = await new FileCheckpoints(path.join(temp, "home")).write({
      root,
      relativePath: file.path,
      content: file.target,
      expectedRevision: file.revision,
      expectedModifiedAt: "",
      authorizeWrite: authorize,
    });
    expect(calls).toBe(4);
    expect(result.status).toBe("error");
    expect(await readFile(target, "utf8")).toBe("AGENT\n");
  },
);
