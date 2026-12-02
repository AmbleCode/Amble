import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { Session } from "../../../server/session.js";
import { mirrorCheckpointContext } from "./test-session-context.js";
import { SessionAuthorization } from "../../../server/authorization/index.js";
import {
  createExplorerEntry,
  deleteRegularExplorerFile,
  getExplorerFileVersion,
  importExplorerFile,
} from "../../../server/file-explorer/service.js";
import type { CloudCheckpointHostPort, CheckpointRestoreAuthority } from "./index.js";

const temporary: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const directory of temporary.splice(0)) {
    if (
      path.dirname(directory) !== path.resolve(os.tmpdir()) ||
      !path.basename(directory).startsWith("amble-restore-fence-")
    )
      throw new Error("fixture cleanup target rejected");
    await fs.rm(directory, { recursive: true, force: true });
  }
});

async function createFixtureRoot() {
  const directory = await fs.mkdtemp(path.join(path.resolve(os.tmpdir()), "amble-restore-fence-"));
  temporary.push(directory);
  await fs.writeFile(path.join(directory, "app.ts"), "original work");
  return directory;
}

/** Execute under the actual Session issuer, with injected host grant/registries.
 * No renderer boolean or fabricated current=true bypass is passed to the gateway. */
async function withAuthority<T>(
  root: string,
  body: (authority: CheckpointRestoreAuthority, revoke: () => void) => Promise<T>,
): Promise<T> {
  const session: Session = Object.create(Session.prototype);
  const grant = new AbortController();
  const request = new AbortController();
  let value!: T;
  let called = false;
  const port: CloudCheckpointHostPort = {
    close: async () => {},
    async request(context) {
      const authority = await context.acquireRestoreAuthority?.();
      expect(authority).toBeTruthy();
      expect(authority!.current()).toBe(true);
      called = true;
      value = await body(authority!, () => grant.abort());
      return {
        action: "status",
        data: {
          continuous: { enabled: false, intervalMs: null, paths: [], lastError: null },
          lastSuccessfulSync: null,
        },
      };
    },
  };
  Object.assign(session, {
    authorization: new SessionAuthorization(["workspace.write"]),
    cloudCheckpoints: port,
    isRemote: true,
    principalId: "device",
    isCleanedUp: false,
    viewerDesktop: false,
    revalidatePrincipal: () => ({
      permissions: ["workspace.write"],
      developer: { projectIds: ["project"] },
    }),
    harnessLifetime: grant,
    delivery: { requestSignal: request.signal },
    emit: vi.fn(),
    workspaceRegistry: {
      get: async () => ({
        workspaceId: "workspace",
        projectId: "project",
        cwd: root,
        archivedAt: null,
      }),
      subscribeToMutations: () => () => {},
    },
    projectRegistry: {
      get: async () => ({ projectId: "project", rootPath: root, archivedAt: null }),
      subscribeToMutations: () => () => {},
    },
  });
  mirrorCheckpointContext(session);
  await (
    session as unknown as { dispatchCloudCheckpointMessage(message: unknown): Promise<void> }
  ).dispatchCloudCheckpointMessage({
    type: "cloud.checkpoint.request",
    requestId: "restore-fence-test",
    request: { action: "status", workspaceId: "workspace", cloudComputerId: "cloud" },
  });
  expect(called).toBe(true);
  return value;
}

