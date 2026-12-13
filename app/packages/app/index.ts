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
      // Defined while the bundle loads, so a place crossing can be delivered to a closed app.
      name: "phone-place-task",
      run: () => {
        require("./src/features/phone-data/place-monitor").definePlaceTask();
      },
    },
    {
      name: "app-root-module",
      run: () => {
        RootApp = require("./src/root-app").RootApp;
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
