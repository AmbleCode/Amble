import { createHash } from "node:crypto";
import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  CHECKPOINT_CODES,
  CloudCheckpointError,
  CloudProjectSync,
  createControlSyncGrantPort,
  createFileSyncConsentStore,
  createFileSyncGrantCredentialStore,
  createRegistryRestoreAuthority,
  scanProjectFiles,
  syncPathExclusion,
  validateCheckpointBundle,
  type CheckpointBundle,
  type CheckpointFilesystem,
  type CheckpointScope,
  type CheckpointStore,
  type CheckpointSyncReceipt,
  type ProjectSyncGrant,
  type SyncConsent,
  type SyncScanResult,
} from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const digest = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
const directories: string[] = [];
const engines: CloudProjectSync[] = [];
afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.close()));
  await Promise.all(directories.splice(0).map((dir) => removeTempDir(dir)));
});
async function temp(): Promise<string> {
  const dir = await createTempDir("amble-sync-", { cleanup: "manual" });
  directories.push(dir);
  return dir;
}

describe("project file discovery", () => {
  test("applies mandatory exclusions that .gitignore negation cannot re-include", () => {
    expect(syncPathExclusion("src/app.ts")).toBeNull();
    expect(syncPathExclusion(".env")).toBe("secret");
    expect(syncPathExclusion("config/.env.local")).toBe("secret");
    expect(syncPathExclusion("certs/server.pem")).toBe("secret");
    expect(syncPathExclusion("infra/prod.tfstate")).toBe("secret");
    expect(syncPathExclusion("node_modules/x/index.js")).toBe("excluded");
    expect(syncPathExclusion("dist/main.js")).toBe("excluded");
    expect(syncPathExclusion("photos/.DS_Store")).toBe("excluded");
    expect(syncPathExclusion("Thumbs.db")).toBe("excluded");
    expect(syncPathExclusion(".git/config")).toBe("excluded");
    expect(syncPathExclusion("aux.txt")).toBe("unsupported_name");
  });

  test("walks a non-Git project without following links and reports what it skipped", async () => {
    const root = await temp();
    const outside = await temp();
    await mkdir(path.join(root, "src"), { recursive: true });
    await mkdir(path.join(root, "node_modules", "dep"), { recursive: true });
    await writeFile(path.join(root, "src", "app.ts"), "export {};\n");
    await writeFile(path.join(root, "README.md"), "# app\n");
    await writeFile(path.join(root, ".env"), "KEY=1\n");
    await writeFile(path.join(root, "server.pem"), "x\n");
    await writeFile(path.join(root, ".DS_Store"), "x");
    await writeFile(path.join(root, "node_modules", "dep", "index.js"), "x");
    await writeFile(path.join(root, "big.txt"), "x".repeat(64));
    await writeFile(path.join(outside, "stolen.ts"), "secret\n");
    await symlink(outside, path.join(root, "linked"), "junction");

    const result = await scanProjectFiles({
      root,
      maxFileBytes: 32,
      listGitFiles: async () => null,
    });
    expect(result.source).toBe("walk");
    expect(result.overLimit).toBe(false);
    expect(result.files.map((file) => file.path)).toEqual(["README.md", "src/app.ts"]);
    const reasons = Object.fromEntries(result.notSynced.map((entry) => [entry.path, entry.reason]));
    expect(reasons).toMatchObject({
      ".env": "secret",
      "server.pem": "secret",
      ".DS_Store": "excluded",
      "big.txt": "oversized",
      linked: "symlink",
    });
    // Excluded directories are pruned, not enumerated.
    expect(reasons["node_modules/dep/index.js"]).toBeUndefined();
  });

  test("treats a listed path under a linked directory as a link and never reads through it", async () => {
    const root = await temp();
    const outside = await temp();
    await writeFile(path.join(outside, "stolen.ts"), "secret\n");
    await symlink(outside, path.join(root, "linked"), "junction");
    const result = await scanProjectFiles({
      root,
      listGitFiles: async () => ["linked/stolen.ts", "../../escape.ts"],
    });
    expect(result.files).toEqual([]);
    expect(result.notSynced).toEqual(
      expect.arrayContaining([
        { path: "linked/stolen.ts", reason: "symlink" },
        { path: "../../escape.ts", reason: "unsupported_name" },
      ]),
    );
  });

  test("reports over limit instead of silently truncating", async () => {
    const root = await temp();
    for (const name of ["a.ts", "b.ts", "c.ts"]) await writeFile(path.join(root, name), name);
    const result = await scanProjectFiles({ root, maxFiles: 2, listGitFiles: async () => null });
    expect(result.overLimit).toBe(true);
    expect(result.files.map((file) => file.path)).toEqual(["a.ts", "b.ts"]);
    expect(result.notSynced).toEqual([{ path: "c.ts", reason: "over_limit" }]);
  });
});

