// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, test } from "vitest";
import type { Metafile } from "esbuild";
import { collectStaticImportGraph } from "../../../../scripts/test-support/static-import-graph.mts";

test("keeps daemon-client APIs out of the server public entry", async () => {
  const serverExports = await import("./exports.js");

  expect(serverExports.createPaseoDaemon).toBeTypeOf("function");
  expect(serverExports.resolvePaseoHome).toBeTypeOf("function");

  for (const name of [
    "DaemonClient",
    "DaemonClientConfig",
    "ConnectionState",
    "DaemonEvent",
    "WebSocketFactory",
    "WebSocketLike",
  ]) {
    expect(serverExports).not.toHaveProperty(name);
  }
  // Importing the whole public entry takes ~20s when idle; allow for a loaded machine.
}, 120_000);

// Keep static dependencies intact: production runs unbundled modules, so
// tree-shaking must not hide the cost of an unused re-export. Lazy bodies are
// separate lifecycle owners and must not be mistaken for startup imports.
test.each([
  ["desktop daemon management", "../../../desktop/src/daemon/daemon-manager.ts"],
  ["supervisor", "../../scripts/supervisor-entrypoint.ts"],
  ["daemon control", "@getpaseo/server/daemon-control"],
  ["daemon files", "@getpaseo/server/daemon-files"],
  ["configuration without the session admission resolver", "@getpaseo/server/configuration"],
])("%s does not load the daemon runtime or wire schemas", async (_name, entry) => {
  const inputs = await runtimeDependencies(entry);
  expect(inputs.filter((file) => /\/(?:bootstrap|messages)\.[jt]s$/.test(file))).toEqual([]);
  if (entry === "@getpaseo/server/configuration") {
    expect(inputs.filter((file) => /features\/remote-access\/index\.[jt]s$/.test(file))).toEqual(
      [],
    );
  }
});

test("daemon-files stays zero-Zod at startup and excludes runtime internals", async () => {
  const staticGraph = await runtimeGraph("@getpaseo/server/daemon-files", {
    staticOnly: true,
  });
  expect(
    staticGraph.inputs.filter((file) => /(?:persisted-config|tree-kill|\/zod\/)/.test(file)),
  ).toEqual([]);
  expect(
    staticGraph.externals.filter(
      (specifier) =>
        specifier === "zod" || specifier.startsWith("zod/") || specifier === "tree-kill",
    ),
  ).toEqual([]);

  const runtimeInputs = await runtimeDependencies("@getpaseo/server/daemon-files");
  expect(
    runtimeInputs.filter((file) =>
      /\/(?:bootstrap|messages|terminal-worker-reaper)\.ts$/.test(file),
    ),
  ).toEqual([]);
});

test("daemon-control stays zero-Zod and excludes persisted-config and terminal-worker-reaper", async () => {
  const { inputs, externals } = await runtimeGraph("@getpaseo/server/daemon-control", {
    staticOnly: true,
  });
  expect(
    inputs.filter((file) =>
      /(?:persisted-config|terminal-worker-reaper|\/tree-kill\/|\/zod\/)/.test(file),
    ),
  ).toEqual([]);
  expect(
    externals.filter(
      (specifier) =>
        specifier === "zod" || specifier.startsWith("zod/") || specifier === "tree-kill",
    ),
  ).toEqual([]);
});

test("CLI command registration does not load the daemon implementation", async () => {
  const inputs = await runtimeDependencies("../../../cli/src/cli.ts");
  expect(
    inputs.filter((file) =>
      /\/server\/(?:bootstrap|session|agent\/agent-manager)\.[jt]s$/.test(file),
    ),
  ).toEqual([]);
});

test.each([false, true])(
  "dependency check preserves eager imports and distinguishes lazy bodies (%s)",
  async (lazy) => {
    const { build } = await import("esbuild");
    const result = await build({
      stdin: {
        contents: `import "config"; ${lazy ? 'export const start = () => import("runtime");' : 'import "runtime";'}`,
      },
      bundle: true,
      write: false,
      metafile: true,
      treeShaking: false,
      format: "esm",
      plugins: [
        {
          name: "boundary-fixture",
          setup(builder) {
            builder.onResolve({ filter: /^(?:config|runtime)$/ }, ({ path }) => ({
              path: path === "runtime" ? "/fixture/bootstrap.ts" : "/fixture/config.ts",
              namespace: "boundary-fixture",
            }));
            builder.onLoad({ filter: /.*/, namespace: "boundary-fixture" }, () => ({
              contents: "export const value = 1;",
            }));
          },
        },
      ],
    });
    const inputs = eagerDependencies(result.metafile);
    expect(inputs).toContain("boundary-fixture:/fixture/config.ts");
    expect(inputs.filter((file) => file.endsWith("/bootstrap.ts"))).toEqual(
      lazy ? [] : ["boundary-fixture:/fixture/bootstrap.ts"],
    );
    // esbuild still includes the lazy module in its compilation inventory.
    expect(Object.keys(result.metafile.inputs)).toContain("boundary-fixture:/fixture/bootstrap.ts");
  },
);

async function runtimeGraph(
  entry: string,
  options: { staticOnly?: boolean } = {},
): Promise<{ inputs: string[]; externals: string[] }> {
  const { build } = await import("esbuild");
  const { fileURLToPath } = await import("node:url");
  const { isAbsolute } = await import("node:path");
  const externals = new Set<string>();
  const result = await build({
    stdin: {
      contents: `import ${JSON.stringify(entry.startsWith("@") ? entry : fileURLToPath(new URL(entry, import.meta.url)))};`,
      resolveDir: fileURLToPath(new URL(".", import.meta.url)),
    },
    outdir: options.staticOnly ? "/tmp/paseo-exports-graph-check" : undefined,
    splitting: options.staticOnly ?? false,
    bundle: true,
    write: false,
    metafile: true,
    treeShaking: false,
    platform: "node",
    // Server unit CI builds dependency workspaces, then tests server source.
    conditions: ["source"],
    format: "esm",
    logLevel: "silent",
    plugins: [
      {
        name: "external-vendors",
        setup(builder) {
          builder.onResolve({ filter: /^[^./]/ }, ({ path }) => {
            if (!isAbsolute(path) && !path.startsWith("@getpaseo/")) {
              externals.add(path);
              return { path, external: true };
            }
          });
        },
      },
    ],
  });
  if (options.staticOnly) {
    const entryOutKey = Object.keys(result.metafile.outputs).find((key) =>
      key.endsWith("stdin.js"),
    );
    if (!entryOutKey) throw new Error("stdin.js output missing");
    const graph = collectStaticImportGraph(result.metafile, entryOutKey);
    expect(graph.inputs.length).toBeGreaterThan(1);
    return graph;
  }
  const inputs = eagerDependencies(result.metafile);
  expect(inputs.length).toBeGreaterThan(1);
  return { inputs, externals: [...externals] };
}

async function runtimeDependencies(entry: string): Promise<string[]> {
  return (await runtimeGraph(entry)).inputs;
}

function eagerDependencies(metafile: Metafile): string[] {
  const seen = new Set<string>();
  const pending = ["<stdin>"];
  while (pending.length > 0) {
    const file = pending.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const dependency of metafile.inputs[file]?.imports ?? []) {
      if (!dependency.external && dependency.kind !== "dynamic-import")
        pending.push(dependency.path);
    }
  }
  return [...seen];
}
