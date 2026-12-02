import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { startDirectPairingNotifications } from "./direct-notifications.js";

const fixture = vi.hoisted(() => ({
  read: vi.fn(),
  show: vi.fn(),
  once: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("electron", () => ({
  app: { once: fixture.once, removeListener: fixture.remove },
  dialog: { showMessageBox: fixture.show },
}));
vi.mock("../../../daemon/local-owner-http.js", () => ({ requestLocalOwner: fixture.read }));
const request = { id: "e50aa282-2769-4902-bb44-773b071156da", expiresAt: 100_000 };
const invitation = {
  kind: "amble-owner-lan-enrollment-v1",
  code: "789012",
  offer: {
    kind: "amble-owner-lan-v1",
    serverId: "host",
    daemonPublicKeyB64: "A".repeat(43) + "=",
    endpoint: { address: "192.168.1.20", port: 6792 },
  },
  permissions: ["workspace.read"],
};
let stop: (() => void) | undefined;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1000);
  fixture.read
    .mockReset()
    .mockImplementation(async (_owner, route) =>
      route === "/nearby-code" ? invitation : { requests: [] },
    );
  fixture.show.mockReset().mockResolvedValue({ response: 0 });
  fixture.once.mockClear();
  fixture.remove.mockClear();
});
afterEach(() => {
  stop?.();
  stop = undefined;
  vi.useRealTimers();
});

it("polls codes only through local owner IPC and registers one notification lifecycle", async () => {
  fixture.read.mockResolvedValueOnce({ requests: [request] });
  stop = startDirectPairingNotifications();
  expect(startDirectPairingNotifications()).toBe(stop);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(fixture.read).toHaveBeenNthCalledWith(1, "remote-access", "/direct-notices", {});
  expect(fixture.read).toHaveBeenNthCalledWith(2, "remote-access", "/nearby-code", {});
  expect(fixture.read).toHaveBeenCalledTimes(2);
  expect(fixture.show).toHaveBeenCalledOnce();
  expect(fixture.show.mock.calls[0][0].message).toBe("Pairing code: 789012");
  expect(fixture.once).toHaveBeenCalledOnce();
  stop();
  stop = undefined;
  expect(vi.getTimerCount()).toBe(0);
  expect(fixture.remove).toHaveBeenCalledOnce();
});

it("rejects malformed or expired responses without showing any code", async () => {
  fixture.read.mockResolvedValueOnce({ requests: [request], credential: "secret" });
  stop = startDirectPairingNotifications();
  await vi.advanceTimersByTimeAsync(10_000);
  fixture.read.mockResolvedValueOnce({ requests: [{ ...request, expiresAt: 1 }] });
  await vi.advanceTimersByTimeAsync(30_000);
  expect(fixture.read).toHaveBeenCalledTimes(2);
  expect(fixture.show).not.toHaveBeenCalled();
});

it("serializes dialogs and ignores a host response after shutdown", async () => {
  let complete: (value: unknown) => void = () => {};
  fixture.read.mockReturnValueOnce(
    new Promise((resolve) => {
      complete = resolve;
    }),
  );
  stop = startDirectPairingNotifications();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(fixture.read).toHaveBeenCalledOnce();
  stop();
  stop = undefined;
  complete({ requests: [request] });
  await Promise.resolve();
  expect(fixture.show).not.toHaveBeenCalled();
});

it("waits for one dialog to close before showing the next bounded request", async () => {
  const second = { ...request, id: "c14de666-8aee-4a8e-924e-b3402bcf6285" };
  fixture.read.mockResolvedValueOnce({ requests: [request, second] });
  let finish: () => void = () => {};
  fixture.show.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  stop = startDirectPairingNotifications();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(fixture.read).toHaveBeenCalledTimes(2);
  expect(fixture.show).toHaveBeenCalledOnce();
  finish();
  await vi.advanceTimersByTimeAsync(0);
  expect(fixture.show).toHaveBeenCalledTimes(2);
  expect(fixture.show.mock.calls[1][0].message).toBe("Pairing code: 789012");
});

it("never displays a legacy code when code-only preparation is unsupported or malformed", async () => {
  fixture.read
    .mockResolvedValueOnce({ requests: [request] })
    .mockRejectedValueOnce(new Error("unsupported"));
  stop = startDirectPairingNotifications();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(fixture.show).not.toHaveBeenCalled();
  fixture.read
    .mockResolvedValueOnce({ requests: [request] })
    .mockResolvedValueOnce({ code: "123456" });
  await vi.advanceTimersByTimeAsync(30_000);
  expect(fixture.read).toHaveBeenCalledTimes(4);
  expect(fixture.show).not.toHaveBeenCalled();
});
it("does not show a prepared code after shutdown", async () => {
  let finish!: (value: unknown) => void;
  fixture.read.mockResolvedValueOnce({ requests: [request] }).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  stop = startDirectPairingNotifications();
  await vi.advanceTimersByTimeAsync(10_000);
  stop();
  stop = undefined;
  finish(invitation);
  await Promise.resolve();
  expect(fixture.show).not.toHaveBeenCalled();
});


it("backs off unreachable IPC without overlapping requests", async () => {
  fixture.read.mockRejectedValueOnce(new Error("offline"));
  stop = startDirectPairingNotifications();
  await vi.advanceTimersByTimeAsync(9999);
  expect(fixture.read).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(fixture.read).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(29_999);
  expect(fixture.read).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(fixture.read).toHaveBeenCalledTimes(2);
});
