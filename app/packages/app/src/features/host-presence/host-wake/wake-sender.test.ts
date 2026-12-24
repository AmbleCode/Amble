import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GLOBAL_WAKE_BROADCAST, HostWakeError, type WakeTarget } from "./contract";

const mocks = vi.hoisted(() => ({
  requireOptionalNativeModule: vi.fn(),
  getDesktopHost: vi.fn(),
}));
vi.mock("expo-modules-core", () => ({
  requireOptionalNativeModule: mocks.requireOptionalNativeModule,
}));
vi.mock("@/desktop/host", () => ({ getDesktopHost: mocks.getDesktopHost }));

import { createPlatformWakeSender as createElectronSender } from "./wake-sender.electron";
import { createPlatformWakeSender as createNativeSender } from "./wake-sender.native";
import { createPlatformWakeSender as createWebSender } from "./wake-sender.web";

const TARGETS: WakeTarget[] = [
  { mac: "02:11:22:33:44:55", broadcast: "192.168.1.255", address: "192.168.1.20" },
  { mac: "02:aa:bb:cc:dd:ee", broadcast: "10.0.0.255" },
];
const signal = () => new AbortController().signal;

async function denialCode(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    return error instanceof HostWakeError ? error.code : "not-host-wake-error";
  }
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("native wake sender", () => {
  it("loops cached targets with their host destinations through AmbleWake", async () => {
    const send = vi.fn(async () => {});
    const sender = createNativeSender({ send });
    await expect(sender.send(TARGETS, signal())).resolves.toBe(2);
    expect(send.mock.calls).toEqual([
      ["02:11:22:33:44:55", ["192.168.1.255", "192.168.1.20", GLOBAL_WAKE_BROADCAST]],
      ["02:aa:bb:cc:dd:ee", ["10.0.0.255", GLOBAL_WAKE_BROADCAST]],
    ]);
  });

  it("keeps going when one adapter fails and only fails on a total failure", async () => {
    const send = vi.fn(async (mac: string) => {
      if (mac === "02:11:22:33:44:55") throw new Error("private native detail");
    });
    await expect(createNativeSender({ send }).send(TARGETS, signal())).resolves.toBe(1);

    const allFail = vi.fn(async () => {
      throw new Error("private native detail");
    });
    await expect(
      denialCode(createNativeSender({ send: allFail }).send(TARGETS, signal())),
    ).resolves.toBe("WAKE_SEND_FAILED");
  });

  it("drops invalid cached targets and reports unavailable without the module", async () => {
    const send = vi.fn(async () => {});
    const sender = createNativeSender({ send });
    await expect(
      sender.send(
        [
          { mac: "bad", broadcast: "192.168.1.255" },
          { mac: "02:aa:bb:cc:dd:ee", broadcast: "8.8.8.8" },
        ],
        signal(),
      ),
    ).rejects.toMatchObject({ code: "WAKE_SEND_FAILED" });
    expect(send).not.toHaveBeenCalled();

    await expect(denialCode(createNativeSender(null).send(TARGETS, signal()))).resolves.toBe(
      "WAKE_UNAVAILABLE",
    );
  });

  it("stops between targets once the attempt is aborted", async () => {
    const controller = new AbortController();
    const send = vi.fn(async () => {
      controller.abort();
    });
    await expect(
      createNativeSender({ send }).send(TARGETS, controller.signal),
    ).rejects.toMatchObject({
      code: "WAKE_SEND_FAILED",
    });
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("electron wake sender", () => {
  it("sends each target's bounded host destinations through the desktop bridge", async () => {
    const sendWake = vi.fn(async () => {});
    mocks.getDesktopHost.mockReturnValue({
      network: { discoverHosts: vi.fn(), stopDiscovery: vi.fn(), sendWake },
    });
    await expect(createElectronSender().send(TARGETS, signal())).resolves.toBe(2);
    expect(sendWake.mock.calls).toEqual([
      ["02:11:22:33:44:55", ["192.168.1.255", "192.168.1.20", GLOBAL_WAKE_BROADCAST]],
      ["02:aa:bb:cc:dd:ee", ["10.0.0.255", GLOBAL_WAKE_BROADCAST]],
    ]);
  });

  it("keeps going when one target fails and rejects only a total failure", async () => {
    const sendWake = vi.fn(async (mac: string) => {
      if (mac === "02:11:22:33:44:55") throw new Error("bridge failed");
    });
    mocks.getDesktopHost.mockReturnValue({ network: { sendWake } });
    await expect(createElectronSender().send(TARGETS, signal())).resolves.toBe(1);
    const allFail = vi.fn(async () => {
      throw new Error("bridge failed");
    });
    mocks.getDesktopHost.mockReturnValue({ network: { sendWake: allFail } });
    await expect(denialCode(createElectronSender().send(TARGETS, signal()))).resolves.toBe(
      "WAKE_SEND_FAILED",
    );
  });

  it("is unavailable when the desktop bridge has no wake method", async () => {
    mocks.getDesktopHost.mockReturnValue({
      network: { discoverHosts: vi.fn(), stopDiscovery: vi.fn() },
    });
    await expect(denialCode(createElectronSender().send(TARGETS, signal()))).resolves.toBe(
      "WAKE_UNAVAILABLE",
    );
    mocks.getDesktopHost.mockReturnValue(null);
    await expect(denialCode(createElectronSender().send(TARGETS, signal()))).resolves.toBe(
      "WAKE_UNAVAILABLE",
    );
  });
});

describe("browser wake sender", () => {
  it("reports a typed unavailable denial", async () => {
    await expect(denialCode(createWebSender().send(TARGETS, signal()))).resolves.toBe(
      "WAKE_UNAVAILABLE",
    );
  });
});

afterEach(() => vi.unstubAllEnvs());

it("disables native and desktop packet delivery in the local build", async () => {
  vi.stubEnv("EXPO_PUBLIC_AMBLE_DISABLE_REMOTE_WAKE", "1");
  const nativeSend = vi.fn();
  const desktopSend = vi.fn();
  mocks.getDesktopHost.mockReturnValue({ network: { sendWake: desktopSend } });
  expect(await denialCode(createNativeSender({ send: nativeSend }).send(TARGETS, signal()))).toBe(
    "WAKE_UNAVAILABLE",
  );
  expect(await denialCode(createElectronSender().send(TARGETS, signal()))).toBe("WAKE_UNAVAILABLE");
  expect(nativeSend).not.toHaveBeenCalled();
  expect(desktopSend).not.toHaveBeenCalled();
});