test.each(["replace", "create", "delete"] as const)(
  "host retirement during the last gateway stat prevents %s",
  async (kind) => {
    const directory = await createFixtureRoot();
    const target = path.join(directory, kind === "create" ? "new.ts" : "app.ts");
    const version = await getExplorerFileVersion({ root: directory, relativePath: "app.ts" });
    if (version.status !== "ready") throw new Error("fixture version unavailable");
    await withAuthority(directory, async (authority, revoke) => {
      let authorizeCalls = 0,
        held = false;
      let release!: () => void;
      const pending = new Promise<void>((resolve) => {
        release = resolve;
      });
      const authorizeWrite = Object.assign(
        async () => {
          authorizeCalls++;
          return authority.current();
        },
        { current: () => authority.current() },
      );
      const hold = async (file: unknown) => {
        if (!held && String(file) === target && authorizeCalls >= 2) {
          held = true;
          await pending;
        }
      };
      if (kind === "replace") {
        const original = fs.stat.bind(fs);
        vi.spyOn(fs, "stat").mockImplementation((async (...args: Parameters<typeof fs.stat>) => {
          const result = await original(...args);
          await hold(args[0]);
          return result;
        }) as typeof fs.stat);
      } else {
        const original = fs.lstat.bind(fs);
        vi.spyOn(fs, "lstat").mockImplementation((async (...args: Parameters<typeof fs.lstat>) => {
          try {
            const result = await original(...args);
            await hold(args[0]);
            return result;
          } catch (error) {
            await hold(args[0]);
            throw error;
          }
        }) as typeof fs.lstat);
      }
      const rename = vi.spyOn(fs, "rename"),
        link = vi.spyOn(fs, "link"),
        unlink = vi.spyOn(fs, "unlink");
      const mkdir = vi.spyOn(fs, "mkdir"),
        open = vi.spyOn(fs, "open");
      const applying =
        kind === "delete"
          ? deleteRegularExplorerFile({
              root: directory,
              relativePath: "app.ts",
              expectedRevision: version.revision,
              authorizeWrite,
            })
          : importExplorerFile({
              root: directory,
              relativePath: kind === "create" ? "new.ts" : "app.ts",
              expectedRevision: kind === "create" ? null : version.revision,
              contentBase64: Buffer.from("returned cloud work").toString("base64"),
              authorizeWrite,
            });
      try {
        await vi.waitFor(() => expect(held).toBe(true), { timeout: 1500 });
        const openedBeforeRetirement = open.mock.calls.length;
        revoke();
        expect(authority.current()).toBe(false);
        release();
        expect((await applying).status).toBe(kind === "delete" ? "denied" : "error");
        expect(open.mock.calls.length).toBe(openedBeforeRetirement);
        expect(rename.mock.calls.filter((call) => String(call[1]) === target)).toHaveLength(0);
        expect(link.mock.calls.filter((call) => String(call[1]) === target)).toHaveLength(0);
        expect(unlink.mock.calls.filter((call) => String(call[0]) === target)).toHaveLength(0);
        expect(
          mkdir.mock.calls.filter((call) => String(call[0]).startsWith(directory + path.sep)),
        ).toHaveLength(0);
        expect(await fs.readFile(path.join(directory, "app.ts"), "utf8")).toBe("original work");
        expect(await fs.readdir(directory)).toEqual(["app.ts"]);
      } finally {
        release();
        await applying.catch(() => undefined);
      }
    });
  },
);

test.each(["replace", "create"] as const)(
  "retirement during initial import version lookup prevents temporary source writes: %s",
  async (kind) => {
    const directory = await createFixtureRoot();
    const target = path.join(directory, kind === "create" ? "new.ts" : "app.ts");
    const version = await getExplorerFileVersion({ root: directory, relativePath: "app.ts" });
    if (version.status !== "ready") throw new Error("fixture version unavailable");
    await withAuthority(directory, async (authority, revoke) => {
      let authorized = false,
        held = false,
        release!: () => void;
      const pending = new Promise<void>((resolve) => {
        release = resolve;
      });
      const authorizeWrite = Object.assign(
        async () => {
          authorized = true;
          return authority.current();
        },
        { current: () => authority.current() },
      );
      const original = fs.lstat.bind(fs);
      const hold = async (file: unknown) => {
        if (authorized && !held && String(file) === target) {
          held = true;
          await pending;
        }
      };
      vi.spyOn(fs, "lstat").mockImplementation((async (...args: Parameters<typeof fs.lstat>) => {
        try {
          const result = await original(...args);
          await hold(args[0]);
          return result;
        } catch (error) {
          await hold(args[0]);
          throw error;
        }
      }) as typeof fs.lstat);
      const open = vi.spyOn(fs, "open"),
        rename = vi.spyOn(fs, "rename"),
        link = vi.spyOn(fs, "link");
      const applying = importExplorerFile({
        root: directory,
        relativePath: kind === "create" ? "new.ts" : "app.ts",
        expectedRevision: kind === "create" ? null : version.revision,
        contentBase64: Buffer.from("returned cloud work").toString("base64"),
        authorizeWrite,
      });
      try {
        await vi.waitFor(() => expect(held).toBe(true), { timeout: 1500 });
        revoke();
        release();
        expect((await applying).status).toBe("error");
        expect(open).not.toHaveBeenCalled();
        expect(rename).not.toHaveBeenCalled();
        expect(link).not.toHaveBeenCalled();
        expect(await fs.readFile(path.join(directory, "app.ts"), "utf8")).toBe("original work");
        expect(await fs.readdir(directory)).toEqual(["app.ts"]);
      } finally {
        release();
        await applying.catch(() => undefined);
      }
    });
  },
);

