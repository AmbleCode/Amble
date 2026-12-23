import { afterEach, expect, test, vi } from "vitest";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { GitToolsOperation, GitToolsRemotePublication } from "@getpaseo/protocol/git-tools";
import {
  RemotePublication,
  type RemotePublicationContext,
  type RemotePublicationPorts,
} from "./remote-publication.js";
import { resolveGitCommandEnvironment, runGitCommand } from "../../../utils/run-git-command.js";
import { removeTempDir } from "../../../test-utils/temp-dir.js";

const fixtureParent = fileURLToPath(
  new URL(
    "../../../../../../../output/git-expansion-20261009/tmp/remote-publication/",
    import.meta.url,
  ),
);

const fixtures: { root: string; owner: RemotePublication; controller: AbortController }[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const retained of fixtures.splice(0)) {
    retained.owner.dispose();
    retained.controller.abort();
    const relative = path.relative(fixtureParent, retained.root);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative))
      throw new Error("FIXTURE_CLEANUP_SCOPE");
    await removeTempDir(retained.root);
  }
});

async function fixture() {
  await mkdir(fixtureParent, { recursive: true });
  const root = await mkdtemp(path.join(fixtureParent, "case-"));
  const cwd = path.join(root, "work");
  const bare = path.join(root, "remote.git");
  const hooks = path.join(root, "empty-hooks");
  await mkdir(cwd);
  await mkdir(hooks);
  const emptyConfig = path.join(root, "empty.config");
  await writeFile(emptyConfig, "");
  const envOverlay = {
    ...Object.fromEntries(
      Object.keys(process.env)
        .filter((key) => /^GIT_/i.test(key))
        .map((key) => [key, undefined]),
    ),
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: emptyConfig,
    GIT_TERMINAL_PROMPT: "0",
  };
  const controller = new AbortController();
  const command = async (
    args: string[],
    at = cwd,
    maxOutputBytes = 1048576,
    ownProcessTree = false,
    signal?: AbortSignal,
    acceptExitCodes?: number[],
    beforeSpawn?: () => void,
  ) => {
    const result = await runGitCommand(
      [
        "-c",
        "core.fsmonitor=false",
        "-c",
        "core.editor=true",
        "-c",
        "sequence.editor=true",
        ...args,
      ],
      {
        cwd: at,
        envOverlay,
        maxOutputBytes,
        ownProcessTree,
        signal,
        acceptExitCodes,
        beforeSpawn,
      },
    );
    if (result.truncated) throw new Error("FIXTURE_TRUNCATED");
    return result.stdout;
  };
  const git = (...args: string[]) => command(args);
  const remote = (...args: string[]) => command(["--git-dir", bare, ...args]);
  await git("init", "-b", "main");
  await git("init", "--bare", bare);
  await git("config", "user.name", "Remote fixture");
  await git("config", "user.email", "remote@example.invalid");
  await git("config", "core.autocrlf", "false");
  await git("config", "core.hooksPath", hooks);
  await git("config", "commit.gpgsign", "false");
  await git("config", "tag.gpgsign", "false");
  await writeFile(path.join(cwd, "safe.txt"), "base\n");
  await git("add", "--", "safe.txt");
  await git("commit", "-m", "base");
  const head = (await git("rev-parse", "HEAD")).trim();
  await git("remote", "add", "origin", bare);
  await git("push", "origin", "HEAD:refs/heads/main");
  await git("tag", "-a", "café+release", "-m", "annotated release");
  const tagOid = (await git("rev-parse", "refs/tags/café+release")).trim();
  await writeFile(path.join(cwd, "safe.txt"), "retained authored working text\n");
  await writeFile(path.join(cwd, "untracked.txt"), "retained untracked bytes\n");
  const bytes = async () => ({
    head: await git("rev-parse", "HEAD"),
    index: await readFile(path.join(cwd, ".git", "index")),
    working: await readFile(path.join(cwd, "safe.txt")),
    untracked: await readFile(path.join(cwd, "untracked.txt")),
  });
  const original = await bytes();
  const context: RemotePublicationContext = {
    workspaceId: "registered-workspace",
    cwd,
    gitDir: path.join(cwd, ".git"),
    common: path.join(cwd, ".git"),
    head,
    sourceGeneration: "generation-one",
    stateToken: "state-one",
  };
  const calls: string[][] = [],
    networkCalls: { args: string[]; ownProcessTree: boolean }[] = [];
  let allowed = true;
  let before = async () => {};
  let after = async () => {};
  let beforePush = async () => {};
  let afterPush = async () => {};
  let afterMetadata = async (_args: string[]) => {};
  let advertisement: string | null = null;
  const authorize = async (actual: RemotePublicationContext) => {
    if (
      !allowed ||
      actual.workspaceId !== context.workspaceId ||
      actual.cwd !== cwd ||
      actual.sourceGeneration !== context.sourceGeneration ||
      controller.signal.aborted
    )
      throw new Error("GIT_TOOLS_DENIED");
  };
  const preserve = async () => expect(await bytes()).toEqual(original);
  const ports: RemotePublicationPorts = {
    signal: controller.signal,
    authorize,
    configEnvironmentIdentity: () =>
      createHash("sha256")
        .update(
          JSON.stringify(
            Object.entries(resolveGitCommandEnvironment({ envOverlay })).sort(([a], [b]) =>
              a.localeCompare(b),
            ),
          ),
        )
        .digest("hex"),
    git: async (actual, args, limit, codes) => {
      await authorize(actual);
      calls.push([...args]);
      const output = await command(args, cwd, limit, false, controller.signal, codes);
      await afterMetadata(args);
      return output;
    },
    networkGit: async (actual, args, limit, beforeSpawn) => {
      await authorize(actual);
      networkCalls.push({ args: [...args], ownProcessTree: true });
      if (args.includes("ls-remote") && advertisement !== null) return advertisement;
      if (args.includes("push")) await beforePush();
      const output = await command(
        args,
        cwd,
        limit,
        true,
        controller.signal,
        undefined,
        beforeSpawn,
      );
      if (args.includes("push")) await afterPush();
      return output;
    },
    beforeWrite: async (actual) => {
      await authorize(actual);
      await before();
      await preserve();
      await authorize(actual);
    },
    afterWrite: async (actual) => {
      await after();
      await preserve();
      await authorize(actual);
    },
  };
  const owner = new RemotePublication(ports);
  fixtures.push({ root, owner, controller });
  const preview = (
    action: "tagPublish" | "remoteBranchDelete" = "tagPublish",
    ref = "refs/tags/café+release",
  ) => owner.preview(context, { kind: "remotePublicationPreview", remote: "origin", action, ref });
  return {
    root,
    emptyConfig,
    cwd,
    bare,
    git,
    remote,
    context,
    owner,
    controller,
    bytes,
    original,
    tagOid,
    calls,
    networkCalls,
    preview,
    writes: () => networkCalls.filter(({ args }) => args.includes("push")),
    allow: (value: boolean) => {
      allowed = value;
    },
    before: (callback: () => Promise<void>) => {
      before = callback;
    },
    after: (callback: () => Promise<void>) => {
      after = callback;
    },
    beforePush: (callback: () => Promise<void>) => {
      beforePush = callback;
    },
    afterPush: (callback: () => Promise<void>) => {
      afterPush = callback;
    },
    afterMetadata: (callback: (args: string[]) => Promise<void>) => {
      afterMetadata = callback;
    },
    advertisement: (value: string | null) => {
      advertisement = value;
    },
  };
}

