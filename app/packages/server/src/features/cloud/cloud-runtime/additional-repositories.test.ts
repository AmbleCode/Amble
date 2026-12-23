import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  additionalRepositoriesRoot,
  cloneAdditionalRepositories,
  planAdditionalRepositories,
} from "./additional-repositories.js";
import { createTempDir } from "../../../test-utils/temp-dir.js";

const root = path.join(os.tmpdir(), "ws", "project");

describe("additional cloud repositories", () => {
  it("plans directories beside the primary checkout", () => {
    const plan = planAdditionalRepositories(root, [
      { url: "https://github.com/acme/api", ref: "main", directory: "api" },
    ]);
    expect(plan).toEqual([
      {
        url: "https://github.com/acme/api",
        ref: "main",
        target: path.join(additionalRepositoriesRoot(root), "api"),
      },
    ]);
  });

  it("rejects unsupported hosts, duplicate directories and traversal", () => {
    expect(() =>
      planAdditionalRepositories(root, [{ url: "https://example.com/a/b", directory: "b" }]),
    ).toThrow("CLOUD_RUNTIME_REPOSITORY_UNSUPPORTED");
    expect(() =>
      planAdditionalRepositories(root, [
        { url: "https://github.com/a/b", directory: "x" },
        { url: "https://github.com/a/c", directory: "X" },
      ]),
    ).toThrow("CLOUD_RUNTIME_REPOSITORY_UNSUPPORTED");
    expect(() =>
      planAdditionalRepositories(root, [{ url: "https://github.com/a/b", directory: ".." }]),
    ).toThrow("CLOUD_RUNTIME_REPOSITORY_UNSUPPORTED");
  });

  it("clones missing repositories and leaves existing ones untouched", async () => {
    const workspace = await createTempDir("amble-extra-", { cleanup: "manual" });
    const primary = path.join(workspace, "project");
    const existing = path.join(additionalRepositoriesRoot(primary), "web");
    await mkdir(existing, { recursive: true });
    await writeFile(path.join(existing, "keep.txt"), "x");
    const git = vi.fn(async () => ({ exitCode: 0, truncated: false, stdout: "", stderr: "" }));
    const cloned = await cloneAdditionalRepositories({
      root: primary,
      additional: [
        { url: "https://github.com/acme/api", directory: "api" },
        { url: "https://github.com/acme/web", directory: "web" },
      ],
      git: git as never,
    });
    expect(cloned).toEqual([path.join(additionalRepositoriesRoot(primary), "api")]);
    expect(git).toHaveBeenCalledTimes(1);
  });

  it("fails closed when a clone fails", async () => {
    const workspace = await createTempDir("amble-extra-", { cleanup: "manual" });
    const git = vi.fn(async () => ({ exitCode: 128, truncated: false, stdout: "", stderr: "" }));
    await expect(
      cloneAdditionalRepositories({
        root: path.join(workspace, "project"),
        additional: [{ url: "https://github.com/acme/api", directory: "api" }],
        git: git as never,
      }),
    ).rejects.toThrow("CLOUD_RUNTIME_REPOSITORY_UNAVAILABLE");
  });
});
