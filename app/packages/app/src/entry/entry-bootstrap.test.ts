// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";
import { transformSync } from "@babel/core";
import { describe, expect, it, vi } from "vitest";
import { runStartup } from "./run-startup";

const entryFile = fileURLToPath(new URL("../../index.ts", import.meta.url));
const entryCode = transformSync(readFileSync(entryFile, "utf8"), {
  filename: entryFile,
  presets: ["babel-preset-expo"],
  plugins: ["@babel/plugin-transform-modules-commonjs"],
  babelrc: false,
  configFile: false,
  envName: "production",
})?.code;

function executeEntry(failingModule?: string, failCaptureInstall = false, failRegister = false) {
  const loaded: string[] = [];
  const registerApp = vi.fn(() => {
    if (failRegister) throw new TypeError("Root registration failed");
  });
  const registerRecovery = vi.fn();
  const log = vi.fn();
  const appRoot = () => null;

  const modules: Record<string, unknown> = {
    "./src/entry/run-startup": { runStartup },
    "./src/polyfills/install-early": {},
    "./src/native-splash": { keepNativeSplash: vi.fn() },
    "./src/watchdog": { startWatchdog: vi.fn() },
    "./src/styles/unistyles": {},
    "@expo/metro-runtime": {},
    "expo-router/build/fast-refresh": {},
    "./src/features/diagnostics/client-errors/capture": {
      installGlobalClientErrorCapture: vi.fn(() => {
        if (failCaptureInstall) throw new Error("Failed installing capture");
      }),
    },
    "./src/features/diagnostics/error-history/record": { setErrorHistoryDeviceIdentity: vi.fn() },
    "./src/utils/client-id": { getOrCreateClientId: () => Promise.resolve("client-id") },
    "./src/root-app": { RootApp: appRoot },
    "./src/data/query-client": { queryClient: { invalidateQueries: vi.fn() } },
    "./src/hooks/use-is-local-daemon": { observeLocalDaemonServerId: () => ({}) },
    "./src/runtime/host-runtime": { getHostRuntimeStore: () => ({}) },
    "./src/stores/session-store": {
      useSessionStore: { getState: () => ({ sessions: {} }), subscribe: vi.fn() },
    },
    "./src/plugins/audio-output": { pluginAudioOutput: {} },
    "./src/plugins/catalog-sync": { startPluginCatalogSync: vi.fn() },
    "./src/plugins/execution-approval": { pluginExecutionApprovals: {} },
    "./src/plugins/plugin-list": {
      pluginListQueryKey: (serverId: string) => ["plugins", serverId],
    },
    "./src/plugins/registry": { pluginRegistry: {} },
    "./src/workspace-tabs/sweep-orphaned-drafts": {
      sweepOrphanedWorkspaceDrafts: vi.fn(async () => {}),
    },
    "expo-router/build/renderRootComponent": { renderRootComponent: registerApp },
    "./src/entry/startup-recovery": { registerStartupRecovery: registerRecovery },
  };

  runInNewContext(entryCode ?? "", {
    require: (id: string) => {
      loaded.push(id);
      if (id === failingModule) throw new Error(`Failed loading ${id}`);
      if (!(id in modules)) throw new Error(`Unexpected import ${id}`);
      return modules[id];
    },
    console: { error: log },
  });

  return { loaded, registerApp, registerRecovery, log, appRoot };
}

describe("production entry bootstrap", () => {
  it("loads polyfills before app modules and registers the normal root", () => {
    const result = executeEntry();

    expect(result.loaded).toEqual([
      "./src/entry/run-startup",
      "./src/polyfills/install-early",
      "./src/native-splash",
      "./src/styles/unistyles",
      "@expo/metro-runtime",
      "expo-router/build/fast-refresh",
      "./src/features/diagnostics/client-errors/capture",
      "./src/features/diagnostics/error-history/record",
      "./src/utils/client-id",
      "./src/watchdog",
      "./src/root-app",
      "./src/data/query-client",
      "./src/hooks/use-is-local-daemon",
      "./src/runtime/host-runtime",
      "./src/stores/session-store",
      "./src/plugins/audio-output",
      "./src/plugins/catalog-sync",
      "./src/plugins/execution-approval",
      "./src/plugins/plugin-list",
      "./src/plugins/registry",
      "./src/workspace-tabs/sweep-orphaned-drafts",
      "expo-router/build/renderRootComponent",
    ]);
    expect(result.registerApp).toHaveBeenCalledExactlyOnceWith(result.appRoot);
    expect(result.registerRecovery).not.toHaveBeenCalled();
  });

  it("registers recovery if an app module fails before RootApp is available", () => {
    const result = executeEntry("./src/styles/unistyles");

    expect(result.loaded.at(-1)).toBe("./src/entry/startup-recovery");
    expect(result.registerApp).not.toHaveBeenCalled();
    expect(result.registerRecovery).toHaveBeenCalledWith("styles", expect.any(Error));
    expect(result.log).toHaveBeenCalledWith(
      "[AmbleStartup] Failed during styles",
      expect.any(Error),
    );
  });

  it("distinguishes a capture module failure from an installation failure", () => {
    const moduleFailure = executeEntry("./src/features/diagnostics/client-errors/capture");
    expect(moduleFailure.registerRecovery).toHaveBeenCalledWith(
      "error-capture-module",
      expect.any(Error),
    );

    const installFailure = executeEntry(undefined, true);
    expect(installFailure.registerRecovery).toHaveBeenCalledWith(
      "error-capture-install",
      expect.any(Error),
    );
  });

  it("identifies the failing app root import, renderer import, or registration call", () => {
    const rootModule = executeEntry("./src/root-app");
    expect(rootModule.registerRecovery).toHaveBeenCalledWith("app-root-module", expect.any(Error));

    const renderer = executeEntry("expo-router/build/renderRootComponent");
    expect(renderer.registerRecovery).toHaveBeenCalledWith("app-root-renderer", expect.any(Error));

    const registration = executeEntry(undefined, false, true);
    expect(registration.registerRecovery).toHaveBeenCalledWith(
      "app-root-register",
      expect.any(TypeError),
    );
  });
});