function operation(
  page: GitToolsRemotePublication,
): Extract<GitToolsOperation, { kind: "tagPublish" | "remoteBranchDelete" }> {
  const shared = {
    remote: page.remote,
    ref: page.ref,
    reviewToken: page.reviewToken,
    confirm: true as const,
  };
  if (page.action === "tagPublish") {
    if (!page.localOid) throw new Error("FIXTURE_MISSING_LOCAL_OID");
    return { kind: "tagPublish", localOid: page.localOid, ...shared };
  }
  if (!page.remoteOid) throw new Error("FIXTURE_MISSING_REMOTE_OID");
  return { kind: "remoteBranchDelete", remoteOid: page.remoteOid, ...shared };
}

test("publishes only the exact annotated Unicode tag object with a nonexistence lease and preserves parent bytes", async () => {
  const f = await fixture();
  await f.git("tag", "-a", "unselected", "-m", "must not follow");
  await f.git("branch", "unselected");
  await f.git("config", "push.followTags", "true");
  await f.git("config", "push.recurseSubmodules", "on-demand");
  await f.git("config", "remote.origin.mirror", "true");
  const page = await f.preview();
  expect(page).toMatchObject({ eligibility: "ready", localOid: f.tagOid, remoteOid: null });
  expect(f.tagOid).not.toBe(f.context.head);
  await f.owner.confirmReadDelivery(f.context, page);
  await f.owner.confirmRetainedReadDelivery(f.context, page);
  expect(JSON.stringify(page)).not.toContain(f.root);
  const result = await f.owner.execute(f.context, operation(page));
  await f.owner.confirmDelivery(f.context, result);
  await f.owner.confirmRetainedDelivery(f.context, result);
  expect(result).toMatchObject({
    effect: "published",
    localOid: f.tagOid,
    selectedRemoteOid: null,
    remoteOid: f.tagOid,
  });
  expect(await f.remote("for-each-ref", "--format=%(refname) %(objectname)")).toBe(
    `refs/heads/main ${f.context.head}\nrefs/tags/café+release ${f.tagOid}\n`,
  );
  expect(f.writes()).toHaveLength(1);
  expect(f.writes()[0]!.args).toContain("--force-with-lease=refs/tags/café+release:");
  expect(f.networkCalls.every((call) => call.ownProcessTree)).toBe(true);
  expect(await f.bytes()).toEqual(f.original);
});

