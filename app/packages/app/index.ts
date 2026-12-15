// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { runStartup } from "./src/entry/run-startup";

let installClientErrorCapture: (() => void) | undefined;
let RootApp: typeof import("./src/root-app").RootApp | undefined;
let renderRootComponent:
  | typeof import("expo-router/build/renderRootComponent").renderRootComponent
  | undefined;

// Keep application imports inside guarded steps. Static imports are evaluated
// before this file runs, including before the crypto polyfill and error capture.
runStartup(
  [
    {
      name: "runtime-polyfills",
      run: () => {
        const runtime = require("./src/polyfills/install-early");
        return runtime;
      },
    },
    { name: "native-splash", run: () => require("./src/native-splash").keepNativeSplash() },
    { name: "styles", run: () => require("./src/styles/unistyles") },
    {
      name: "metro-runtime",
      run: () => {
        const runtime = require("@expo/metro-runtime");
        return runtime;
      },
    },
    {
      name: "fast-refresh",
      run: () => {
        const runtime = require("expo-router/build/fast-refresh");
        return runtime;
      },
    },
    {
      name: "error-capture-module",
      run: () => {
        installClientErrorCapture =
          require("./src/features/diagnostics/client-errors/capture").installGlobalClientErrorCapture;
      },
    },
    {
      name: "error-capture-install",
      run: () => {
        if (!installClientErrorCapture) throw new Error("Client error capture is unavailable");
        installClientErrorCapture();
      },
    },
    {
      name: "device-identity",
      run: () => {
        const {
          setErrorHistoryDeviceIdentity,
        } = require("./src/features/diagnostics/error-history/record");
        const { getOrCreateClientId } = require("./src/utils/client-id");
        void getOrCreateClientId().then((clientId: string) =>
          setErrorHistoryDeviceIdentity({ clientId }),
        );
      },
    },
    {
      name: "watchdog",
      run: () => {
        require("./src/watchdog").startWatchdog();
      },
    },
    {
      name: "app-root-module",
      run: () => {
        RootApp = require("./src/root-app").RootApp;
      },
    },
    {
      name: "plugin-catalog",
      run: () => {
        const { queryClient } = require("./src/data/query-client");
        const { observeLocalDaemonServerId } = require("./src/hooks/use-is-local-daemon");
        const { getHostRuntimeStore } = require("./src/runtime/host-runtime");
        const { useSessionStore } = require("./src/stores/session-store");
        const { pluginAudioOutput } = require("./src/plugins/audio-output");
        const {
          startPluginCatalogSync,
        }: typeof import("./src/plugins/catalog-sync") = require("./src/plugins/catalog-sync");
        const { pluginExecutionApprovals } = require("./src/plugins/execution-approval");
        const { pluginListQueryKey } = require("./src/plugins/plugin-list");
        const { pluginRegistry } = require("./src/plugins/registry");
        startPluginCatalogSync({
          hosts: getHostRuntimeStore(),
          features: {
            get: (serverId) => useSessionStore.getState().sessions[serverId]?.serverInfo ?? null,
            subscribe: (listener) => useSessionStore.subscribe(listener),
          },
          localDaemon: observeLocalDaemonServerId(),
          audio: pluginAudioOutput,
          registry: pluginRegistry,
          approvals: pluginExecutionApprovals,
          onCatalogChanged: (serverId) => {
            void queryClient.invalidateQueries({ queryKey: pluginListQueryKey(serverId) });
          },
        });
        void require("./src/workspace-tabs/sweep-orphaned-drafts").sweepOrphanedWorkspaceDrafts();
      },
    },
    {
      name: "app-root-renderer",
      run: () => {
        renderRootComponent = require("expo-router/build/renderRootComponent").renderRootComponent;
      },
    },
    {
      name: "app-root-register",
      run: () => {
        if (!RootApp || !renderRootComponent) throw new Error("App root registration unavailable");
        renderRootComponent(RootApp);
      },
    },
  ],
  ({ name, error }) => {
    console.error(`[AmbleStartup] Failed during ${name}`, error);
    require("./src/entry/startup-recovery").registerStartupRecovery(name, error);
  },
);
