import { describe, expect, it, vi } from "vitest";
import {
  DESKTOP_UPDATE_UNREACHABLE_ERROR,
  resolveDesktopUpdateBridgeClient,
} from "./desktop-update-bridge-client.js";

const env = {
  AMBLE_DESKTOP_UPDATE_BRIDGE_URL: "http://127.0.0.1:4555/app-update",
  AMBLE_DESKTOP_UPDATE_BRIDGE_TOKEN: "tok",
};

function ndjson(...events: object[]): Response {
  return new Response(events.map((e) => JSON.stringify(e)).join("\n") + "\n", { status: 200 });
}

describe("resolveDesktopUpdateBridgeClient", () => {
  it("is absent without a configured bridge", () => {
    expect(resolveDesktopUpdateBridgeClient({})).toBeNull();
  });

  it("refuses a non-loopback address", () => {
    expect(
      resolveDesktopUpdateBridgeClient({
        ...env,
        AMBLE_DESKTOP_UPDATE_BRIDGE_URL: "http://example.com/app-update",
      }),
    ).toBeNull();
  });

  it("sends the token and relays phases and the result", async () => {
    const fetchImpl = vi.fn(async () =>
      ndjson(
        { kind: "phase", phase: "starting" },
        { kind: "phase", phase: "bogus" },
        { kind: "phase", phase: "installing" },
        { kind: "result", success: true, error: null, newVersion: "2.0.0", restarting: true },
      ),
    );
    const phases: string[] = [];
    const client = resolveDesktopUpdateBridgeClient(env, fetchImpl as unknown as typeof fetch)!;
    const result = await client.update((p) => phases.push(p));
    expect(phases).toEqual(["starting", "installing"]);
    expect(result).toEqual({ success: true, error: null, newVersion: "2.0.0", restarting: true });
    expect(fetchImpl).toHaveBeenCalledWith(
      env.AMBLE_DESKTOP_UPDATE_BRIDGE_URL,
      expect.objectContaining({ headers: { authorization: "Bearer tok" } }),
    );
  });

  it("reports an unreachable desktop app", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    });
    const client = resolveDesktopUpdateBridgeClient(env, fetchImpl as unknown as typeof fetch)!;
    expect(await client.update(() => undefined)).toMatchObject({
      success: false,
      error: DESKTOP_UPDATE_UNREACHABLE_ERROR,
    });
  });

  it("fails when the stream ends without a result", async () => {
    const fetchImpl = vi.fn(async () => ndjson({ kind: "phase", phase: "starting" }));
    const client = resolveDesktopUpdateBridgeClient(env, fetchImpl as unknown as typeof fetch)!;
    expect((await client.update(() => undefined)).success).toBe(false);
  });
});
