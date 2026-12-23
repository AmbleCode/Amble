// Amble: lets a desktop-managed daemon ask its own Amble Desktop app to update.
// The daemon is a separate process with no line back to Electron, so the app opens a
// loopback-only endpoint and hands the daemon its address and a one-time token through the
// daemon's launch environment. Authorization for the remote request itself stays with the
// daemon (`daemon.manage`); this endpoint only proves the caller is the daemon we launched.
import { randomBytes, timingSafeEqual } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { AppReleaseChannel } from "./app-update-rollout.js";
import type { AppUpdateCheckResult, AppUpdateInstallResult } from "./app-update-service.js";

export type HostUpdatePhase = "starting" | "downloading" | "installing" | "complete";

export type HostUpdateBridgeEvent =
  | { kind: "phase"; phase: HostUpdatePhase }
  | {
      kind: "result";
      success: boolean;
      error: string | null;
      newVersion: string | null;
      /** True when the app is quitting to install, so the daemon must not restart itself. */
      restarting: boolean;
    };

export interface HostUpdateBridgeDeps {
  currentVersion(): string;
  releaseChannel(): Promise<AppReleaseChannel>;
  check(input: {
    currentVersion: string;
    releaseChannel: AppReleaseChannel;
  }): Promise<AppUpdateCheckResult>;
  install(
    input: { currentVersion: string; releaseChannel: AppReleaseChannel },
    onBeforeQuit: () => Promise<void>,
  ): Promise<AppUpdateInstallResult>;
  /** Stops the managed daemon before the installer quits the app. */
  stopDaemon(): Promise<void>;
}

export interface HostUpdateBridge {
  /** Environment for the daemon launch; only valid while the bridge is running. */
  readonly environment: Record<string, string>;
  close(): Promise<void>;
}

export const HOST_UPDATE_BRIDGE_PATH = "/app-update";

export async function runHostUpdate(
  deps: HostUpdateBridgeDeps,
  emit: (event: HostUpdateBridgeEvent) => void,
): Promise<void> {
  const fail = (error: string) =>
    emit({ kind: "result", success: false, error, newVersion: null, restarting: false });
  try {
    emit({ kind: "phase", phase: "starting" });
    const currentVersion = deps.currentVersion();
    const releaseChannel = await deps.releaseChannel();
    const checked = await deps.check({ currentVersion, releaseChannel });
    if (checked.errorMessage) return fail(checked.errorMessage);
    if (!checked.hasUpdate) {
      emit({ kind: "phase", phase: "complete" });
      emit({
        kind: "result",
        success: true,
        error: null,
        newVersion: currentVersion,
        restarting: false,
      });
      return;
    }
    emit({ kind: "phase", phase: "downloading" });
    // The installer stops the daemon and quits the app, so announce the last phase first;
    // the daemon's connection to remote clients ends there and they reconnect to the new build.
    const result = await deps.install({ currentVersion, releaseChannel }, async () => {
      emit({ kind: "phase", phase: "installing" });
      await deps.stopDaemon();
    });
    if (!result.installed) return fail(result.errorMessage ?? result.message);
    emit({ kind: "phase", phase: "complete" });
    emit({
      kind: "result",
      success: true,
      error: null,
      newVersion: result.version ?? checked.latestVersion,
      restarting: true,
    });
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}

function tokenMatches(header: string | undefined, token: string): boolean {
  const expected = Buffer.from(`Bearer ${token}`);
  const actual = Buffer.from(header ?? "");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function startHostUpdateBridge(deps: HostUpdateBridgeDeps): Promise<HostUpdateBridge> {
  const token = randomBytes(32).toString("hex");
  let running = false;

  const server = http.createServer((req, res) => {
    if (req.method !== "POST" || req.url !== HOST_UPDATE_BRIDGE_PATH) {
      res.writeHead(404).end();
      return;
    }
    if (!tokenMatches(req.headers.authorization, token)) {
      res.writeHead(401).end();
      return;
    }
    if (running) {
      res.writeHead(409).end();
      return;
    }
    running = true;
    res.writeHead(200, { "content-type": "application/x-ndjson", "cache-control": "no-store" });
    void runHostUpdate(deps, (event) => {
      if (!res.writableEnded) res.write(`${JSON.stringify(event)}\n`);
    }).finally(() => {
      running = false;
      if (!res.writableEnded) res.end();
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const { port } = server.address() as AddressInfo;

  return {
    environment: {
      AMBLE_DESKTOP_UPDATE_BRIDGE_URL: `http://127.0.0.1:${port}${HOST_UPDATE_BRIDGE_PATH}`,
      AMBLE_DESKTOP_UPDATE_BRIDGE_TOKEN: token,
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