describe("durable sync consent", () => {
  const input = {
    accountPrincipalId: "account",
    sourceHostId: "host",
    cloudComputerId: "cloud",
    projectId: "project",
    workspaceId: "workspace",
    now: Date.parse("2026-11-07T12:00:00Z"),
  };

  test("is idempotent, persists, and replaces consent for another cloud computer", async () => {
    const directory = await temp();
    const revoked = vi.fn();
    const store = createFileSyncConsentStore({ directory, onRevoke: revoked });
    const first = await store.grant(input);
    expect((await store.grant(input)).consentId).toBe(first.consentId);
    const reopened = createFileSyncConsentStore({ directory });
    expect((await reopened.list()).map((c) => c.consentId)).toEqual([first.consentId]);

    const moved = await store.grant({ ...input, cloudComputerId: "cloud-2" });
    expect(moved.consentId).not.toBe(first.consentId);
    expect(revoked).toHaveBeenCalledWith([first], "cloud_computer_changed");
    expect((await store.list()).map((c) => c.cloudComputerId)).toEqual(["cloud-2"]);
  });

  test("fails closed on an unreadable record rather than treating it as empty", async () => {
    const directory = await temp();
    await writeFile(path.join(directory, "consents.json"), "{not json");
    const store = createFileSyncConsentStore({ directory });
    await expect(store.list()).rejects.toMatchObject({ code: CHECKPOINT_CODES.UNAVAILABLE });
    await expect(store.grant(input)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.UNAVAILABLE,
    });
    expect(await readFile(path.join(directory, "consents.json"), "utf8")).toBe("{not json");
  });
});

const grantScope: CheckpointScope = {
  principalId: "account",
  projectId: "cloud-project",
  workspaceId: "cloud-workspace",
  cloudComputerId: "cloud",
};
const git = { head: "a".repeat(40), branch: "main", dirty: true, statusHash: digest("s") };

function cloudReturn(
  base: CheckpointBundle,
  changes: Record<string, string | null>,
): CheckpointBundle {
  const contents = { ...base.contents };
  const files = new Map(base.manifest.files.map((f) => [f.path, f]));
  for (const [file, content] of Object.entries(changes)) {
    if (content === null) {
      files.set(file, { path: file, bytes: 0, sha256: null });
      delete contents[file];
    } else {
      contents[file] = Buffer.from(content).toString("base64");
      files.set(file, { path: file, bytes: Buffer.byteLength(content), sha256: digest(content) });
    }
  }
  const sorted = [...files.values()].sort((a, b) => a.path.localeCompare(b.path, "en"));
  const manifest = {
    ...base.manifest,
    createdAt: "2026-11-07T13:00:00.000Z",
    parentRevision: base.revision,
    files: sorted,
    totalBytes: sorted.reduce((n, f) => n + f.bytes, 0),
  };
  return validateCheckpointBundle({
    revision: digest(JSON.stringify(manifest)),
    manifest,
    contents,
    continuationText: null,
  });
}

