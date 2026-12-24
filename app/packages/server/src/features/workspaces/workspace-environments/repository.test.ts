import { mkdir, readFile, readdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createEnvironmentRepositoryPort, environmentHash } from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

test("project filesystem gateway rejects an escaping recipe junction for reads and writes", async () => {
  const dir = await createTempDir("amble-environment-gateway-", { cleanup: "manual" });
  const root = join(dir, "approved");
  const outside = join(dir, "outside");
  await mkdir(root);
  await mkdir(outside);
  const original = '{"version":1,"recipes":[]}';
  await writeFile(join(outside, "environments.json"), original);
  await symlink(outside, join(root, ".amble"), process.platform === "win32" ? "junction" : "dir");
  const repository = createEnvironmentRepositoryPort({
    resolve: async () => ({ repositoryRoot: root, workspaceDirectory: root }),
    authorizeWrite: async () => true,
  });
  try {
    await expect(repository.read({ projectId: "p", workspaceId: "w" })).rejects.toMatchObject({
      code: "ENVIRONMENT_INVALID",
    });
    await expect(
      repository.compareAndWrite(
        { projectId: "p", workspaceId: "w" },
        environmentHash(original),
        "changed",
        Object.assign(async () => true, { current: () => true }),
      ),
    ).rejects.toMatchObject({ code: "ENVIRONMENT_INVALID" });
    expect(await readFile(join(outside, "environments.json"), "utf8")).toBe(original);
  } finally {
    await removeTempDir(dir);
  }
});

test("rechecks the current caller at gateway commit after revocation during the adapter read", async () => {
  const dir = await createTempDir("amble-environment-revoke-", { cleanup: "manual" });
  await mkdir(join(dir, ".amble"));
  const path = join(dir, ".amble", "environments.json");
  const original = '{"version":1,"recipes":[]}';
  await writeFile(path, original);
  let checks = 0;
  const repository = createEnvironmentRepositoryPort({
    resolve: async () => ({ repositoryRoot: dir, workspaceDirectory: dir }),
    authorizeWrite: async () => true,
  });
  try {
    await expect(
      repository.compareAndWrite(
        { projectId: "p", workspaceId: "w" },
        environmentHash(original),
        '{"version":1,"recipes":[]} ',
        Object.assign(async () => ++checks === 1, { current: () => false }),
      ),
    ).rejects.toMatchObject({ code: "ENVIRONMENT_DENIED" });
    expect(checks).toBeGreaterThan(1);
    expect(await readFile(path, "utf8")).toBe(original);
  } finally {
    await removeTempDir(dir);
  }
});

test("denies a revoked caller at the gateway synchronous commit fence after staging", async () => {
  const dir = await createTempDir("amble-environment-commit-revoke-", { cleanup: "manual" });
  await mkdir(join(dir, ".amble"));
  const path = join(dir, ".amble", "environments.json");
  const original = '{"version":1,"recipes":[]}';
  await writeFile(path, original);
  let asynchronousChecks = 0;
  let finalChecks = 0;
  const repository = createEnvironmentRepositoryPort({
    resolve: async () => ({ repositoryRoot: dir, workspaceDirectory: dir }),
    authorizeWrite: async () => true,
  });
  try {
    await expect(
      repository.compareAndWrite(
        { projectId: "p", workspaceId: "w" },
        environmentHash(original),
        original + " ",
        Object.assign(
          async () => {
            ++asynchronousChecks;
            return true;
          },
          {
            // The gateway also consults the synchronous fence before opening and while
            // writing the staged copy. Revoke only at the commit fence (the third check).
            current: () => ++finalChecks < 3,
          },
        ),
      ),
    ).rejects.toMatchObject({ code: "ENVIRONMENT_DENIED" });
    expect(asynchronousChecks).toBeGreaterThanOrEqual(3);
    expect(finalChecks).toBe(3);
    expect(await readFile(path, "utf8")).toBe(original);
  } finally {
    await removeTempDir(dir);
  }
});

test("does not create the missing recipe directory after final-fence revocation", async () => {
  const dir = await createTempDir("amble-environment-directory-revoke-", { cleanup: "manual" });
  const original = '{"version":1,"recipes":[]}';
  let asynchronousChecks = 0;
  let finalChecks = 0;
  const repository = createEnvironmentRepositoryPort({
    resolve: async () => ({ repositoryRoot: dir, workspaceDirectory: dir }),
    authorizeWrite: async () => true,
  });
  try {
    await expect(
      repository.compareAndWrite(
        { projectId: "p", workspaceId: "w" },
        environmentHash(original),
        original,
        Object.assign(
          async () => {
            ++asynchronousChecks;
            return true;
          },
          {
            current: () => {
              ++finalChecks;
              return false;
            },
          },
        ),
      ),
    ).rejects.toMatchObject({ code: "ENVIRONMENT_DENIED" });
    expect(asynchronousChecks).toBeGreaterThanOrEqual(2);
    expect(finalChecks).toBe(1);
    expect(await readdir(dir)).toEqual([]);
  } finally {
    await removeTempDir(dir);
  }
});

test.each([false, true])(
  "saves the first recipe (directory already exists: %s)",
  async (directoryExists) => {
    const dir = await createTempDir("amble-environment-first-recipe-", { cleanup: "manual" });
    if (directoryExists) await mkdir(join(dir, ".amble"));
    const original = '{"version":1,"recipes":[]}';
    const contents = original + " ";
    const repository = createEnvironmentRepositoryPort({
      resolve: async () => ({ repositoryRoot: dir, workspaceDirectory: dir }),
      authorizeWrite: async () => true,
    });
    try {
      await repository.compareAndWrite(
        { projectId: "p", workspaceId: "w" },
        environmentHash(original),
        contents,
        Object.assign(async () => true, { current: () => true }),
      );
      expect(await readFile(join(dir, ".amble", "environments.json"), "utf8")).toBe(contents);
    } finally {
      await removeTempDir(dir);
    }
  },
);

test("keeps a recipe saved by an earlier build in .amble and prefers .amble when both exist", async () => {
  const dir = await createTempDir("amble-environment-legacy-folder-", { cleanup: "manual" });
  await mkdir(join(dir, ".amble"));
  const legacy = join(dir, ".amble", "environments.json");
  const original = '{"version":1,"recipes":[]}';
  await writeFile(legacy, original);
  const repository = createEnvironmentRepositoryPort({
    resolve: async () => ({ repositoryRoot: dir, workspaceDirectory: dir }),
    authorizeWrite: async () => true,
  });
  const scope = { projectId: "p", workspaceId: "w" };
  const authorize = Object.assign(async () => true, { current: () => true });
  try {
    expect(await repository.read(scope)).toBe(original);
    await repository.compareAndWrite(scope, environmentHash(original), original + " ", authorize);
    expect(await readFile(legacy, "utf8")).toBe(original + " ");
    await mkdir(join(dir, ".amble"));
    await writeFile(join(dir, ".amble", "environments.json"), '{"version":1,"recipes":[],"n":1}');
    expect(await repository.read(scope)).toBe('{"version":1,"recipes":[],"n":1}');
  } finally {
    await removeTempDir(dir);
  }
});