test("identical remote tag is already published without a push while a different object is never overwritten", async () => {
  const f = await fixture();
  await f.git("push", "origin", "refs/tags/café+release");
  const page = await f.preview();
  expect(page.eligibility).toBe("already-published");
  const result = await f.owner.execute(f.context, operation(page));
  expect(result).toMatchObject({
    effect: "already-published",
    selectedRemoteOid: f.tagOid,
    remoteOid: f.tagOid,
  });
  expect(f.writes()).toHaveLength(0);
  await f.remote("update-ref", "refs/tags/café+release", f.context.head!);
  const different = await f.preview();
  expect(different.eligibility).toBe("remote-tag-exists");
  await expect(f.owner.execute(f.context, operation(different))).rejects.toThrow("TAG_EXISTS");
  expect(f.writes()).toHaveLength(0);
  expect((await f.remote("rev-parse", "refs/tags/café+release")).trim()).toBe(f.context.head);
});

test("deletes only the reviewed advertised branch using its exact lease and reports pre and post identities", async () => {
  const f = await fixture();
  await f.remote("update-ref", "refs/heads/topic+one", f.context.head!);
  const page = await f.preview("remoteBranchDelete", "refs/heads/topic+one");
  const result = await f.owner.execute(f.context, operation(page));
  expect(result).toMatchObject({
    effect: "deleted",
    localOid: null,
    selectedRemoteOid: f.context.head,
    remoteOid: null,
  });
  expect(await f.remote("for-each-ref", "--format=%(refname)")).toBe("refs/heads/main\n");
  expect(f.writes()).toHaveLength(1);
  expect(f.writes()[0]!.args).toContain(
    `--force-with-lease=refs/heads/topic+one:${f.context.head}`,
  );
  await f.owner.confirmDelivery(f.context, result);
  expect(await f.bytes()).toEqual(f.original);
});

test("refuses changed local object config destination and remote observations before dispatch", async () => {
  const f = await fixture();
  let page = await f.preview();
  await f.git("update-ref", page.ref, f.context.head!);
  await expect(f.owner.execute(f.context, operation(page))).rejects.toThrow("STALE");
  await f.git("update-ref", page.ref, f.tagOid);
  await expect(f.owner.execute(f.context, operation(page))).rejects.toThrow("STALE");
  expect(f.writes()).toHaveLength(0);
  page = await f.preview();
  await f.git("config", "remote.origin.pushurl", path.join(f.root, "different.git"));
  await expect(f.owner.confirmReadDelivery(f.context, page)).rejects.toThrow("STALE");
  await f.git("config", "--unset", "remote.origin.pushurl");
  page = await f.preview();
  await f.remote("update-ref", page.ref, f.context.head!);
  await expect(f.owner.execute(f.context, operation(page))).rejects.toThrow("STALE");
  await f.remote("update-ref", "-d", page.ref);
  await expect(f.owner.execute(f.context, operation(page))).rejects.toThrow("STALE");
  expect(f.writes()).toHaveLength(0);
});