async function engineFixture(
  options: {
    grants?: boolean;
    overLimit?: boolean;
    restore?: boolean;
    adopt?: (consentId: string) => void;
    release?: (consentId: string) => void;
  } = {},
) {
  const consentDirectory = await temp();
  const consents = createFileSyncConsentStore({ directory: consentDirectory });
  const files = new Map<string, { content: Uint8Array; revision: string }>();
  let sequence = 0;
  const edit = (file: string, content: string | null) => {
    if (content === null) files.delete(file);
    else files.set(file, { content: Buffer.from(content), revision: String(++sequence) });
  };
  edit("app.ts", "export const value = 1;\n");
  edit("other.ts", "export const other = 1;\n");
  const filesystem: CheckpointFilesystem = {
    identity: async () => "root",
    read: async (_scope, file) => files.get(file) ?? null,
    git: async () => git,
    apply: async (input) => {
      if (!(await input.authorize()) || input.authorize.current?.() !== true) return "denied";
      if ((files.get(input.path)?.revision ?? null) !== input.expectedRevision) return "conflict";
      edit(input.path, input.content === null ? null : Buffer.from(input.content).toString());
      return "applied";
    },
  };
  const bundles = new Map<string, CheckpointBundle>();
  const store: CheckpointStore = {
    put: async (bundle) => void bundles.set(bundle.revision, bundle),
    get: async (revision) => bundles.get(revision) ?? null,
    getSync: async () => null,
    setSync: async () => undefined,
  };
  const broker = new Map<string, CheckpointBundle>();
  let latest: CheckpointSyncReceipt | null = null;
  const uploads: CheckpointBundle[] = [];
  let scopeOverride: CheckpointScope | null = null;
  let webAccess = true;
  let signedIn: string | null | undefined = "account";
  let cloudSwitch = true;
  const grant = (): ProjectSyncGrant => ({
    scope: scopeOverride ?? grantScope,
    transport: {
      put: async (_scope, bundle) => {
        uploads.push(bundle);
        broker.set(bundle.revision, bundle);
        latest = { revision: bundle.revision, syncedAt: new Date().toISOString() };
        return { revision: bundle.revision };
      },
      get: async (_scope, revision) => broker.get(revision)!,
      latest: async () => latest,
    },
    authorize: async () => true,
    ...(options.restore === false
      ? {}
      : {
          acquireRestoreAuthority: async () => ({
            signal: new AbortController().signal,
            current: () => true,
            dispose: () => undefined,
          }),
        }),
  });
  let onChange: (() => void) | null = null;
  const unwatch = vi.fn();
  const scan = async (): Promise<SyncScanResult> => ({
    files: [...files.keys()].sort().map((file) => ({ path: file, bytes: 1 })),
    notSynced: [{ path: ".env", reason: "secret" }],
    overLimit: options.overLimit === true,
    source: "git",
  });
  const engine = new CloudProjectSync({
    hostId: "host",
    consents,
    ...(options.grants === false
      ? {}
      : {
          grants: {
            resolve: async () => grant(),
            ...(options.adopt
              ? { adopt: (consent: SyncConsent) => options.adopt!(consent.consentId) }
              : {}),
            ...(options.release
              ? { release: async (consent: SyncConsent) => options.release!(consent.consentId) }
              : {}),
          },
        }),
    store,
    webAccessEnabled: () => webAccess,
    signedInAccountId: () => signedIn,
    cloudSwitchEnabled: () => cloudSwitch,
    resolveWorkspace: async (id) =>
      id === "workspace" ? { projectId: "project", root: "/project", revision: "r1" } : null,
    listWorkspaces: async () => [
      { workspaceId: "workspace", projectId: "project", name: "App", lastOpenedAt: Date.now() },
      { workspaceId: "missing", projectId: "gone", name: "Gone", lastOpenedAt: Date.now() },
    ],
    scan,
    watch: async (_root, callback) => {
      onChange = callback;
      return unwatch;
    },
    createFilesystem: () => filesystem,
    timings: { debounceMs: 1, minIntervalMs: 0, reconcileMs: 3_600_000, retryMs: 3_600_000 },
  });
  engines.push(engine);
  const target = { workspaceId: "workspace", cloudComputerId: "cloud" };
  return {
    engine,
    consents,
    files,
    edit,
    uploads,
    broker,
    target,
    unwatch,
    change: () => onChange?.(),
    setLatest: (value: CheckpointSyncReceipt | null) => {
      latest = value;
    },
    setScope: (value: CheckpointScope) => {
      scopeOverride = value;
    },
    webAccessOff: () => {
      webAccess = false;
    },
    signOut: () => {
      signedIn = null;
    },
    setSignedIn: (accountId: string | null | undefined) => {
      signedIn = accountId;
    },
    switchOff: () => {
      cloudSwitch = false;
    },
    enable: (extra: Partial<{ cloudComputerId: string; accountPrincipalId: string }> = {}) =>
      engine.enable({
        ...target,
        accountPrincipalId: "account",
        ...extra,
        ...(options.adopt
          ? {
              grantCredential: {
                token: "lsg_" + "t".repeat(40),
                grantId: "grant-1",
                expiresAt: "2026-12-07T12:00:00Z",
                renewAfter: "2026-11-30T12:00:00Z",
              },
            }
          : {}),
      }),
    settled: (state: string) =>
      vi.waitFor(() => expect(engine.status(target).state).toBe(state), { timeout: 5000 }),
  };
}

