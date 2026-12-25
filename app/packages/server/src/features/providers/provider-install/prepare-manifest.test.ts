import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  createToolHome,
  installNode,
  runInstallCommand,
} from "../../agent-tools/tool-runtime/index.js";
import { prepareProviderInstallation } from "./prepare.js";
import { PROVIDER_INSTALL_RECIPES, type ProviderInstallRecipe } from "./recipes.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

vi.mock("../../agent-tools/tool-runtime/index.js", () => ({
  createToolHome: vi.fn(),
  installNode: vi.fn(),
  installEnvironment: vi.fn(() => ({ FIXTURE: "no-process-execution" })),
  runInstallCommand: vi.fn(),
}));

let destination: string;
beforeEach(async () => {
  vi.resetAllMocks();
  destination = await createTempDir("amble-provider-prepare-", { cleanup: "manual" });
  vi.mocked(installNode).mockImplementation(async (root) => {
    const runtime = path.join(root, "runtime");
    await mkdir(runtime);
    return { node: path.join(runtime, "node"), npm: path.join(runtime, "npm.js") };
  });
  vi.mocked(createToolHome).mockImplementation(async (root) => {
    await mkdir(path.join(root, ".amble", "tools"), { recursive: true });
  });
});
afterEach(async () => {
  await removeTempDir(destination);
});

function fakeInstall(recipe: ProviderInstallRecipe, change: Record<string, unknown> = {}) {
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
        ...change,
      }),
    );
  });
}

test.each(PROVIDER_INSTALL_RECIPES.filter(({ id }) => id === "pi" || id === "omp"))(
  "$id prepares the reviewed manifest and selects its runtime/bin without executing a provider",
  async (recipe) => {
    fakeInstall(recipe);
    const prepared = await prepareProviderInstallation(
      destination,
      recipe,
      new AbortController().signal,
      vi.fn(),
    );
    const install = vi
      .mocked(runInstallCommand)
      .mock.calls.find(([command]) => command.args.includes("ci"))![0];
    const manifest = JSON.parse(await readFile(path.join(install.cwd!, "package.json"), "utf8"));
    expect(manifest.dependencies).toEqual(recipe.dependencies);
    expect(manifest.private).toBe(true);
    expect(manifest.overrides).toEqual("overrides" in recipe ? recipe.overrides : undefined);
    expect(install.args.slice(1)).toEqual(["ci", "--no-audit", "--no-fund"]);
    const root = install.root;
    expect(prepared.command).toEqual([
      recipe.runtime === "bun"
        ? path.join(install.cwd!, "node_modules/bun/bin/bun.exe")
        : path.join(root, "runtime/node"),
      path.join(install.cwd!, "node_modules", recipe.package, "dist/cli.js"),
    ]);
    expect(vi.mocked(runInstallCommand).mock.calls.at(-1)![0].args).toEqual([
      prepared.command[1],
      "--version",
    ]);
    expect(JSON.parse(await readFile(path.join(root, "managed-provider.json"), "utf8"))).toEqual({
      providerId: recipe.id,
      version: recipe.version,
      ...("installationRevision" in recipe
        ? { installationRevision: recipe.installationRevision }
        : {}),
      command: prepared.command,
    });
    await prepared.discard();
    expect(await readdir(destination)).toEqual([]);
  },
);

test.each([
  { name: "@mariozechner/pi-coding-agent" },
  { version: "0.73.1" },
  { bin: { another: "dist/cli.js" } },
])(
  "a mismatched installed package/bin is discarded before its version probe: %j",
  async (change) => {
    const recipe = PROVIDER_INSTALL_RECIPES.find(({ id }) => id === "pi")!;
    fakeInstall(recipe, change);
    await expect(
      prepareProviderInstallation(destination, recipe, new AbortController().signal, vi.fn()),
    ).rejects.toThrow("PROVIDER_INSTALL_BINARY");
    expect(runInstallCommand).toHaveBeenCalledTimes(3);
    expect(await readdir(destination)).toEqual([]);
  },
);

test("cancellation during npm preparation discards the isolated copy without a receipt", async () => {
  const recipe = PROVIDER_INSTALL_RECIPES.find(({ id }) => id === "pi")!;
  const abort = new AbortController();
  vi.mocked(runInstallCommand).mockImplementation(async ({ args }) => {
    if (!args.includes("ci")) return;
    abort.abort();
    abort.signal.throwIfAborted();
  });
  await expect(
    prepareProviderInstallation(destination, recipe, abort.signal, vi.fn()),
  ).rejects.toThrow();
  expect(await readdir(destination)).toEqual([]);
});
