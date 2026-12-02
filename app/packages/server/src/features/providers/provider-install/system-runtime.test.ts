import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  createToolHome,
  installNode,
  runInstallCommand,
} from "../../agent-tools/tool-runtime/index.js";
import { prepareProviderInstallation } from "./prepare.js";
import { createProviderInstallationHost } from "./host.js";
import { PROVIDER_INSTALL_RECIPES } from "./recipes.js";

vi.mock("../../agent-tools/tool-runtime/index.js", () => ({
  createToolHome: vi.fn(),
  installNode: vi.fn(),
  installEnvironment: vi.fn(() => ({ FIXTURE: "no-process-execution" })),
  runInstallCommand: vi.fn(),
}));

let destination: string;
beforeEach(async () => {
  vi.resetAllMocks();
  destination = await mkdtemp(path.join(tmpdir(), "amble-provider-system-"));
  vi.mocked(createToolHome).mockImplementation(async (root) => {
    await mkdir(path.join(root, ".lyre", "tools"), { recursive: true });
  });
});
afterEach(async () => {
  await rm(destination, { recursive: true, force: true });
});

const recipe = PROVIDER_INSTALL_RECIPES.find(({ id }) => id === "codex")!;
const systemRuntime = {
  node: path.join(tmpdir(), "system-node", "bin", "node"),
  nodeVersion: "22.20.0",
  npmCli: path.join(tmpdir(), "system-node", "lib", "npm-cli.js"),
  npmVersion: "10.9.2",
};

function fakeInstall() {
  vi.mocked(runInstallCommand).mockImplementation(async ({ cwd, args }) => {
    if (!args.includes("ci")) return;
    const packageRoot = path.join(cwd!, "node_modules", recipe.package);
    await mkdir(path.join(packageRoot, "dist"), { recursive: true });
    await writeFile(path.join(packageRoot, "dist", "cli.js"), "#!/usr/bin/env node\n");
    await writeFile(
      path.join(packageRoot, "package.json"),
      JSON.stringify({
        name: recipe.package,
        version: recipe.version,
        bin: { [recipe.binary]: "dist/cli.js" },
      }),
    );
  });
}

test("a system runtime installs with that npm, downloads no Node.js and records the runtime", async () => {
  fakeInstall();
  const prepared = await prepareProviderInstallation(
    destination,
    recipe,
    new AbortController().signal,
    vi.fn(),
    { systemRuntime },
  );
  expect(installNode).not.toHaveBeenCalled();
  const calls = vi.mocked(runInstallCommand).mock.calls.map(([call]) => call);
  const install = calls.find((call) => call.args.includes("ci"))!;
  // The same flags and the same package lock as the private runtime; only the executables differ.
  expect(install.executable).toBe(systemRuntime.node);
  expect(install.args).toEqual([systemRuntime.npmCli, "ci", "--no-audit", "--no-fund"]);
  expect(install.cwd).toBe(path.join(install.root, ".lyre", "tools"));
  expect(install.env.npm_config_globalconfig).toBe(
    path.join(install.root, ".lyre", "npmrc-global"),
  );
  for (const call of calls) expect(call.executable).toBe(systemRuntime.node);
  expect(prepared.command[0]).toBe(systemRuntime.node);
  expect(prepared.runtimePath).toBe(path.dirname(systemRuntime.node));
  const receipt = JSON.parse(
    await readFile(path.join(install.root, "managed-provider.json"), "utf8"),
  );
  expect(receipt).toMatchObject({ providerId: "codex", systemRuntime: systemRuntime.node });
  await prepared.discard();
});

test("without a system runtime the private copy is installed exactly as before", async () => {
  vi.mocked(installNode).mockImplementation(async (root) => {
    const runtime = path.join(root, "runtime");
    await mkdir(runtime);
    return { node: path.join(runtime, "node"), npm: path.join(runtime, "npm.js") };
  });
  fakeInstall();
  const prepared = await prepareProviderInstallation(
    destination,
    recipe,
    new AbortController().signal,
    vi.fn(),
  );
  expect(installNode).toHaveBeenCalledOnce();
  const install = vi
    .mocked(runInstallCommand)
    .mock.calls.map(([call]) => call)
    .find((call) => call.args.includes("ci"))!;
  expect(install.env.npm_config_globalconfig).toBeUndefined();
  expect(
    JSON.parse(await readFile(path.join(install.root, "managed-provider.json"), "utf8")),
  ).not.toHaveProperty("systemRuntime");
  await prepared.discard();
});

async function managedRoot(marker: Record<string, unknown>, commandNode: string) {
  const root = path.join(destination, "codex-abcdef");
  const script = path.join(root, ".lyre", "tools", "node_modules", "@openai", "codex", "cli.js");
  await mkdir(path.dirname(script), { recursive: true });
  await mkdir(path.dirname(commandNode), { recursive: true });
  await writeFile(script, "");
  await writeFile(commandNode, "");
  const command = [commandNode, script];
  await writeFile(
    path.join(root, "managed-provider.json"),
    JSON.stringify({ providerId: "codex", version: "0.100.0", command, ...marker }),
  );
  return command;
}

function hostFor(command: string[]) {
  const providers = { codex: { command } };
  const config = { get: () => ({ providers }), patch: vi.fn() };
  return createProviderInstallationHost(
    config as never,
    (async (name: string) => name) as never,
    destination,
    vi.fn(async () => ({ stdout: "codex-cli 0.100.0", stderr: "" })),
  );
}

test("the host trusts a command outside the managed root only when the receipt names that node", async () => {
  const node = path.join(tmpdir(), `amble-system-node-${process.pid}`, "node");
  const command = await managedRoot({ systemRuntime: node }, node);
  try {
    const host = hostFor(command);
    expect(await host.inspect?.("codex")).toMatchObject({
      installedVersion: "0.100.0",
      source: "managed",
    });
    await expect(host.configuration("codex")).resolves.toBeTruthy();
  } finally {
    await rm(path.dirname(node), { recursive: true, force: true });
  }
});

test("an outside launcher without a matching receipt stays a custom command", async () => {
  const node = path.join(tmpdir(), `amble-system-node-b-${process.pid}`, "node");
  try {
    for (const marker of [{}, { systemRuntime: path.join(tmpdir(), "other", "node") }]) {
      await rm(path.join(destination, "codex-abcdef"), { recursive: true, force: true });
      const command = await managedRoot(marker, node);
      const host = hostFor(command);
      expect(await host.inspect?.("codex")).toEqual({ installedVersion: null, source: "custom" });
      await expect(host.configuration("codex")).rejects.toThrow("PROVIDER_INSTALL_CUSTOM_COMMAND");
    }
  } finally {
    await rm(path.dirname(node), { recursive: true, force: true });
  }
});