describe("automatic project sync", () => {
  test("stays unavailable without a durable grant and never claims up to date", async () => {
    const f = await engineFixture({ grants: false });
    expect(f.engine.available).toBe(false);
    await f.enable();
    await f.settled("unavailable");
    expect(f.engine.status(f.target).lastVerifiedSync).toBeNull();
    expect(f.uploads).toHaveLength(0);
  });

  test("discovers approved projects only and recommends recent ones", async () => {
    const f = await engineFixture();
    const projects = await f.engine.discoverProjects();
    expect(projects.map((p) => [p.workspaceId, p.recommended, p.state])).toEqual([
      ["workspace", true, "off"],
    ]);
  });

  test("seeds once consented, reports a verified receipt and pushes watched edits", async () => {
    const f = await engineFixture();
    await f.enable();
    await f.settled("up_to_date");
    const report = f.engine.status(f.target);
    expect(report.lastVerifiedSync?.revision).toBe(f.uploads[0]!.revision);
    expect(report.syncedFiles).toBe(2);
    expect(report.notSynced).toMatchObject({ total: 1, secret: 1 });
    expect((await f.consents.list())[0]?.departureRevision).toBe(f.uploads[0]!.revision);

    f.edit("app.ts", "export const value = 2;\n");
    f.edit("new.ts", "export const added = 1;\n");
    f.edit("other.ts", null);
    f.change();
    await vi.waitFor(() => expect(f.uploads).toHaveLength(2), { timeout: 5000 });
    await f.settled("up_to_date");
    const second = f.uploads[1]!;
    expect(second.manifest.parentRevision).toBe(f.uploads[0]!.revision);
    expect(second.manifest.files.find((file) => file.path === "other.ts")?.sha256).toBeNull();
    expect(second.contents["new.ts"]).toBeDefined();
  });

  test("applies a non-conflicting cloud return before pushing again", async () => {
    const f = await engineFixture();
    await f.enable();
    await f.settled("up_to_date");
    const departure = f.uploads[0]!;
    const cloud = cloudReturn(departure, { "app.ts": "export const value = 'cloud';\n" });
    f.broker.set(cloud.revision, cloud);
    f.setLatest({ revision: cloud.revision, syncedAt: new Date().toISOString() });
    f.change();
    await vi.waitFor(() => expect(f.uploads).toHaveLength(2), { timeout: 5000 });
    expect(Buffer.from(f.files.get("app.ts")!.content).toString()).toBe(
      "export const value = 'cloud';\n",
    );
    expect(f.uploads[1]!.manifest.parentRevision).toBe(cloud.revision);
    await f.settled("up_to_date");
  });

  test("keeps conflicts for review and refuses resume without a completed review", async () => {
    const f = await engineFixture();
    await f.enable();
    await f.settled("up_to_date");
    const departure = f.uploads[0]!;
    const cloud = cloudReturn(departure, { "app.ts": "export const value = 'cloud';\n" });
    f.broker.set(cloud.revision, cloud);
    f.setLatest({ revision: cloud.revision, syncedAt: new Date().toISOString() });
    f.edit("app.ts", "export const value = 'local';\n");
    f.change();
    await f.settled("conflicts");
    const report = f.engine.status(f.target);
    expect(report.conflicts).toEqual(["app.ts"]);
    expect(report.returnRevision).toBe(cloud.revision);
    expect(Buffer.from(f.files.get("app.ts")!.content).toString()).toBe(
      "export const value = 'local';\n",
    );

    await expect(f.engine.resume(f.target)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.REVIEW_REQUIRED,
    });
    expect(f.engine.status(f.target).state).toBe("conflicts");
    expect((await f.consents.list())[0]?.returnRevision).toBeNull();
    expect(f.uploads).toHaveLength(1);

    f.engine.noteReturnReviewed({ ...f.target, returnRevision: "f".repeat(64) });
    await expect(f.engine.resume(f.target)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.REVIEW_REQUIRED,
    });

    f.engine.noteReturnReviewed({ ...f.target, returnRevision: cloud.revision });
    await f.engine.resume(f.target);
    await vi.waitFor(() => expect(f.uploads).toHaveLength(2), { timeout: 5000 });
    expect(f.uploads[1]!.manifest.parentRevision).toBe(cloud.revision);
  });

  test("reports over limit without uploading a partial project", async () => {
    const f = await engineFixture({ overLimit: true });
    await f.enable();
    await f.settled("over_limit");
    expect(f.uploads).toHaveLength(0);
  });

  test("revokes consent and releases the grant when Web Access turns off or the account changes", async () => {
    const released: string[] = [];
    const f = await engineFixture({ release: (id) => released.push(id) });
    await f.enable();
    await f.settled("up_to_date");
    const first = (await f.consents.list())[0]!.consentId;
    f.setScope({ ...grantScope, principalId: "other-account" });
    f.change();
    await vi.waitFor(async () => expect(await f.consents.list()).toEqual([]), { timeout: 5000 });
    expect(f.engine.status(f.target).state).toBe("off");
    expect(f.unwatch).toHaveBeenCalled();
    expect(released).toContain(first);

    const g = await engineFixture({ release: (id) => released.push(id) });
    await g.enable();
    await g.settled("up_to_date");
    const second = (await g.consents.list())[0]!.consentId;
    g.webAccessOff();
    g.change();
    await vi.waitFor(async () => expect(await g.consents.list()).toEqual([]), { timeout: 5000 });
    expect(released).toContain(second);
    await expect(g.enable()).rejects.toMatchObject({ code: CHECKPOINT_CODES.DENIED });
  });

  test("ends every consent when the host signs out or the cloud switch turns off", async () => {
    const released: string[] = [];
    const f = await engineFixture({ release: (id) => released.push(id) });
    await f.enable();
    await f.settled("up_to_date");
    const signedOut = (await f.consents.list())[0]!.consentId;
    f.signOut();
    f.change();
    await vi.waitFor(async () => expect(await f.consents.list()).toEqual([]), { timeout: 5000 });
    expect(released).toContain(signedOut);
    expect(f.engine.status(f.target).state).toBe("off");
    await expect(f.enable()).rejects.toMatchObject({ code: CHECKPOINT_CODES.DENIED });

    const g = await engineFixture({ release: (id) => released.push(id) });
    await g.enable();
    await g.settled("up_to_date");
    const switchedOff = (await g.consents.list())[0]!.consentId;
    g.switchOff();
    g.change();
    await vi.waitFor(async () => expect(await g.consents.list()).toEqual([]), { timeout: 5000 });
    expect(released).toContain(switchedOff);
  });

  test("pauses without revoking while the local sign-in proof is not available yet", async () => {
    const f = await engineFixture();
    await f.enable();
    await f.settled("up_to_date");
    expect(f.uploads).toHaveLength(1);
    // A restart before the desktop re-binds has no local proof, which is not a sign-out.
    f.setSignedIn(undefined);
    f.change();
    await f.settled("paused");
    expect(await f.consents.list()).toHaveLength(1);
    expect(f.engine.status(f.target).code).toBe(CHECKPOINT_CODES.UNAVAILABLE);
    expect(f.uploads).toHaveLength(1);
    f.setSignedIn("account");
    f.change();
    await f.settled("up_to_date");
  });

  test("disable stops sync and removes the consent", async () => {
    const f = await engineFixture();
    await f.enable();
    await f.settled("up_to_date");
    expect((await f.engine.disable(f.target)).state).toBe("off");
    expect(await f.consents.list()).toEqual([]);
    f.edit("app.ts", "changed\n");
    f.change();
    expect(f.uploads).toHaveLength(1);
  });
});

