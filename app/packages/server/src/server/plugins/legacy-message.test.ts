import { describe, expect, it, vi } from "vitest";
import type { LegacyMessageRoute } from "./index.js";
import { dispatchLegacyMessage } from "./legacy-message.js";

const access = { permissions: ["daemon.manage", "access.manage"], allowDeveloper: false };

function setup(route: LegacyMessageRoute | undefined, authorized: () => boolean = () => true) {
  const emitted: unknown[] = [];
  const deps = {
    route: () => route,
    authorized,
    emit: (message: unknown) => emitted.push(message),
  };
  return { deps, emitted };
}

const request = { type: "legacy.example.request", requestId: "r1", command: { operation: "x" } };

describe("dispatchLegacyMessage", () => {
  it("leaves requests that no moved feature owns to the host", () => {
    const { deps, emitted } = setup(undefined);
    expect(dispatchLegacyMessage(deps, request)).toBeUndefined();
    expect(emitted).toEqual([]);
  });

  it("tells the person to install the plugin while no owner runs", async () => {
    const { deps, emitted } = setup({
      kind: "moved",
      featureLabel: "Gateway",
      pluginId: "owner",
      access,
    });
    await dispatchLegacyMessage(deps, request);
    expect(emitted).toEqual([
      {
        type: "rpc_error",
        payload: {
          requestId: "r1",
          requestType: "legacy.example.request",
          code: "FEATURE_MOVED_TO_PLUGIN",
          error: expect.stringContaining("Install the owner plugin"),
        },
      },
    ]);
  });

  it("hands the whole request to the owner and wraps the answer in the response type", async () => {
    const invoke = vi.fn(async () => ({ version: "1", requestId: "ignored" }));
    const { deps, emitted } = setup({
      kind: "delegate",
      responseType: "legacy.example.response",
      invoke,
      access,
    });
    await dispatchLegacyMessage(deps, request);
    expect(invoke).toHaveBeenCalledWith(request);
    expect(emitted).toEqual([
      { type: "legacy.example.response", payload: { version: "1", requestId: "r1" } },
    ]);
  });

  it.each([
    ["a plugin failure", async () => Promise.reject(new Error("secret path /x"))],
    ["a non-object answer", async () => "text"],
    ["a null answer", async () => null],
  ])("reports %s without leaking its detail", async (_name, invoke) => {
    const { deps, emitted } = setup({
      kind: "delegate",
      responseType: "legacy.example.response",
      invoke,
      access,
    });
    await dispatchLegacyMessage(deps, request);
    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toMatchObject({
      type: "rpc_error",
      payload: { requestId: "r1", code: "FEATURE_PLUGIN_FAILED" },
    });
    expect(JSON.stringify(emitted)).not.toContain("secret path");
  });

  it("refuses an unauthorized sender before it reveals or calls anything", async () => {
    const invoke = vi.fn(async () => ({}));
    const { deps, emitted } = setup(
      { kind: "delegate", responseType: "legacy.example.response", invoke, access },
      () => false,
    );
    await dispatchLegacyMessage(deps, request);
    expect(invoke).not.toHaveBeenCalled();
    expect(emitted).toEqual([
      {
        type: "rpc_error",
        payload: expect.objectContaining({ code: "FEATURE_DENIED", requestId: "r1" }),
      },
    ]);
    const moved = setup(
      { kind: "moved", featureLabel: "Gateway", pluginId: "owner", access },
      () => false,
    );
    await dispatchLegacyMessage(moved.deps, request);
    expect(JSON.stringify(moved.emitted)).not.toContain("owner");
  });

  it("drops the answer when authority is revoked while the plugin works", async () => {
    let allowed = true;
    const { deps, emitted } = setup(
      {
        kind: "delegate",
        responseType: "legacy.example.response",
        invoke: async () => {
          allowed = false;
          return { ok: true };
        },
        access,
      },
      () => allowed,
    );
    await dispatchLegacyMessage(deps, request);
    expect(emitted).toEqual([]);
  });
});
