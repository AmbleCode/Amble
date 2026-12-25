// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { sourceLoaderExecArgv } from "@getpaseo/server/source-loader";
import { app } from "electron";
import {
  appBundleForExecutable,
  MAC_HELPER_PRODUCT_NAMES,
} from "@getpaseo/server/host-distribution";
import {
  createNodeEntrypointInvocation as createSharedNodeEntrypointInvocation,
  type NodeEntrypointArgvMode,
  type NodeEntrypointInvocation,
  type NodeEntrypointSpec,
} from "./node-entrypoint-launcher.js";
import {
  assertPathExists,
  findPackageRootFromResolvedPath,
  resolvePackagedAsarPath,
  type PackageInfo,
} from "./package-paths.js";

const SERVER_PACKAGE_NAME = "@getpaseo/server";

const esmRequire = createRequire(__filename);

function resolveServerPackageInfo(): PackageInfo {
  const serverExportPath = esmRequire.resolve(SERVER_PACKAGE_NAME);
  return findPackageRootFromResolvedPath({
    resolvedPath: serverExportPath,
    packageName: SERVER_PACKAGE_NAME,
  });
}

export function resolvePackagedNodeEntrypointRunnerPath(): string {
  return path.join(
    process.resourcesPath,
    "app.asar.unpacked",
    "dist",
    "daemon",
    "node-entrypoint-runner.js",
  );
}

/**
 * The vendored fastlane toolchain (Ruby + gems) shipped as an extra resource. The
 * daemon turns this into `LYRE_TOOLCHAIN_DIR` so store submission runs the bundled
 * copy instead of requiring the user to install Ruby. Returns null when unpackaged
 * or when the payload was not vendored, and the host then falls back to `PATH`.
 */
export function resolvePackagedFastlaneToolchainDir(): string | null {
  if (!app.isPackaged) return null;
  const dir = path.join(process.resourcesPath, "fastlane");
  return existsSync(path.join(dir, "bin")) ? dir : null;
}

/** The bundled CarPlay Simulator helper; absent when unpackaged and on Intel Macs. */
export function resolvePackagedBaguetteDir(): string | null {
  if (!app.isPackaged) return null;
  const dir = path.join(process.resourcesPath, "baguette");
  return existsSync(path.join(dir, "Baguette")) ? dir : null;
}

/** The bundled live Simulator video addon; absent when unpackaged and on Intel Macs. */
export function resolvePackagedServeSimDir(): string | null {
  if (!app.isPackaged) return null;
  const dir = path.join(process.resourcesPath, "serve-sim");
  return existsSync(path.join(dir, "serve-sim-native.node")) ? dir : null;
}

export function resolveDaemonRunnerEntrypoint(): NodeEntrypointSpec {
  if (app.isPackaged) {
    return {
      entryPath: assertPathExists({
        label: "Bundled daemon runner",
        filePath: path.join(
          resolvePackagedAsarPath(),
          "node_modules",
          "@getpaseo",
          "server",
          "dist",
          "scripts",
          "supervisor-entrypoint.js",
        ),
      }),
      execArgv: [],
    };
  }

  const serverPackage = resolveServerPackageInfo();
  const distRunner = path.join(serverPackage.root, "dist", "scripts", "supervisor-entrypoint.js");
  if (existsSync(distRunner)) {
    return {
      entryPath: distRunner,
      execArgv: [],
    };
  }

  const sourceRunner = assertPathExists({
    label: "Daemon runner source",
    filePath: path.join(serverPackage.root, "scripts", "supervisor-entrypoint.ts"),
  });
  return { entryPath: sourceRunner, execArgv: sourceLoaderExecArgv(sourceRunner) };
}

export function resolveNodeExecPath(): string {
  if (app.isPackaged && process.platform === "darwin") {
    const bundleRoot = appBundleForExecutable(process.execPath);
    if (!bundleRoot && (process as NodeJS.Process & { mas?: boolean }).mas === true) {
      throw new Error("MAC_APP_STORE_EXECUTABLE_INVALID");
    }
    if (bundleRoot) {
      // electron-builder uses productName for helpers, independent of executableName.
      // Builds before the Amble rename used "Amble Helper", and before the Amble rename
      // "Amble Studio Helper".
      // The Plugin Helper is the one signed to load plugins' native code. The Store build signs
      // every helper alike and keeps the plain one.
      const mas = (process as NodeJS.Process & { mas?: boolean }).mas === true;
      const helpers = MAC_HELPER_PRODUCT_NAMES.flatMap((name) =>
        mas ? [`${name} Helper`] : [`${name} Helper (Plugin)`, `${name} Helper`],
      );
      for (const helper of helpers) {
        const helperPath = path.posix.join(
          bundleRoot,
          "Contents",
          "Frameworks",
          `${helper}.app`,
          "Contents",
          "MacOS",
          helper,
        );
        if (existsSync(helperPath)) {
          return helperPath;
        }
      }
    }
  }
  return process.execPath;
}

export function createNodeEntrypointInvocation(input: {
  entrypoint: NodeEntrypointSpec;
  argvMode: NodeEntrypointArgvMode;
  args: string[];
  baseEnv: NodeJS.ProcessEnv;
}): NodeEntrypointInvocation {
  return createSharedNodeEntrypointInvocation({
    execPath: resolveNodeExecPath(),
    isPackaged: app.isPackaged,
    packagedRunnerPath: app.isPackaged
      ? assertPathExists({
          label: "Bundled node entrypoint runner",
          filePath: resolvePackagedNodeEntrypointRunnerPath(),
        })
      : null,
    entrypoint: input.entrypoint,
    argvMode: input.argvMode,
    args: input.args,
    baseEnv: input.baseEnv,
  });
}