test("refuses multiple push destinations and unresolved rewrite semantics before contacting a remote", async () => {
  const f = await fixture();
  await f.git("config", "--add", "remote.origin.pushurl", f.bare);
  await f.git("config", "--add", "remote.origin.pushurl", path.join(f.root, "other.git"));
  await expect(f.preview()).rejects.toThrow("DESTINATION_UNAVAILABLE");
  expect(f.networkCalls).toHaveLength(0);
  await f.git("config", "--unset-all", "remote.origin.pushurl");
  await f.git("config", "url.https://example.invalid/.insteadOf", "private:");
  await expect(f.preview()).rejects.toThrow("DESTINATION_UNAVAILABLE");
  expect(f.networkCalls).toHaveLength(0);
});

test("expiry during the last beforeWrite await refuses dispatch and a consumed token remains unusable after authority returns", async () => {
  const f = await fixture();
  const page = await f.preview();
  const now = Date.now();
  f.before(async () => {
    vi.spyOn(Date, "now").mockReturnValue(now + 300001);
  });
  await expect(f.owner.execute(f.context, operation(page))).rejects.toThrow("STALE");
  expect(f.writes()).toHaveLength(0);
  vi.restoreAllMocks();
  f.before(async () => {});
  await expect(f.owner.execute(f.context, operation(page))).rejects.toThrow("STALE");
  expect(f.writes()).toHaveLength(0);
  const current = await f.preview();
  f.afterPush(async () => {
    f.allow(false);
  });
  await expect(f.owner.execute(f.context, operation(current))).rejects.toThrow(
    "RESULT_UNKNOWN_REFRESH_REQUIRED",
  );
  expect(f.writes()).toHaveLength(1);
  f.allow(true);
  await expect(f.owner.execute(f.context, operation(current))).rejects.toThrow("STALE");
  expect(f.writes()).toHaveLength(1);
  expect((await f.remote("rev-parse", current.ref)).trim()).toBe(f.tagOid);
});

test("Owner denial precedes discovery and final predispatch authority withdrawal leaves the remote unchanged", async () => {
  const f = await fixture();
  f.allow(false);
  await expect(f.preview()).rejects.toThrow("DENIED");
  expect(f.calls).toHaveLength(0);
  expect(f.networkCalls).toHaveLength(0);
  f.allow(true);
  const page = await f.preview();
  f.before(async () => {
    f.allow(false);
  });
  await expect(f.owner.execute(f.context, operation(page))).rejects.toThrow("DENIED");
  expect(f.writes()).toHaveLength(0);
  expect(await f.remote("for-each-ref", "--format=%(refname)", page.ref)).toBe("");
  f.allow(true);
  f.before(async () => {});
  await expect(f.owner.execute(f.context, operation(page))).rejects.toThrow("STALE");
  expect(f.writes()).toHaveLength(0);
});

test("a real remote race between advertisement and push cannot overwrite the new tag and returns unknown without retry", async () => {
  const f = await fixture();
  const page = await f.preview();
  f.beforePush(async () => {
    await f.remote("update-ref", page.ref, f.context.head!);
  });
  await expect(f.owner.execute(f.context, operation(page))).rejects.toThrow(
    "RESULT_UNKNOWN_REFRESH_REQUIRED",
  );
  expect(f.writes()).toHaveLength(1);
  expect((await f.remote("rev-parse", page.ref)).trim()).toBe(f.context.head);
  await expect(f.owner.execute(f.context, operation(page))).rejects.toThrow("STALE");
  expect(f.writes()).toHaveLength(1);
});

test("a changed remote branch at dispatch defeats the exact deletion lease", async () => {
  const f = await fixture();
  await f.remote("update-ref", "refs/heads/reviewed", f.context.head!);
  const page = await f.preview("remoteBranchDelete", "refs/heads/reviewed");
  const tree = (await f.git("rev-parse", "HEAD^{tree}")).trim();
  const changed = (
    await f.git("commit-tree", tree, "-p", f.context.head!, "-m", "concurrent remote commit")
  ).trim();
  await f.git("push", "origin", `${changed}:refs/heads/race-object`);
  f.beforePush(async () => {
    await f.remote("update-ref", page.ref, changed);
  });
  await expect(f.owner.execute(f.context, operation(page))).rejects.toThrow(
    "RESULT_UNKNOWN_REFRESH_REQUIRED",
  );
  expect(f.writes()).toHaveLength(1);
  expect((await f.remote("rev-parse", page.ref)).trim()).toBe(changed);
  expect(await f.bytes()).toEqual(f.original);
});