describe("durable grant replacement and background return authority", () => {
  test("enabling for another cloud computer or account releases the old grant first", async () => {
    const events: string[] = [];
    const f = await engineFixture({
      adopt: (id) => events.push(`adopt:${id}`),
      release: (id) => events.push(`release:${id}`),
    });
    await f.enable();
    const first = (await f.consents.list())[0]!.consentId;
    await f.enable({ cloudComputerId: "cloud-2" });
    const second = (await f.consents.list())[0]!;
    expect(second.cloudComputerId).toBe("cloud-2");
    f.setSignedIn("account-b");
    await f.enable({ cloudComputerId: "cloud-2", accountPrincipalId: "account-b" });
    const third = (await f.consents.list())[0]!;
    expect(events).toEqual([
      `adopt:${first}`,
      `release:${first}`,
      `adopt:${second.consentId}`,
      `release:${second.consentId}`,
      `adopt:${third.consentId}`,
    ]);
    // A control grant port refuses consent without the bound durable credential.
    f.setSignedIn("account");
    await expect(
      f.engine.enable({ ...f.target, accountPrincipalId: "account" }),
    ).rejects.toMatchObject({ code: CHECKPOINT_CODES.UNAVAILABLE });
  });

  test("close waits for a tick that revoked its own runner", async () => {
    let releaseStarted!: () => void;
    const started = new Promise<void>((resolve) => (releaseStarted = resolve));
    let finishRelease!: () => void;
    const gate = new Promise<void>((resolve) => (finishRelease = resolve));
    const f = await engineFixture({
      // The fixture awaits what release returns; hold the self-revoking tick open on it.
      release: (() => {
        releaseStarted();
        return gate;
      }) as unknown as (consentId: string) => void,
    });
    await f.enable();
    await f.settled("up_to_date");
    f.webAccessOff();
    f.change();
    await started;
    // The tick removed its runner from the engine before releasing the grant.
    expect(f.engine.status(f.target).state).toBe("off");
    let closed = false;
    const closing = (async () => {
      await f.engine.close();
      closed = true;
    })();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(closed).toBe(false);
    finishRelease();
    await closing;
    expect(closed).toBe(true);
  });

  test("without a restore authority every cloud return waits for review", async () => {
    const f = await engineFixture({ restore: false });
    await f.enable();
    await f.settled("up_to_date");
    const cloud = cloudReturn(f.uploads[0]!, { "app.ts": "export const value = 'cloud';\n" });
    f.broker.set(cloud.revision, cloud);
    f.setLatest({ revision: cloud.revision, syncedAt: new Date().toISOString() });
    f.change();
    await f.settled("conflicts");
    expect(f.engine.status(f.target).code).toBe(CHECKPOINT_CODES.UNAVAILABLE);
    expect(Buffer.from(f.files.get("app.ts")!.content).toString()).toBe(
      "export const value = 1;\n",
    );
  });

  test("registry restore authority retires on a project mutation or a withdrawn owner check", () => {
    const listeners: Array<(mutation: { projectId: string }) => void> = [];
    let owner = true;
    const make = () =>
      createRegistryRestoreAuthority({
        projects: {
          subscribeToMutations: (listener) => {
            listeners.push(listener);
            return () => undefined;
          },
        },
        workspaces: { subscribeToMutations: () => () => undefined },
        projectId: "project",
        workspaceId: "workspace",
        current: () => owner,
      });
    const authority = make();
    expect(authority.current()).toBe(true);
    listeners[0]!({ projectId: "other" });
    expect(authority.current()).toBe(true);
    listeners[0]!({ projectId: "project" });
    expect(authority.current()).toBe(false);
    expect(authority.signal.aborted).toBe(true);
    const second = make();
    owner = false;
    expect(second.current()).toBe(false);
    owner = true;
    expect(second.current()).toBe(false); // Retirement is permanent.
    second.dispose();
  });
});

