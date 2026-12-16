import { EventEmitter } from "node:events";
import { expect, test, vi } from "vitest";
import { PrivatePreviewHost } from "./host.js";

test("bound relay RTC selects paid transport before any app admission", () => {
  const attachTransport = vi.fn();
  const host = Object.create(PrivatePreviewHost.prototype) as PrivatePreviewHost;
  Object.assign(host, { attachTransport });
  const socket = Object.assign(new EventEmitter(), { send: async () => {}, close: vi.fn() });
  const binding = {
    principalId: "owner",
    target: { workspaceId: "w", scriptName: "web" },
    transport: "relay" as const,
  };
  host.attachRtcBound(socket, binding);
  expect(attachTransport).toHaveBeenCalledWith(socket, undefined, "relay", binding);
  host.attachRtcBound(socket, { principalId: binding.principalId, target: binding.target });
  expect(attachTransport.mock.calls[1]?.[2]).toBe("rtc");
});

test("relay admission follows preview entitlement while remote RTC (hosted TURN) stays paid", async () => {
  const host = Object.create(PrivatePreviewHost.prototype) as PrivatePreviewHost;
  const target = { workspaceId: "w", scriptName: "web" };
  const authenticated = { id: "remote:owner", target, launchPolicy: "start-or-attach" };
  let paid = false;
  Object.assign(host, {
    authenticateRemote: vi.fn(async () => authenticated),
    entitlement: {
      limits: () => ({ relayLivePreview: true }),
      tier: () => (paid ? "premium" : "free"),
    },
  });
  const authenticate = (
    host as unknown as {
      authenticateTransport(input: object, transport: string, binding: object): Promise<unknown>;
    }
  ).authenticateTransport.bind(host);
  const input = { credential: "paired", remote: target };
  const binding = { principalId: "owner", target };
  // Free hosts can authenticate relay app preview (metered separately by remoteAccessTime).
  expect(await authenticate(input, "relay", binding)).toMatchObject({ id: "remote:owner" });
  // Free is local and LAN only for RTC (hosted TURN stays paid).
  await expect(authenticate(input, "rtc", binding)).rejects.toThrow();
  await expect(
    authenticate(input, "rtc", { ...binding, attestedRoute: "relay" }),
  ).rejects.toThrow();
  expect(await authenticate(input, "rtc", { ...binding, attestedRoute: "lan" })).toMatchObject({
    id: "rtc-local:remote:owner",
  });
  paid = true;
  expect(await authenticate(input, "relay", binding)).toMatchObject({ id: "remote:owner" });
  expect(await authenticate(input, "rtc", { ...binding, attestedRoute: "relay" })).toMatchObject({
    id: "rtc:remote:owner",
  });
  await expect(authenticate(input, "relay", { ...binding, principalId: "other" })).rejects.toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  await expect(
    authenticate(input, "relay", { ...binding, target: { ...target, workspaceId: "other" } }),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
});