test("post-effect unrelated parent edits are preserved and cannot be delivered as completed", async () => {
  const f = await fixture();
  const page = await f.preview();
  f.after(async () => {
    await writeFile(path.join(f.cwd, "safe.txt"), "new external authored text\n");
  });
  await expect(f.owner.execute(f.context, operation(page))).rejects.toThrow(
    "RESULT_UNKNOWN_REFRESH_REQUIRED",
  );
  expect(f.writes()).toHaveLength(1);
  expect(await readFile(path.join(f.cwd, "safe.txt"), "utf8")).toBe("new external authored text\n");
  expect((await f.remote("rev-parse", page.ref)).trim()).toBe(f.tagOid);
});

test("final service delivery rechecks current Owner and exact source context without repeating the effect", async () => {
  const f = await fixture();
  const result = await f.owner.execute(f.context, operation(await f.preview()));
  f.allow(false);
  await expect(f.owner.confirmDelivery(f.context, result)).rejects.toThrow(
    "RESULT_UNKNOWN_REFRESH_REQUIRED",
  );
  f.allow(true);
  await expect(
    f.owner.confirmDelivery({ ...f.context, stateToken: "another" }, result),
  ).rejects.toThrow("RESULT_UNKNOWN_REFRESH_REQUIRED");
  expect(f.writes()).toHaveLength(1);
});

test("malformed and oversized advertisements refuse a public projection; disposal and source replacement retire selections", async () => {
  const f = await fixture();
  f.advertisement(`${f.context.head}\trefs/heads/other\n`);
  await expect(f.preview()).rejects.toThrow("INVALID_ADVERTISEMENT");
  f.advertisement("a".repeat(65537));
  await expect(f.preview()).rejects.toThrow("OUTPUT_LIMIT");
  f.advertisement(null);
  const page = await f.preview();
  await expect(
    f.owner.execute({ ...f.context, stateToken: "changed" }, operation(page)),
  ).rejects.toThrow("STALE");
  f.owner.dispose();
  await expect(f.owner.confirmReadDelivery(f.context, page)).rejects.toThrow("DENIED");
  expect(f.writes()).toHaveLength(0);
});

test("a URL rewrite installed during the last preservation await refuses before any push", async () => {
  const f = await fixture();
  const other = path.join(f.root, "other.git");
  await f.git("init", "--bare", other);
  const page = await f.preview();
  let beforeCount = 0;
  f.before(async () => {
    beforeCount += 1;
    if (beforeCount === 2) await f.git("config", `url.${other}.insteadOf`, f.bare);
  });
  await expect(f.owner.execute(f.context, operation(page))).rejects.toThrow(
    "DESTINATION_UNAVAILABLE",
  );
  expect(beforeCount).toBe(2);
  expect(f.writes()).toHaveLength(0);
  expect(await f.remote("for-each-ref", "--format=%(refname)", page.ref)).toBe("");
  expect(await f.git("--git-dir", other, "for-each-ref", "--format=%(refname)")).toBe("");
});

test("a parent edit during final delivery metadata reads yields unknown after exactly one push and retains authored bytes", async () => {
  const f = await fixture();
  const result = await f.owner.execute(f.context, operation(await f.preview()));
  let armed = false;
  let edits = 0;
  f.after(async () => {
    armed = true;
  });
  f.afterMetadata(async (args) => {
    if (armed && args.includes("cat-file") && edits === 0) {
      edits += 1;
      await writeFile(path.join(f.cwd, "safe.txt"), "authored during final metadata\n");
    }
  });
  await expect(f.owner.confirmDelivery(f.context, result)).rejects.toThrow(
    "RESULT_UNKNOWN_REFRESH_REQUIRED",
  );
  expect(edits).toBe(1);
  expect(f.writes()).toHaveLength(1);
  expect(await readFile(path.join(f.cwd, "safe.txt"), "utf8")).toBe(
    "authored during final metadata\n",
  );
  expect((await f.remote("rev-parse", result.ref)).trim()).toBe(f.tagOid);
});

