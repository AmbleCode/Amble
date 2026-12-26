import { afterEach, expect, test } from "vitest";
import { createHash } from "node:crypto";
import { link, mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveGitCommandEnvironment, runGitCommand } from "../../../utils/run-git-command.js";
import { captureRemoteConfig, confirmRemoteConfig } from "./remote-config-proof.js";
import { removeTempDir } from "../../../test-utils/temp-dir.js";

const parent = fileURLToPath(
  new URL(
    "../../../../../../../output/git-expansion-20261009/tmp/remote-config-proof/",
    import.meta.url,
  ),
);
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) {
    const relative = path.relative(parent, root);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative))
      throw new Error("FIXTURE_CLEANUP_SCOPE");
    await removeTempDir(root);
  }
});

async function fixture() {
  await mkdir(parent, { recursive: true });
  const root = await mkdtemp(path.join(parent, "case-"));
  roots.push(root);
  const cwd = path.join(root, "repo");
  await mkdir(cwd);
  const global = path.join(root, "global.config"),
    system = path.join(root, "system.config");
  const envOverlay: Record<string, string | undefined> = {
    ...Object.fromEntries(
      Object.keys(process.env)
        .filter((key) => /^GIT_/i.test(key))
        .map((key) => [key, undefined]),
    ),
    GIT_CONFIG_GLOBAL: global,
    GIT_CONFIG_SYSTEM: system,
    GIT_TERMINAL_PROMPT: "0",
  };
  const commands: string[][] = [];
  let trusted = [
    "-c",
    "core.fsmonitor=false",
    "-c",
    "core.editor=true",
    "-c",
    "sequence.editor=true",
  ];
  let extra: string[] = [],
    allowed = true;
  const git = async (args: string[], maximum: number, acceptExitCodes = [0]) => {
    commands.push([...args]);
    const result = await runGitCommand(
      [...trusted, ...extra, "--no-lazy-fetch", "--no-replace-objects", ...args],
      {
        cwd,
        envOverlay,
        maxOutputBytes: maximum,
        acceptExitCodes,
      },
    );
    if (result.truncated) throw new Error("FIXTURE_TRUNCATED");
    return result.stdout;
  };
  await git(["init", "-b", "main"], 8192);
  const context = { cwd, common: path.join(cwd, ".git"), gitDir: path.join(cwd, ".git") };
  const ports = {
    admit: async () => {
      if (!allowed) throw new Error("GIT_TOOLS_DENIED");
    },
    git,
    environmentIdentity: () =>
      createHash("sha256")
        .update(
          JSON.stringify(
            Object.entries(resolveGitCommandEnvironment({ envOverlay })).sort(([a], [b]) =>
              a.localeCompare(b),
            ),
          ),
        )
        .digest("hex"),
  };
  return {
    root,
    global,
    system,
    context,
    ports,
    commands,
    envOverlay,
    extra: (args: string[]) => {
      extra = args;
    },
    trusted: (args: string[]) => {
      trusted = args;
    },
    allow: (value: boolean) => {
      allowed = value;
    },
  };
}

test("retains actual absent system/global/worktree locations and exact trusted command records", async () => {
  const f = await fixture();
  const proof = await captureRemoteConfig(f.context, f.ports);
  expect(proof.files.filter((file) => !file.exists).map((file) => file.file)).toEqual(
    expect.arrayContaining([f.global, f.system, path.join(f.context.gitDir, "config.worktree")]),
  );
  expect(proof.keys.slice(-6)).toEqual([
    "core.quotepath",
    "core.fsmonitor",
    "safe.barerepository",
    "core.fsmonitor",
    "core.editor",
    "sequence.editor",
  ]);
  const count = f.commands.length;
  await confirmRemoteConfig(proof, f.ports);
  expect(f.commands).toHaveLength(count);
});

test("creating an absent inherited config is stale without any new Git invocation", async () => {
  const f = await fixture();
  const proof = await captureRemoteConfig(f.context, f.ports);
  const count = f.commands.length;
  await writeFile(
    f.global,
    '[url "https://other.invalid/"]\n\tinsteadOf = https://selected.invalid/\n',
  );
  await expect(confirmRemoteConfig(proof, f.ports)).rejects.toThrow("STALE");
  expect(f.commands).toHaveLength(count);
  expect(await readFile(f.global, "utf8")).toContain("other.invalid");
});

