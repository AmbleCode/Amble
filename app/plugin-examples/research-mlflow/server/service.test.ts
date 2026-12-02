import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { PluginRpcContract } from "@amble/plugin";
import type { z } from "zod";
import type { PluginServerContext, PluginHandlerContext } from "@amble/plugin/server";
type PluginRpcHandler = (input: unknown, context: PluginHandlerContext) => unknown;
import * as contracts from "../shared/contracts";
import { MlflowApi, normalizeOrigin } from "./integrations/mlflow";
import { registerMlflow } from "./service";

const scope = { projectId: "project", workspaceId: "workspace" };
const metric = { key: "loss", value: 0.25, timestamp: "1720000000000", step: "2" };
const run = (id = "a", experiment = "exp") => ({
  info: { run_id: id, experiment_id: experiment, run_name: `Run ${id}`, status: "FINISHED" },
  data: { params: [{ key: "rate", value: "0.01" }], metrics: [metric] },
});
let directory: string;
let origin: string;
let workspace: Record<string, unknown> | null;
let fixture: ReturnType<typeof createServer>;
let handler: (req: IncomingMessage, res: ServerResponse, body: Record<string, unknown>) => void;
let dispose: () => void;
let calls: Array<{ url: URL; body: Record<string, unknown>; authorization?: string }>;
let invoke: <Input extends z.ZodType, Output extends z.ZodType>(
  contract: PluginRpcContract<Input, Output>,
  input: Record<string, unknown>,
) => Promise<z.output<Output>>;
const context = {
  amble: { workspaces: { ref: () => ({ refresh: async () => workspace }) } },
} as unknown as PluginHandlerContext;
function register(timeout = 1000, maxBytes = 2 * 1024 * 1024) {
  const handlers = new Map<string, (input: unknown) => Promise<unknown>>();
  dispose = registerMlflow(
    {
      host: { dataDirectory: directory, productVersion: "0.1.7" },
      handle(contract: PluginRpcContract, fn: PluginRpcHandler) {
        handlers.set(contract.name, async (input) =>
          contract.output.parse(await fn(contract.input.parse(input), context)),
        );
      },
    } as PluginServerContext,
    new MlflowApi(timeout, maxBytes),
  );
  invoke = async (contract, input) =>
    contract.output.parse(await handlers.get(contract.name)!(input));
}
beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "amble-mlflow-test-"));
  workspace = {
    id: "workspace",
    projectId: "project",
    projectRootPath: "C:/project",
    workspaceDirectory: "C:/project/tree",
    archivingAt: null,
  };
  calls = [];
  handler = (req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url!.includes("experiments/search"))
      res.end(
        JSON.stringify({
          experiments: [{ experiment_id: "exp", name: "Trial", lifecycle_stage: "active" }],
          next_page_token: "experiments-2",
        }),
      );
    else if (req.url!.includes("runs/search"))
      res.end(JSON.stringify({ runs: [run()], next_page_token: "runs-2" }));
    else if (req.url!.includes("runs/get"))
      res.end(JSON.stringify({ run: run(new URL(req.url!, origin).searchParams.get("run_id")!) }));
    else if (req.url!.includes("metrics/get-history"))
      res.end(JSON.stringify({ metrics: [metric], next_page_token: "history-2" }));
    else {
      res.statusCode = 404;
      res.end("{}");
    }
  };
  fixture = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    calls.push({ url: new URL(req.url!, origin), body, authorization: req.headers.authorization });
    handler(req, res, body);
  });
  await new Promise<void>((resolve) => fixture.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(fixture.address() as AddressInfo).port}`;
  register();
});
afterEach(async () => {
  dispose();
  fixture.closeAllConnections();
  await new Promise<void>((resolve) => fixture.close(() => resolve()));
  await rm(directory, { recursive: true, force: true });
});
async function connect(token = "host-secret") {
  const result = await invoke(contracts.configure, { ...scope, origin, token });
  if (!result.connection) throw new Error("MLFLOW_TEST_CONNECTION_MISSING");
  return { ...scope, revision: result.connection.revision };
}

test("real HTTP workflow keeps credentials on host, persists workspace config and pages all reads", async () => {
  const selected = await connect();
  expect(JSON.stringify(await invoke(contracts.getStatus, scope))).not.toContain("host-secret");
  expect(await readdir(directory)).toHaveLength(1);
  const saved = await readFile(path.join(directory, (await readdir(directory))[0]), "utf8");
  expect(saved).toContain("host-secret");
  dispose();
  register();
  expect((await invoke(contracts.getStatus, scope)).connection?.revision).toBe(selected.revision);
  const experiments = await invoke(contracts.listExperiments, { ...selected, pageToken: "page-1" });
  expect(experiments).toEqual({
    experiments: [{ id: "exp", name: "Trial", lifecycle: "active" }],
    nextPageToken: "experiments-2",
  });
  expect(calls[0].authorization).toBe("Bearer host-secret");
  expect(calls[0].body).toMatchObject({
    max_results: 50,
    page_token: "page-1",
    view_type: "ACTIVE_ONLY",
  });
  const runs = await invoke(contracts.listRuns, {
    ...selected,
    experimentId: "exp",
    pageToken: "run-page",
  });
  expect(runs.runs[0]).toMatchObject({
    id: "a",
    name: "Run a",
    status: "FINISHED",
    metrics: [{ key: "loss", value: 0.25, step: 2, timestamp: 1720000000000 }],
  });
  expect(calls[1].body).toMatchObject({
    experiment_ids: ["exp"],
    max_results: 25,
    page_token: "run-page",
  });
  expect(
    (
      await invoke(contracts.compareRuns, { ...selected, experimentId: "exp", runIds: ["a", "b"] })
    ).runs.map((r) => r.id),
  ).toEqual(["a", "b"]);
  const points = await invoke(contracts.metricHistory, {
    ...selected,
    experimentId: "exp",
    runId: "a",
    metricKey: "loss",
    pageToken: "h2",
  });
  expect(points.nextPageToken).toBe("history-2");
  expect(calls.at(-1)!.url.searchParams.get("max_results")).toBe("100");
  expect(calls.at(-1)!.url.searchParams.get("page_token")).toBe("h2");
  expect(calls.at(-1)!.url.searchParams.get("metric_key")).toBe("loss");
  await invoke(contracts.disconnect, selected);
  expect(await invoke(contracts.getStatus, scope)).toEqual({ connection: null });
  expect(await readdir(directory)).toEqual([]);
});

test("fixed origin rejects unsafe configuration and never follows redirects or echoes server errors", async () => {
  for (const invalid of [
    "file:///tmp/data",
    "http://remote.example",
    "https://user:secret@example.org",
    "https://example.org/path",
    "https://example.org?token=x",
    "https://example.org/#x",
  ])
    expect(() => normalizeOrigin(invalid)).toThrow("MLFLOW_ORIGIN");
  const selected = await connect();
  handler = (_req, res) => {
    res.writeHead(302, { location: `${origin}/leak-token`, "content-type": "text/plain" });
    res.end("private server secret");
  };
  await expect(invoke(contracts.listExperiments, selected)).rejects.toThrow("MLFLOW_REDIRECT");
  expect(calls).toHaveLength(1);
  for (const code of [401, 403, 500]) {
    handler = (_req, res) => {
      res.writeHead(code);
      res.end("host-secret private path C:/secret");
    };
    const error = await invoke(contracts.listExperiments, selected).catch((e) => e);
    expect(error.message).toContain(code === 500 ? "MLFLOW_HTTP" : "MLFLOW_AUTH");
    expect(error.message).not.toContain("host-secret");
    expect(error.message).not.toContain("C:/secret");
  }
});

test("denies mismatched, missing and archiving workspace identities before network or persistence", async () => {
  const selected = await connect();
  for (const denied of [
    { ...scope, projectId: "other" },
    { ...scope, workspaceId: "other" },
  ]) {
    await expect(invoke(contracts.listExperiments, { ...selected, ...denied })).rejects.toThrow(
      "MLFLOW_SCOPE_DENIED",
    );
    await expect(invoke(contracts.configure, { ...denied, origin })).rejects.toThrow(
      "MLFLOW_SCOPE_DENIED",
    );
  }
  workspace = { ...workspace, archivingAt: "now" };
  await expect(invoke(contracts.getStatus, scope)).rejects.toThrow("MLFLOW_SCOPE_DENIED");
  workspace = null;
  await expect(invoke(contracts.listExperiments, selected)).rejects.toThrow("MLFLOW_SCOPE_DENIED");
  expect(calls).toEqual([]);
});

test("late API results are denied after workspace revocation or location change", async () => {
  const selected = await connect();
  for (const mutation of [
    () => {
      workspace = null;
    },
    () => {
      workspace = { ...workspace, workspaceDirectory: "C:/different" };
    },
  ]) {
    workspace = {
      id: "workspace",
      projectId: "project",
      projectRootPath: "C:/project",
      workspaceDirectory: "C:/project/tree",
      archivingAt: null,
    };
    let release!: () => void, reached!: () => void;
    const arrived = new Promise<void>((resolve) => {
      reached = resolve;
    });
    handler = (_req, res) => {
      release = () => res.end(JSON.stringify({ experiments: [] }));
      res.setHeader("content-type", "application/json");
      reached();
    };
    const pending = invoke(contracts.listExperiments, selected);
    await arrived;
    mutation();
    release();
    await expect(pending).rejects.toThrow("MLFLOW_SCOPE_DENIED");
  }
});

test("connection replacement and disconnect cancel reads and fence old revisions", async () => {
  const selected = await connect();
  let reached!: () => void;
  const arrived = new Promise<void>((resolve) => {
    reached = resolve;
  });
  handler = () => reached();
  const pending = invoke(contracts.listExperiments, selected).catch((e) => e);
  await arrived;
  const next = await connect("");
  expect((await pending).message).toContain("MLFLOW_CANCELLED");
  expect((await invoke(contracts.getStatus, scope)).connection?.authenticated).toBe(false);
  await expect(invoke(contracts.listExperiments, selected)).rejects.toThrow("MLFLOW_STALE");
  await expect(invoke(contracts.disconnect, selected)).rejects.toThrow("MLFLOW_STALE");
  await invoke(contracts.disconnect, next);
  await expect(invoke(contracts.listExperiments, next)).rejects.toThrow("MLFLOW_STALE");
});

test("run, metric and comparison bounds reject data outside the selected experiment", async () => {
  const selected = await connect();
  handler = (_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ run: run("a", "foreign"), runs: [run("a", "foreign")] }));
  };
  await expect(invoke(contracts.listRuns, { ...selected, experimentId: "exp" })).rejects.toThrow(
    "MLFLOW_RUN_SCOPE",
  );
  await expect(
    invoke(contracts.compareRuns, { ...selected, experimentId: "exp", runIds: ["a"] }),
  ).rejects.toThrow("MLFLOW_RUN_SCOPE");
  await expect(
    invoke(contracts.metricHistory, {
      ...selected,
      experimentId: "exp",
      runId: "a",
      metricKey: "loss",
    }),
  ).rejects.toThrow("MLFLOW_RUN_SCOPE");
  await expect(
    invoke(contracts.compareRuns, { ...selected, experimentId: "exp", runIds: ["a", "a"] }),
  ).rejects.toThrow();
  await expect(
    invoke(contracts.compareRuns, {
      ...selected,
      experimentId: "exp",
      runIds: ["a", "b", "c", "d", "e"],
    }),
  ).rejects.toThrow();
});

test("history verifies run identity, selected metric and fresh authority between dependent HTTP reads", async () => {
  const selected = await connect();
  const input = { ...selected, experimentId: "exp", runId: "a", metricKey: "loss" };
  handler = (_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ run: run("other") }));
  };
  await expect(invoke(contracts.metricHistory, input)).rejects.toThrow("MLFLOW_RUN_SCOPE");
  handler = (_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ run: run("a") }));
  };
  await expect(
    invoke(contracts.metricHistory, { ...input, metricKey: "unlogged" }),
  ).rejects.toThrow("MLFLOW_METRIC_SCOPE");
  handler = (req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify(
        req.url!.includes("runs/get")
          ? { run: run("a") }
          : { metrics: [{ ...metric, key: "foreign" }] },
      ),
    );
  };
  await expect(invoke(contracts.metricHistory, input)).rejects.toThrow("MLFLOW_METRIC_SCOPE");
  calls.length = 0;
  handler = (_req, res) => {
    workspace = null;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ run: run("a") }));
  };
  await expect(invoke(contracts.metricHistory, input)).rejects.toThrow("MLFLOW_SCOPE_DENIED");
  expect(calls).toHaveLength(1);
});

test("combined comparison output is bounded and nonfinite metrics remain truthful", async () => {
  const selected = await connect();
  handler = (req, res) => {
    const item = run(new URL(req.url!, origin).searchParams.get("run_id")!);
    const nonfinite = { ...item, data: { params: [], metrics: [{ ...metric, value: "NaN" }] } };
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ run: nonfinite }));
  };
  expect(
    (await invoke(contracts.compareRuns, { ...selected, experimentId: "exp", runIds: ["a"] }))
      .runs[0].metrics[0].value,
  ).toBe("NaN");
  handler = (req, res) => {
    const item = run(new URL(req.url!, origin).searchParams.get("run_id")!);
    item.data.params = Array.from({ length: 200 }, (_, index) => ({
      key: `parameter-${index}`,
      value: "x".repeat(5900),
    }));
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ run: item }));
  };
  await expect(
    invoke(contracts.compareRuns, { ...selected, experimentId: "exp", runIds: ["a", "b"] }),
  ).rejects.toThrow("MLFLOW_LIMIT");
});

test("omitted empty result arrays are valid, and configuration mutations are serialized", async () => {
  const [first, second] = await Promise.all([connect("first"), connect("second")]);
  expect(first.revision).not.toBe(second.revision);
  expect((await invoke(contracts.getStatus, scope)).connection?.revision).toBe(second.revision);
  handler = (_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end("{}");
  };
  expect(await invoke(contracts.listExperiments, second)).toEqual({
    experiments: [],
    nextPageToken: undefined,
  });
  expect(await invoke(contracts.listRuns, { ...second, experimentId: "exp" })).toEqual({
    runs: [],
    nextPageToken: undefined,
  });
});

test("malformed, oversized and overpopulated data fail closed without exposing response bodies", async () => {
  const selected = await connect();
  for (const body of [
    "invalid host-secret",
    JSON.stringify({
      experiments: Array.from({ length: 51 }, () => ({ experiment_id: "x", name: "x" })),
    }),
    JSON.stringify({ experiments: "host-secret" }),
  ]) {
    handler = (_req, res) => {
      res.setHeader("content-type", "application/json");
      res.end(body);
    };
    const error = await invoke(contracts.listExperiments, selected).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).not.toContain("host-secret");
  }
  dispose();
  register(1000, 256);
  for (const chunked of [false, true]) {
    handler = (_req, res) => {
      res.setHeader("content-type", "application/json");
      if (!chunked) res.setHeader("content-length", "1000");
      res.write(" ".repeat(400));
      res.end(" ".repeat(600));
    };
    await expect(invoke(contracts.listExperiments, selected)).rejects.toThrow("MLFLOW_LIMIT");
  }
  await writeFile(path.join(directory, (await readdir(directory))[0]), " ".repeat(20000));
  await expect(invoke(contracts.getStatus, scope)).rejects.toThrow("MLFLOW_STORAGE");
});

test("timeouts and plugin disposal abort actual pending HTTP requests", async () => {
  dispose();
  register(40);
  const selected = await connect();
  handler = () => {};
  await expect(invoke(contracts.listExperiments, selected)).rejects.toThrow("MLFLOW_CANCELLED");
  let reached!: () => void;
  const arrived = new Promise<void>((resolve) => {
    reached = resolve;
  });
  handler = () => reached();
  const pending = invoke(contracts.listExperiments, selected).catch((e) => e);
  await arrived;
  dispose();
  expect((await pending).message).toContain("MLFLOW_CANCELLED");
  await expect(invoke(contracts.getStatus, scope)).rejects.toThrow("MLFLOW_UNAVAILABLE");
});
