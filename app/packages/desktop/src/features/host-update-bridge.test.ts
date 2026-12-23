import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HOST_UPDATE_BRIDGE_PATH,
  runHostUpdate,
  startHostUpdateBridge,
  type HostUpdateBridge,
  type HostUpdateBridgeDeps,
  type HostUpdateBridgeEvent,
} from "./host-update-bridge";

function check(over: Partial<Awaited<ReturnType<HostUpdateBridgeDeps["check"]>>> = {}) {
  return {
    hasUpdate: true,
    readyToInstall: false,
    downloading: false,
    currentVersion: "1.0.0",
    latestVersion: "1.1.0",
    body: null,
    date: null,
    errorMessage: null,
    ...over,
  };
}

function deps(over: Partial<HostUpdateBridgeDeps> = {}): HostUpdateBridgeDeps {
  return {
    currentVersion: () => "1.0.0",
    releaseChannel: async () => "stable",
    check: async () => check(),
    install: async (_input, onBeforeQuit) => {
      await onBeforeQuit();
      return { installed: true, version: "1.1.0", message: "ok" };
    },
    stopDaemon: async () => undefined,
    ...over,
  };
}

async function collect(d: HostUpdateBridgeDeps): Promise<HostUpdateBridgeEvent[]> {
  const events: HostUpdateBridgeEvent[] = [];
  await runHostUpdate(d, (e) => events.push(e));
  return events;
}

describe("runHostUpdate", () => {
  it("reports phases, stops the daemon before quitting, and marks the app as restarting", async () => {
    const stopDaemon = vi.fn(async () => undefined);
    const events = await collect(deps({ stopDaemon }));
    expect(events.map((e) => (e.kind === "phase" ? e.phase : "result"))).toEqual([
      "starting",
      "downloading",
      "installing",
      "complete",
      "result",
    ]);
    expect(stopDaemon).toHaveBeenCalledOnce();
    expect(events.at(-1)).toMatchObject({ success: true, newVersion: "1.1.0", restarting: true });
  });

  it("succeeds without restarting when already current", async () => {
    const install = vi.fn();
    const events = await collect(deps({ check: async () => check({ hasUpdate: false }), install }));
    expect(install).not.toHaveBeenCalled();
    expect(events.at(-1)).toMatchObject({ success: true, restarting: false });
  });

  it("fails with the check error", async () => {
    const events = await collect(deps({ check: async () => check({ errorMessage: "feed down" }) }));
    expect(events.at(-1)).toMatchObject({ success: false, error: "feed down" });
  });

  it("fails when the installer does not start", async () => {
    const events = await collect(
      deps({ install: async () => ({ installed: false, version: null, message: "nope" }) }),
    );
    expect(events.at(-1)).toMatchObject({ success: false, error: "nope", restarting: false });
  });
});

describe("startHostUpdateBridge", () => {
  let bridge: HostUpdateBridge | null = null;
  afterEach(async () => {
    await bridge?.close();
    bridge = null;
  });

  async function start(d = deps()) {
    bridge = await startHostUpdateBridge(d);
    const base = new URL(bridge.environment.AMBLE_DESKTOP_UPDATE_BRIDGE_URL);
    return { base, token: bridge.environment.AMBLE_DESKTOP_UPDATE_BRIDGE_TOKEN };
  }

  it("listens on loopback only", async () => {
    const { base } = await start();
    expect(base.hostname).toBe("127.0.0.1");
    expect(base.pathname).toBe(HOST_UPDATE_BRIDGE_PATH);
  });

  it("rejects a missing or wrong token without running an update", async () => {
    const install = vi.fn();
    const { base, token } = await start(deps({ install }));
    expect((await fetch(base, { method: "POST" })).status).toBe(401);
    expect(
      (await fetch(base, { method: "POST", headers: { authorization: `Bearer x${token}` } }))
        .status,
    ).toBe(401);
    expect(install).not.toHaveBeenCalled();
  });

  it("rejects other methods and paths", async () => {
    const { base, token } = await start();
    const headers = { authorization: `Bearer ${token}` };
    expect((await fetch(base, { headers })).status).toBe(404);
    expect((await fetch(new URL("/other", base), { method: "POST", headers })).status).toBe(404);
  });

  it("streams NDJSON events for an authorized request", async () => {
    const { base, token } = await start();
    const response = await fetch(base, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    });
    const lines = (await response.text())
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    expect(lines.at(-1)).toMatchObject({ kind: "result", success: true, restarting: true });
  });
});
