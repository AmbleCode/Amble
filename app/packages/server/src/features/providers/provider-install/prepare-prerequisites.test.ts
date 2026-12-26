import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { installNode, runInstallCommand } from "../../agent-tools/tool-runtime/index.js";
import { prepareProviderInstallation } from "./prepare.js";
import { PROVIDER_INSTALL_RECIPES } from "./recipes.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

vi.mock("./opencode-v2-native.js", () => ({ materializeOpenCodeV2Native: vi.fn() }));
vi.mock("../../agent-tools/tool-runtime/index.js", async (original) => ({
  ...(await original<typeof import("../../agent-tools/tool-runtime/index.js")>()),
  installNode: vi.fn(),
  runInstallCommand: vi.fn(),
}));

const recipe = PROVIDER_INSTALL_RECIPES.find((entry) => entry.id === "opencode")!;
let destination: string;
let runtime: { node: string; npm: string };

beforeEach(async () => {
  destination = await createTempDir("amble-npm-prerequisite-", { cleanup: "manual" });
  vi.mocked(installNode)
    .mockReset()
    .mockImplementation(async (root) => {
      runtime = {
        node: path.join(root, ".amble", "runtime", "node.exe"),
        npm: path.join(root, ".amble", "runtime", "node_modules", "npm", "bin", "npm-cli.js"),
      };
      return runtime;
    });
  vi.mocked(runInstallCommand)
    .mockReset()
    .mockImplementation(async ({ cwd, args, signal }) => {
      signal.throwIfAborted();
      if (args[1] !== "ci") return;
      const packageRoot = path.join(cwd!, "node_modules", recipe.package);
      await mkdir(path.join(packageRoot, "bin"), { recursive: true });
      await writeFile(
        path.join(packageRoot, "package.json"),
        JSON.stringify({
          name: recipe.package,
          version: recipe.version,
          bin: { opencode: "bin/opencode" },
        }),
      );
      await writeFile(path.join(packageRoot, "bin", "opencode"), "#!/usr/bin/env node\n");
    });
});

afterEach(async () => {
  await removeTempDir(destination);
  vi.unstubAllEnvs();
});

test("a fresh host checks private Node and npm before installing and checking OpenCode", async () => {
  vi.stubEnv("PATH", "");
  const progress = vi.fn();
  const signal = new AbortController().signal;
  const prepared = await prepareProviderInstallation(destination, recipe, signal, progress);
  const commands = vi.mocked(runInstallCommand).mock.calls.map(([command]) => command);
  expect(commands.map(({ args }) => args)).toEqual([
    ["--version"],
    [runtime.npm, "--version"],
    [runtime.npm, "ci", "--no-audit", "--no-fund", "--ignore-scripts"],
    [prepared.command[1], "--version"],
  ]);
  for (const command of commands) {
    expect(command.executable).toBe(runtime.node);
    expect(command.env.PATH?.split(path.delimiter)[0]).toBe(path.dirname(runtime.node));
    expect(command.signal).toBe(signal);
  }
  expect(progress.mock.calls.map(([message]) => message)).toEqual([
    "Installing Node.js and npm…",
    "Checking Node.js and npm…",
    "Installing OpenCode…",
    "Checking the installation…",
  ]);
  const receipt = JSON.parse(
    await readFile(path.join(commands[0].root, "managed-provider.json"), "utf8"),
  );
  expect(receipt).toMatchObject({ providerId: "opencode", command: prepared.command });
});

test.each([0, 1])(
  "failed prerequisite check %i stops before the OpenCode package install",
  async (index) => {
    const original = vi.mocked(runInstallCommand).getMockImplementation()!;
    vi.mocked(runInstallCommand).mockImplementation(async (command) => {
      if (vi.mocked(runInstallCommand).mock.calls.length === index + 1)
        throw new Error("private runtime details");
      return original(command);
    });
    await expect(
      prepareProviderInstallation(destination, recipe, new AbortController().signal, vi.fn()),
    ).rejects.toThrow("PROVIDER_INSTALL_RUNTIME");
    expect(runInstallCommand).toHaveBeenCalledTimes(index + 1);
    expect(await readdir(destination)).toEqual([]);
  },
);

test("cancellation during the npm check stops before OpenCode and removes incomplete files", async () => {
  const controller = new AbortController();
  const original = vi.mocked(runInstallCommand).getMockImplementation()!;
  vi.mocked(runInstallCommand).mockImplementation(async (command) => {
    if (command.args[0] === runtime.npm) controller.abort();
    return original(command);
  });
  await expect(
    prepareProviderInstallation(destination, recipe, controller.signal, vi.fn()),
  ).rejects.toThrow();
  expect(runInstallCommand).toHaveBeenCalledTimes(2);
  expect(await readdir(destination)).toEqual([]);
});