test("same-length inherited config changes are rejected by retained bytes and physical revision", async () => {
  const f = await fixture();
  await writeFile(f.global, "[user]\n\tname = Before\n");
  const proof = await captureRemoteConfig(f.context, f.ports);
  await writeFile(f.global, "[user]\n\tname = After!\n");
  await expect(confirmRemoteConfig(proof, f.ports)).rejects.toThrow("STALE");
});

test("ordinary and inactive conditional includes are refused instead of omitting their future origins", async () => {
  for (const header of ["include", 'includeIf "gitdir:never-matches/"']) {
    const f = await fixture();
    await writeFile(f.global, `[${header}]\n\tpath = absent.config\n`);
    await expect(captureRemoteConfig(f.context, f.ports)).rejects.toThrow("CONFIG_UNAVAILABLE");
  }
});

test("extra command-scope config cannot masquerade as the fixed five-row runner and service profile", async () => {
  for (const extra of [
    ["-c", "remote.origin.url=https://extra.invalid/"],
    ["-c", "core.editor=true"],
  ]) {
    const f = await fixture();
    f.extra(extra);
    await expect(captureRemoteConfig(f.context, f.ports)).rejects.toThrow("CONFIG_UNAVAILABLE");
  }
});

test("missing, reordered or changed service options refuse the exact command-scope profile", async () => {
  for (const trusted of [
    ["-c", "core.editor=true", "-c", "sequence.editor=true"],
    ["-c", "core.fsmonitor=false", "-c", "sequence.editor=true", "-c", "core.editor=true"],
    ["-c", "core.fsmonitor=true", "-c", "core.editor=true", "-c", "sequence.editor=true"],
  ]) {
    const f = await fixture();
    f.trusted(trusted);
    await expect(captureRemoteConfig(f.context, f.ports)).rejects.toThrow("CONFIG_UNAVAILABLE");
  }
});

test("mutable hardlinked config is refused without treating it as immutable Git object data", async () => {
  const f = await fixture();
  const source = path.join(f.root, "linked.config");
  await writeFile(source, "[user]\n\tname = Shared\n");
  await link(source, f.global);
  await expect(captureRemoteConfig(f.context, f.ports)).rejects.toThrow("CONFIG_UNAVAILABLE");
});

test("a linked ancestor cannot admit inherited configuration through a lexical alias", async () => {
  const f = await fixture();
  const real = path.join(f.root, "real"),
    alias = path.join(f.root, "alias");
  await mkdir(real);
  await writeFile(path.join(real, "global.config"), "[user]\n\tname = Linked\n");
  await symlink(real, alias, process.platform === "win32" ? "junction" : "dir");
  f.envOverlay.GIT_CONFIG_GLOBAL = path.join(alias, "global.config");
  await expect(captureRemoteConfig(f.context, f.ports)).rejects.toThrow("CONFIG_UNAVAILABLE");
});

test("oversized inherited configuration refuses complete proof rather than hashing a prefix", async () => {
  const f = await fixture();
  await writeFile(f.global, `#${"x".repeat(1024 * 1024)}\n`);
  await expect(captureRemoteConfig(f.context, f.ports)).rejects.toThrow("CONFIG_UNAVAILABLE");
});

test("environment origin changes and final authority withdrawal refuse retained delivery", async () => {
  const f = await fixture();
  const proof = await captureRemoteConfig(f.context, f.ports);
  f.envOverlay.GIT_CONFIG_GLOBAL = path.join(f.root, "another.config");
  await expect(confirmRemoteConfig(proof, f.ports)).rejects.toThrow("STALE");
  f.envOverlay.GIT_CONFIG_GLOBAL = f.global;
  f.allow(false);
  await expect(confirmRemoteConfig(proof, f.ports)).rejects.toThrow("GIT_TOOLS_DENIED");
});

test("configured remote URL provenance follows actual ordered empty-value resets", async () => {
  const f = await fixture();
  await f.ports.git(
    ["config", "--add", "remote.origin.url", "https://selected.invalid/repo"],
    8192,
  );
  expect((await captureRemoteConfig(f.context, f.ports)).configuredUrlRemotes).toEqual(["origin"]);
  await f.ports.git(["config", "--add", "remote.origin.url", ""], 8192);
  expect((await captureRemoteConfig(f.context, f.ports)).configuredUrlRemotes).toEqual([]);
  await f.ports.git(["config", "--add", "remote.origin.url", "https://later.invalid/repo"], 8192);
  expect((await captureRemoteConfig(f.context, f.ports)).configuredUrlRemotes).toEqual(["origin"]);
});
