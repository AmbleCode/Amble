import path from "node:path";
import { realpath, writeFile, readFile, rm, link, rename } from "node:fs/promises";
import { afterEach, expect, test, vi } from "vitest";
import { runGitCommandBytes } from "../../../utils/run-git-command.js";
import {
  RepositorySettings,
  type RepositorySettingsContext,
  type RepositorySettingsPorts,
} from "./repository-settings.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});
async function fixture() {
  const cwd = await realpath(await createTempDir("amble-settings-", { cleanup: "manual" }));
  roots.push(cwd);
  const env: Record<string, string | undefined> = Object.fromEntries(
    Object.keys(process.env)
      .filter((key) => /^GIT_/i.test(key))
      .map((key) => [key, undefined]),
  );
  Object.assign(env, {
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: path.join(cwd, "unused-global"),
    GIT_TERMINAL_PROMPT: "0",
    GIT_NO_LAZY_FETCH: "1",
    GIT_NO_REPLACE_OBJECTS: "1",
  });
  const git = (args: string[], codes = [0]) =>
    runGitCommandBytes(args, { cwd, envOverlay: env, acceptExitCodes: codes });
  await git(["init", "-b", "main"]);
  await git(["config", "user.name", "Original"]);
  await git(["config", "user.email", "owner@example.invalid"]);
  await git(["config", "core.autocrlf", "false"]);
  const context: RepositorySettingsContext = {
    workspaceId: "w",
    cwd,
    common: path.join(cwd, ".git"),
    gitDir: path.join(cwd, ".git"),
    head: null,
    sourceGeneration: "source",
  };
  let allowed = true,
    writes = 0;
  const ports: RepositorySettingsPorts = {
    signal: new AbortController().signal,
    authorize: async () => {
      if (!allowed) throw new Error("GIT_TOOLS_DENIED");
    },
    git: async (_context, args, maxOutputBytes, allowedExitCodes, beforeSpawn) => {
      if (args.includes("--replace-all") || args.includes("--unset-all")) writes++;
      const result = await runGitCommandBytes(args, {
        cwd,
        envOverlay: env,
        maxOutputBytes,
        acceptExitCodes: allowedExitCodes,
        beforeSpawn,
      });
      if (result.truncated) throw new Error("GIT_TOOLS_SETTINGS_OUTPUT_LIMIT");
      return result.stdout;
    },
    beforeWrite: async () => {},
    admitLaunch: async () => () => {
      if (!allowed) throw new Error("GIT_TOOLS_DENIED");
    },
    afterWrite: async () => {},
  };
  return {
    cwd,
    context,
    ports,
    owner: new RepositorySettings(ports),
    git,
    revoke: () => {
      allowed = false;
    },
    restore: () => {
      allowed = true;
    },
    writes: () => writes,
  };
}
test("actual local known-key set/unset preserves explicit worktree override and includes are not followed", async () => {
  const f = await fixture();
  await f.git(["config", "extensions.worktreeConfig", "true"]);
  await f.git(["config", "--worktree", "user.name", "Worktree"]);
  await f.git(["config", "include.path", path.join(f.cwd, "private-include")]);
  await writeFile(path.join(f.cwd, "private-include"), "[user]\nname=Ignored\n");
  const before = await readFile(path.join(f.context.gitDir, "config.worktree"));
  let page = await f.owner.details(f.context);
  expect(page).toMatchObject({ localIncludes: true, worktreeStatus: "enabled" });
  expect(page.rows.find((row) => row.key === "user.name")).toMatchObject({
    local: { status: "value", value: "Original" },
    worktree: { status: "value", value: "Worktree" },
  });
  page = await f.owner.set(f.context, {
    kind: "repositorySettingSet",
    settingsToken: page.settingsToken,
    key: "user.name",
    value: "café + safe",
  });
  expect(page.rows[0]!.local).toEqual({ status: "value", value: "café + safe" });
  page = await f.owner.set(f.context, {
    kind: "repositorySettingSet",
    settingsToken: page.settingsToken,
    key: "user.name",
    value: null,
  });
  expect(page.rows[0]!.local).toEqual({ status: "unset" });
  expect(await readFile(path.join(f.context.gitDir, "config.worktree"))).toEqual(before);
  expect(f.writes()).toBe(2);
});
test("full private config token rejects unrelated changes and context order itself is irrelevant", async () => {
  const f = await fixture(),
    page = await f.owner.details(f.context);
  const reordered = {
    sourceGeneration: f.context.sourceGeneration,
    head: f.context.head,
    gitDir: f.context.gitDir,
    common: f.context.common,
    cwd: f.context.cwd,
    workspaceId: f.context.workspaceId,
  };
  await f.owner.confirmDelivery(reordered, page);
  await f.git(["config", "core.ignorecase", "true"]);
  await expect(
    f.owner.set(reordered, {
      kind: "repositorySettingSet",
      settingsToken: page.settingsToken,
      key: "core.safecrlf",
      value: "warn",
    }),
  ).rejects.toThrow("GIT_TOOLS_SETTINGS_STALE");
  expect(f.writes()).toBe(0);
});
test("duplicate known values cannot be silently rewritten", async () => {
  const f = await fixture();
  await f.git(["config", "--add", "user.name", "Duplicate"]);
  const page = await f.owner.details(f.context);
  expect(page.rows[0]!.local).toEqual({ status: "unavailable", reason: "duplicate" });
  await expect(
    f.owner.set(f.context, {
      kind: "repositorySettingSet",
      settingsToken: page.settingsToken,
      key: "user.name",
      value: "replacement",
    }),
  ).rejects.toThrow("VALUE_UNAVAILABLE");
  expect(f.writes()).toBe(0);
});
test("review expiry during awaited beforeWrite refuses at final dispatch with no fixed write", async () => {
  const f = await fixture(),
    page = await f.owner.details(f.context);
  const realNow = Date.now.bind(Date);
  const clock = vi.spyOn(Date, "now").mockImplementation(realNow);
  f.ports.beforeWrite = async () => {
    clock.mockImplementation(() => realNow() + 60001);
  };
  try {
    await expect(
      f.owner.set(f.context, {
        kind: "repositorySettingSet",
        settingsToken: page.settingsToken,
        key: "core.safecrlf",
        value: "warn",
      }),
    ).rejects.toThrow("GIT_TOOLS_SETTINGS_STALE");
    expect(f.writes()).toBe(0);
  } finally {
    clock.mockRestore();
  }
});
test("hardlinked private config denies before configuration commands or mutation", async () => {
  const f = await fixture();
  await link(path.join(f.context.common, "config"), path.join(f.cwd, "config-copy"));
  let calls = 0;
  const run = f.ports.git;
  f.ports.git = async (...args) => {
    calls++;
    return run(...args);
  };
  await expect(f.owner.details(f.context)).rejects.toThrow("METADATA_DENIED");
  expect(calls).toBe(0);
  expect(f.writes()).toBe(0);
});
test("replaced config after observation and final source withdrawal deny read delivery", async () => {
  const f = await fixture(),
    page = await f.owner.details(f.context);
  const config = path.join(f.context.common, "config");
  await rename(config, `${config}.old`);
  await writeFile(config, await readFile(`${config}.old`));
  await expect(f.owner.confirmDelivery(f.context, page)).rejects.toThrow("STALE");
  f.revoke();
  await expect(f.owner.details(f.context)).rejects.toThrow("DENIED");
});
test("withdrawal after one fixed write is UNKNOWN and consumed review never retries", async () => {
  const f = await fixture(),
    page = await f.owner.details(f.context);
  f.ports.afterWrite = async () => f.revoke();
  const operation = {
    kind: "repositorySettingSet" as const,
    settingsToken: page.settingsToken,
    key: "core.safecrlf" as const,
    value: "warn" as const,
  };
  await expect(f.owner.set(f.context, operation)).rejects.toThrow(
    "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED",
  );
  await expect(f.owner.set(f.context, operation)).rejects.toThrow("DENIED");
  f.restore();
  f.ports.afterWrite = async () => {};
  await expect(f.owner.set(f.context, operation)).rejects.toThrow("GIT_TOOLS_SETTINGS_STALE");
  expect(f.writes()).toBe(1);
});
test("failed fixed write consumes review even when config bytes and revision never change", async () => {
  const f = await fixture(),
    page = await f.owner.details(f.context);
  const lock = path.join(f.context.common, "config.lock");
  const config = await readFile(path.join(f.context.common, "config"));
  await writeFile(lock, "fixture lock\n", { flag: "wx" });
  const operation = {
    kind: "repositorySettingSet" as const,
    settingsToken: page.settingsToken,
    key: "core.safecrlf" as const,
    value: "warn" as const,
  };
  await expect(f.owner.set(f.context, operation)).rejects.toThrow(
    "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED",
  );
  await rm(lock);
  expect(await readFile(path.join(f.context.common, "config"))).toEqual(config);
  await expect(f.owner.set(f.context, operation)).rejects.toThrow("GIT_TOOLS_SETTINGS_STALE");
  expect(f.writes()).toBe(1);
});
test("default branch validates actual branch rules and numeric aliases use actual observed version", async () => {
  const f = await fixture();
  await f.git(["config", "core.autocrlf", "2"]);
  let page = await f.owner.details(f.context);
  expect(page.rows.find((row) => row.key === "core.autocrlf")!.local).toEqual({
    status: "value",
    value: "true",
  });
  page = await f.owner.set(f.context, {
    kind: "repositorySettingSet",
    settingsToken: page.settingsToken,
    key: "init.defaultBranch",
    value: "café+one",
  });
  expect(page.rows.find((row) => row.key === "init.defaultBranch")!.local).toEqual({
    status: "value",
    value: "café+one",
  });
  expect(f.writes()).toBe(1);
});

test("binary aliases reflect the selected Git build without following repository includes", async () => {
  const f = await fixture();
  await f.git(["config", "core.autocrlf", "0b1"]);
  const native = await f.git(
    ["config", "--no-includes", "--type=bool", "--get", "core.autocrlf"],
    [0, 128],
  );
  const page = await f.owner.details(f.context);
  expect(page.rows.find((row) => row.key === "core.autocrlf")!.local).toEqual(
    Buffer.from(native.stdout).toString().trim() === "true"
      ? { status: "value", value: "true" }
      : { status: "unavailable", reason: "invalid" },
  );
  expect(f.writes()).toBe(0);
});