test("final service observation changing inherited config cannot deliver an old destination after one push", async () => {
  const f = await fixture();
  const result = await f.owner.execute(f.context, operation(await f.preview()));
  const authored = '[url "https://elsewhere.invalid/"]\n\tinsteadOf = https://retained.invalid/\n';
  f.after(async () => {
    await writeFile(f.emptyConfig, authored);
  });
  await expect(f.owner.confirmDelivery(f.context, result)).rejects.toThrow(
    "RESULT_UNKNOWN_REFRESH_REQUIRED",
  );
  expect(f.writes()).toHaveLength(1);
  expect(await readFile(f.emptyConfig, "utf8")).toBe(authored);
  expect((await f.remote("rev-parse", result.ref)).trim()).toBe(f.tagOid);
});

test("retained delivery rejects a late config edit without another Git command or effect", async () => {
  const f = await fixture();
  const result = await f.owner.execute(f.context, operation(await f.preview()));
  await f.owner.confirmDelivery(f.context, result);
  const before = f.calls.length;
  await writeFile(f.emptyConfig, "[user]\n\tname = Authored after final Git\n");
  await expect(f.owner.confirmRetainedDelivery(f.context, result)).rejects.toThrow(
    "RESULT_UNKNOWN_REFRESH_REQUIRED",
  );
  expect(f.calls).toHaveLength(before);
  expect(f.writes()).toHaveLength(1);
  expect(await readFile(f.emptyConfig, "utf8")).toContain("Authored after final Git");
});

test("retained preview rejects changed global config before any push without rereading Git", async () => {
  const f = await fixture();
  const page = await f.preview();
  const before = f.calls.length;
  await writeFile(f.emptyConfig, "[user]\n\tname = Changed global value\n");
  await expect(f.owner.confirmRetainedReadDelivery(f.context, page)).rejects.toThrow("STALE");
  expect(f.calls).toHaveLength(before);
  expect(f.writes()).toHaveLength(0);
});

test.each(["remotes", "branches"] as const)(
  "refuses actual legacy %s remote fallback before contacting its destination",
  async (directory) => {
    const f = await fixture();
    await f.git("config", "--unset-all", "remote.origin.url");
    const folder = path.join(f.context.gitDir, directory);
    await mkdir(folder, { recursive: true });
    const file = path.join(folder, "origin");
    await writeFile(file, directory === "remotes" ? `URL: ${f.bare}\n` : `${f.bare}#main\n`);
    // This is a real accepted Git fallback, not an invalid remote-name fixture.
    expect((await f.git("remote", "get-url", "--push", "--all", "origin")).trim()).toBe(f.bare);
    await expect(f.preview()).rejects.toThrow("DESTINATION_UNAVAILABLE");
    expect(f.networkCalls).toHaveLength(0);
    expect(f.writes()).toHaveLength(0);
  },
);

test("an empty configured URL reset cannot conceal legacy remote fallback", async () => {
  const f = await fixture();
  await f.git("config", "--add", "remote.origin.url", "");
  const folder = path.join(f.context.gitDir, "remotes");
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, "origin"), `URL: ${f.bare}\n`);
  expect((await f.git("remote", "get-url", "--push", "--all", "origin")).trim()).toBe(f.bare);
  await expect(f.preview()).rejects.toThrow("DESTINATION_UNAVAILABLE");
  expect(f.networkCalls).toHaveLength(0);
});

test("late removal of a configured URL in favor of legacy fallback reports unknown and retains the authored change", async () => {
  const f = await fixture();
  const result = await f.owner.execute(f.context, operation(await f.preview()));
  const folder = path.join(f.context.gitDir, "remotes");
  await mkdir(folder, { recursive: true });
  const file = path.join(folder, "origin"),
    authored = `URL: ${path.join(f.root, "other.git")}\n`;
  let observations = 0;
  f.after(async () => {
    if (++observations === 2) {
      await f.git("config", "--unset-all", "remote.origin.url");
      await writeFile(file, authored);
    }
  });
  await expect(f.owner.confirmDelivery(f.context, result)).rejects.toThrow(
    "RESULT_UNKNOWN_REFRESH_REQUIRED",
  );
  expect(observations).toBe(2);
  expect(f.writes()).toHaveLength(1);
  expect(await readFile(file, "utf8")).toBe(authored);
  expect((await f.remote("rev-parse", result.ref)).trim()).toBe(f.tagOid);
});