test("retirement during an admitted temporary open prevents writing checkpoint bytes", async () => {
  const directory = await createFixtureRoot();
  await withAuthority(directory, async (authority, revoke) => {
    let held = false,
      release!: () => void;
    let writes: unknown;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const original = fs.open.bind(fs);
    vi.spyOn(fs, "open").mockImplementation((async (...args: Parameters<typeof fs.open>) => {
      const handle = await original(...args);
      if (!held && path.basename(String(args[0])).startsWith(".amble-import-")) {
        writes = vi.spyOn(handle, "writeFile");
        held = true;
        await pending;
      }
      return handle;
    }) as typeof fs.open);
    const authorizeWrite = Object.assign(async () => authority.current(), {
      current: () => authority.current(),
    });
    const applying = importExplorerFile({
      root: directory,
      relativePath: "new.ts",
      expectedRevision: null,
      contentBase64: Buffer.from("returned cloud work").toString("base64"),
      authorizeWrite,
    });
    try {
      await vi.waitFor(() => expect(held).toBe(true), { timeout: 1500 });
      revoke();
      release();
      expect((await applying).status).toBe("error");
      expect(writes).not.toHaveBeenCalled();
      expect(await fs.readdir(directory)).toEqual(["app.ts"]);
    } finally {
      release();
      await applying.catch(() => undefined);
    }
  });
});

test.each(["directory", "file"] as const)(
  "host retirement inside the final awaited create authorizer prevents %s creation",
  async (kind) => {
    const directory = await createFixtureRoot();
    await withAuthority(directory, async (authority, revoke) => {
      let entered = false,
        authorizeCalls = 0,
        release!: () => void;
      const pending = new Promise<void>((resolve) => {
        release = resolve;
      });
      const authorizeWrite = Object.assign(
        async () => {
          const admittedBeforeAwait = authority.current();
          if (++authorizeCalls === 2) {
            entered = true;
            await pending;
          }
          return admittedBeforeAwait;
        },
        { current: () => authority.current() },
      );
      const mkdir = vi.spyOn(fs, "mkdir"),
        open = vi.spyOn(fs, "open");
      const creating = createExplorerEntry({
        root: directory,
        parentPath: ".",
        name: "returned-entry",
        kind,
        authorizeWrite,
      });
      try {
        await vi.waitFor(() => expect(entered).toBe(true), { timeout: 1500 });
        revoke();
        release();
        expect((await creating).status).toBe("error");
        expect(mkdir).not.toHaveBeenCalled();
        expect(open).not.toHaveBeenCalled();
        expect(await fs.readdir(directory)).toEqual(["app.ts"]);
      } finally {
        release();
        await creating.catch(() => undefined);
      }
    });
  },
);

test("an unchanged Session grant still supports exclusive create and a revision-checked delete", async () => {
  const directory = await createFixtureRoot();
  await withAuthority(directory, async (authority) => {
    const authorizeWrite = Object.assign(async () => authority.current(), {
      current: () => authority.current(),
    });
    expect(
      (
        await importExplorerFile({
          root: directory,
          relativePath: "new.ts",
          expectedRevision: null,
          contentBase64: Buffer.from("new work").toString("base64"),
          authorizeWrite,
        })
      ).status,
    ).toBe("imported");
    const version = await getExplorerFileVersion({ root: directory, relativePath: "new.ts" });
    if (version.status !== "ready") throw new Error("new version unavailable");
    expect(
      (
        await deleteRegularExplorerFile({
          root: directory,
          relativePath: "new.ts",
          expectedRevision: "stale",
          authorizeWrite,
        })
      ).status,
    ).toBe("conflict");
    expect(
      (
        await deleteRegularExplorerFile({
          root: directory,
          relativePath: "new.ts",
          expectedRevision: version.revision,
          authorizeWrite,
        })
      ).status,
    ).toBe("deleted");
    expect(await fs.readFile(path.join(directory, "app.ts"), "utf8")).toBe("original work");
  });
});
