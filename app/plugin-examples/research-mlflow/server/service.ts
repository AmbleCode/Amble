import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, rename, rm } from "node:fs/promises";
import path from "node:path";
import type { PluginHandlerContext, PluginServerContext } from "@amble/plugin/server";
import { z } from "zod";
import * as contracts from "../shared/contracts";
import { fail, MlflowApi, MlflowError, normalizeOrigin } from "./integrations/mlflow";

const stored = z
  .object({
    version: z.literal(1),
    identity: z.string(),
    origin: z.string().max(2048),
    token: z.string().max(4096).optional(),
    revision: contracts.id,
  })
  .strict();
type Config = z.infer<typeof stored>;
type Context = PluginHandlerContext;
type Scope = contracts.Scope;
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const keyOf = (scope: Scope) => hash([scope.projectId, scope.workspaceId]);
const publicConfig = (config: Config | null) => ({
  connection: config
    ? { origin: config.origin, revision: config.revision, authenticated: Boolean(config.token) }
    : null,
});

export function registerMlflow(
  server: Pick<PluginServerContext, "handle" | "host">,
  api = new MlflowApi(),
) {
  const directory = server.host?.dataDirectory;
  const locks = new Map<string, Promise<unknown>>();
  const active = new Map<string, Set<AbortController>>();
  let disposed = false;
  const ensureLive = () => {
    if (disposed) fail("UNAVAILABLE", "The extension has stopped.");
  };
  async function identity(scope: Scope, context: Context) {
    ensureLive();
    let workspace;
    try {
      workspace = await context.amble.workspaces.ref(scope.workspaceId).refresh();
    } catch {
      return fail("SCOPE_DENIED", "Select an available workspace with Owner access.");
    }
    if (
      !workspace ||
      workspace.id !== scope.workspaceId ||
      workspace.projectId !== scope.projectId ||
      workspace.archivingAt
    )
      return fail("SCOPE_DENIED", "Select an active workspace in this project.");
    return hash([
      workspace.id,
      workspace.projectId,
      workspace.projectRootPath,
      workspace.workspaceDirectory ?? workspace.projectRootPath,
    ]);
  }
  async function recheck(scope: Scope, context: Context, expected: string) {
    if ((await identity(scope, context)) !== expected)
      fail("SCOPE_DENIED", "The workspace changed. Reopen Experiments.");
  }
  function file(scope: Scope) {
    if (!directory) return fail("STORAGE", "This host does not provide private plugin storage.");
    return path.join(directory, `mlflow-${keyOf(scope)}.json`);
  }
  async function read(scope: Scope, binding: string): Promise<Config | null> {
    const filename = file(scope);
    try {
      const handle = await open(filename, "r");
      let raw: Buffer;
      try {
        const size = (await handle.stat()).size;
        if (size > 16_384) return fail("STORAGE", "Saved connection exceeds its storage limit.");
        const buffer = Buffer.alloc(16_385);
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
        if (bytesRead > 16_384)
          return fail("STORAGE", "Saved connection exceeds its storage limit.");
        raw = buffer.subarray(0, bytesRead);
      } finally {
        await handle.close();
      }
      const config = stored.parse(JSON.parse(raw.toString("utf8")));
      if (config.identity !== binding)
        return fail(
          "SCOPE_DENIED",
          "Saved connection belongs to a previous workspace location. Configure it again.",
        );
      normalizeOrigin(config.origin);
      return config;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      if (error instanceof MlflowError) throw error;
      return fail("STORAGE", "Cannot read the saved connection. Configure it again.");
    }
  }
  function stop(key: string) {
    for (const controller of active.get(key) ?? []) controller.abort();
  }
  async function serialized<T>(scope: Scope, operation: () => Promise<T>): Promise<T> {
    const key = keyOf(scope);
    const predecessor = locks.get(key) ?? Promise.resolve();
    const next = predecessor.catch(() => {}).then(operation);
    locks.set(key, next);
    try {
      return await next;
    } finally {
      if (locks.get(key) === next) locks.delete(key);
    }
  }
  async function checkRevision(scope: Scope, binding: string, revision: string) {
    const config = await read(scope, binding);
    if (!config || config.revision !== revision)
      return fail("STALE", "The connection changed or was disconnected. Refresh Experiments.");
    return config;
  }
  async function connected<T>(
    input: Scope & { revision: string },
    context: Context,
    operation: (config: Config, signal: AbortSignal) => Promise<T>,
  ) {
    const binding = await identity(input, context);
    const config = await checkRevision(input, binding, input.revision);
    await recheck(input, context, binding);
    const key = keyOf(input),
      controller = new AbortController();
    const requests = active.get(key) ?? new Set<AbortController>();
    if (requests.size >= 8) return fail("BUSY", "Too many tracking requests. Wait and retry.");
    requests.add(controller);
    active.set(key, requests);
    try {
      const result = await operation(config, controller.signal);
      await recheck(input, context, binding);
      await checkRevision(input, binding, input.revision);
      ensureLive();
      if (Buffer.byteLength(JSON.stringify(result)) > 2 * 1024 * 1024)
        return fail("LIMIT", "Combined tracking result exceeds 2 MiB. Compare fewer runs.");
      return result;
    } finally {
      requests.delete(controller);
      if (!requests.size) active.delete(key);
    }
  }

  server.handle(contracts.getStatus, async (input, context) => {
    const binding = await identity(input, context);
    const config = await read(input, binding);
    await recheck(input, context, binding);
    return publicConfig(config);
  });
  server.handle(contracts.configure, (input, context) =>
    serialized(input, async () => {
      const binding = await identity(input, context);
      const origin = normalizeOrigin(input.origin);
      const filename = file(input),
        temporary = `${filename}.${randomUUID()}.tmp`;
      const config: Config = {
        version: 1,
        identity: binding,
        origin,
        revision: randomUUID(),
        ...(input.token ? { token: input.token } : {}),
      };
      try {
        await mkdir(directory!, { recursive: true, mode: 0o700 });
        const handle = await open(temporary, "wx", 0o600);
        try {
          await handle.writeFile(JSON.stringify(config));
        } finally {
          await handle.close();
        }
        await recheck(input, context, binding);
        stop(keyOf(input));
        await rename(temporary, filename);
        await recheck(input, context, binding);
        return publicConfig(config);
      } catch (error) {
        if (error instanceof MlflowError) throw error;
        return fail("STORAGE", "Cannot save this connection on the host.");
      } finally {
        await rm(temporary, { force: true }).catch(() => {});
      }
    }),
  );
  server.handle(contracts.disconnect, (input, context) =>
    serialized(input, async () => {
      const binding = await identity(input, context);
      await checkRevision(input, binding, input.revision);
      await recheck(input, context, binding);
      stop(keyOf(input));
      try {
        await rm(file(input), { force: true });
      } catch {
        return fail("STORAGE", "Cannot remove the saved connection. Refresh before retrying.");
      }
      await recheck(input, context, binding);
      return publicConfig(null);
    }),
  );
  server.handle(contracts.listExperiments, (input, context) =>
    connected(input, context, (config, signal) => api.experiments(config, input.pageToken, signal)),
  );
  server.handle(contracts.listRuns, (input, context) =>
    connected(input, context, (config, signal) =>
      api.runs(config, input.experimentId, input.pageToken, signal),
    ),
  );
  server.handle(contracts.compareRuns, (input, context) =>
    connected(input, context, async (config, signal) => {
      const runs: contracts.Run[] = [];
      for (const runId of input.runIds) {
        await recheck(input, context, config.identity);
        await checkRevision(input, config.identity, input.revision);
        runs.push(await api.run(config, input.experimentId, runId, signal));
      }
      return { runs };
    }),
  );
  server.handle(contracts.metricHistory, (input, context) =>
    connected(input, context, (config, signal) =>
      api.history(
        config,
        input.experimentId,
        input.runId,
        input.metricKey,
        input.pageToken,
        signal,
        async () => {
          await recheck(input, context, config.identity);
          await checkRevision(input, config.identity, input.revision);
        },
      ),
    ),
  );
  return () => {
    disposed = true;
    for (const key of active.keys()) stop(key);
    active.clear();
  };
}