describe("private grant credential storage", () => {
  const credential = {
    token: "lsg_" + "a".repeat(40),
    grantId: "grant-1",
    expiresAt: "2026-12-07T12:00:00Z",
    renewAfter: "2026-11-30T12:00:00Z",
  };
  const consent: SyncConsent = {
    consentId: "consent-1",
    accountPrincipalId: "account",
    sourceHostId: "host",
    cloudComputerId: "cloud",
    projectId: "project",
    workspaceId: "workspace",
    createdAt: "2026-11-07T12:00:00Z",
    departureRevision: null,
    returnRevision: null,
    syncedPaths: [],
  };

  test("round-trips, refuses tampering and a linked credential file", async () => {
    const directory = await temp();
    const store = createFileSyncGrantCredentialStore(directory);
    expect(store.read("consent-1")).toBeNull();
    store.write("consent-1", credential);
    expect(store.read("consent-1")).toEqual(credential);
    const file = path.join(directory, "consent-1.grant");
    const bytes = await readFile(file);
    bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 0xff;
    await writeFile(file, bytes);
    expect(() => store.read("consent-1")).toThrow(CloudCheckpointError);
    // Ciphertext is bound to its consent id.
    store.write("consent-1", credential);
    await writeFile(path.join(directory, "consent-2.grant"), await readFile(file));
    expect(() => store.read("consent-2")).toThrow(CloudCheckpointError);

    const target = await temp();
    await symlink(target, path.join(directory, "linked.grant"), "junction");
    expect(() => store.read("linked")).toThrow(CloudCheckpointError);
    expect(() => store.write("linked", credential)).toThrow(CloudCheckpointError);
  });

  test("release removes the credential even when self-revoke fails", async () => {
    const credentials = createFileSyncGrantCredentialStore(await temp());
    credentials.write("consent-1", credential);
    const fetch = vi.fn(async () => {
      throw new Error("offline");
    });
    const port = createControlSyncGrantPort({
      endpoint: "https://control.example/",
      credentials,
      resolveBinding: vi.fn(),
      fetch: fetch as unknown as typeof globalThis.fetch,
    });
    await port.release!(consent);
    expect(fetch).toHaveBeenCalledWith(
      "https://control.example/v1/cloud-checkpoint-bindings/revoke",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ authorization: `Bearer ${credential.token}` }),
      }),
    );
    expect(credentials.read("consent-1")).toBeNull();
  });

  test("resolve discards the credential on denial or a different grant", async () => {
    const credentials = createFileSyncGrantCredentialStore(await temp());
    const now = () => Date.parse("2026-11-08T00:00:00Z");
    credentials.write("consent-1", credential);
    const denied = createControlSyncGrantPort({
      endpoint: "https://control.example/",
      credentials,
      resolveBinding: async () => {
        throw new CloudCheckpointError(CHECKPOINT_CODES.DENIED);
      },
      now,
    });
    expect(await denied.resolve(consent)).toBeNull();
    expect(credentials.read("consent-1")).toBeNull();

    credentials.write("consent-1", credential);
    const transient = createControlSyncGrantPort({
      endpoint: "https://control.example/",
      credentials,
      resolveBinding: async () => {
        throw new CloudCheckpointError(CHECKPOINT_CODES.UNAVAILABLE);
      },
      now,
    });
    await expect(transient.resolve(consent)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.UNAVAILABLE,
    });
    expect(credentials.read("consent-1")).toEqual(credential);

    const other = createControlSyncGrantPort({
      endpoint: "https://control.example/",
      credentials,
      resolveBinding: async () =>
        ({ scope: grantScope, automaticSync: { grantId: "grant-other" } }) as never,
      now,
    });
    expect(await other.resolve(consent)).toBeNull();
    expect(credentials.read("consent-1")).toBeNull();
  });
});
