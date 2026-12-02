import { mkdir, mkdtemp, open, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { projectToolDirectory } from "../../../utils/project-tool-directory.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createToolHome,
  installEnvironment,
  installNode,
  runInstallCommand,
} from "../../agent-tools/tool-runtime/index.js";
import type { ProviderInstallRecipe } from "./recipes.js";
import { createProviderInstallManifest } from "./manifest/index.mjs";
import { providerInstallFailure } from "./failures.js";
import { materializeOpenCodeV2Native } from "./opencode-v2-native.js";
import { systemInstallEnvironment, type SystemNodeRuntime } from "./system-node.js";

export interface PrepareOptions {
  /**
   * A system Node.js and npm that already passed the probe. When present nothing is
   * downloaded and no private copy is created; absent keeps Amble's private runtime.
   */
  systemRuntime?: SystemNodeRuntime;
}

export async function prepareProviderInstallation(
  destination: string,
  recipe: ProviderInstallRecipe,
  signal: AbortSignal,
  progress: (message: string) => void,
  options: PrepareOptions = {},
) {
  signal.throwIfAborted();
  await mkdir(destination, { recursive: true, mode: 0o700 });
  const root = await mkdtemp(path.join(destination, `${recipe.id}-`));
  const discard = () => rm(root, { recursive: true, force: true });
  let stage: "runtime" | "assets" | "package" | "binary" | "launch" | "receipt" = "runtime";
  try {
    const system = options.systemRuntime;
    if (!system) progress("Installing Node.js and npm…");
    const { node, npm } = system
      ? { node: system.node, npm: system.npmCli }
      : await installNode(root, signal);
    await createToolHome(root);
    const tools = path.join(root, projectToolDirectory(root), "tools");
    const env = system
      ? systemInstallEnvironment(installEnvironment(root, node), root)
      : installEnvironment(root, node);
    progress("Checking Node.js and npm…");
    await runInstallCommand({ root, executable: node, args: ["--version"], env, signal });
    await runInstallCommand({ root, executable: node, args: [npm, "--version"], env, signal });
    stage = "assets";
    const lock = await readFile(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "assets",
        `${"assetName" in recipe ? recipe.assetName : recipe.id}.json`,
      ),
      "utf8",
    );
    // Only bundled recipes and lockfiles supply package names, versions or download sources.
    await writeFile(
      path.join(tools, "package.json"),
      JSON.stringify(createProviderInstallManifest(lock, recipe)),
    );
    await writeFile(path.join(tools, "package-lock.json"), lock, { flag: "wx" });
    stage = "package";
    progress(`Installing ${recipe.label}…`);
    const lockedNative =
      "nativeMaterialization" in recipe && recipe.nativeMaterialization === "opencode-v2-locked";
    await runInstallCommand({
      root,
      cwd: tools,
      executable: node,
      args: [npm, "ci", "--no-audit", "--no-fund", ...(lockedNative ? ["--ignore-scripts"] : [])],
      env,
      signal,
    });
    stage = "binary";
    if (lockedNative) {
      await materializeOpenCodeV2Native({ tools, lock, version: recipe.version, signal });
    }
    const packageRoot = path.join(tools, "node_modules", recipe.package);
    const pkg = JSON.parse(await readFile(path.join(packageRoot, "package.json"), "utf8")) as {
      name: string;
      version: string;
      bin: Record<string, string> | string;
    };
    if (pkg.name !== recipe.package || pkg.version !== recipe.version)
      throw new Error("PROVIDER_INSTALL_BINARY");
    const entry = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.[recipe.binary];
    if (!entry) throw new Error("PROVIDER_INSTALL_BINARY");
    const executable = await realpath(path.join(packageRoot, entry));
    const relative = path.relative(tools, executable);
    if (relative.startsWith("..") || path.isAbsolute(relative))
      throw new Error("PROVIDER_INSTALL_BINARY");
    // Native npm distributions and JavaScript CLIs share the same installation flow.
    const handle = await open(executable, "r");
    let header: string;
    try {
      const bytes = Buffer.alloc(150);
      const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
      header = bytes.subarray(0, bytesRead).toString();
    } finally {
      await handle.close();
    }
    const script = /\.(?:[cm]?js)$/.test(executable) || /^#!.*\b(?:node|bun)\b/.test(header);
    // The bun npm package installs its platform binary at bin/bun.exe on both macOS and Windows.
    const runtime =
      recipe.runtime === "bun" ? path.join(tools, "node_modules", "bun", "bin", "bun.exe") : node;
    const command = script ? [runtime, executable] : [executable];
    progress("Checking the installation…");
    stage = "launch";
    await runInstallCommand({
      root,
      executable: command[0]!,
      args: [...command.slice(1), "--version"],
      env,
      signal,
    });
    signal.throwIfAborted();
    stage = "receipt";
    await writeFile(
      path.join(root, "managed-provider.json"),
      JSON.stringify({
        providerId: recipe.id,
        version: recipe.version,
        ...("installationRevision" in recipe
          ? { installationRevision: recipe.installationRevision }
          : {}),
        command,
        // The host accepts a command outside the managed root only for this recorded runtime.
        ...(system ? { systemRuntime: system.node } : {}),
      }),
      { flag: "wx", mode: 0o600 },
    );
    return { command, runtimePath: path.dirname(node), discard };
  } catch (error) {
    // Cleanup must not replace the actual failure with a deletion error.
    await discard().catch(() => {});
    const failure = providerInstallFailure(error, "prepare");
    if (
      failure.code === "PROVIDER_INSTALL_FAILED" ||
      failure.code === "PROVIDER_INSTALL_PACKAGE_SETUP"
    ) {
      const code = {
        runtime: "PROVIDER_INSTALL_RUNTIME",
        assets: "PROVIDER_INSTALL_ASSETS",
        package: "PROVIDER_INSTALL_PACKAGE_SETUP",
        binary: "PROVIDER_INSTALL_BINARY",
        launch: "PROVIDER_INSTALL_LAUNCH",
        receipt: "PROVIDER_INSTALL_RECEIPT",
      }[stage];
      throw new Error(code, { cause: error });
    }
    throw error;
  }
}
