import { afterEach, expect, it, vi } from "vitest";
import { createQueueDeviceLabelSource, getQueueDeviceLabel } from "./device-label";

const env = vi.hoisted(() => ({
  platform: "web",
  name: "Chrome",
  desktop: null as null | { invoke: ReturnType<typeof vi.fn> },
}));
vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return env.platform;
    },
  },
}));
vi.mock("expo-constants", () => ({
  default: {
    get deviceName() {
      return env.name;
    },
  },
}));
vi.mock("@/desktop/host", () => ({ getDesktopHost: () => env.desktop }));
afterEach(() => {
  env.platform = "web";
  env.name = "Chrome";
  env.desktop = null;
});

it("uses only the local desktop's hostname, even when talking to another host", async () => {
  env.desktop = { invoke: vi.fn().mockResolvedValue({ hostname: "Robinsons-Macbook-Air" }) };
  expect(await getQueueDeviceLabel()).toBe("Robinsons-Macbook-Air");
  expect(env.desktop.invoke).toHaveBeenCalledWith("desktop_daemon_status");
});
it("uses the saved name of the originating local desktop over its hostname", async () => {
  env.desktop = {
    invoke: vi.fn().mockResolvedValue({ serverId: "sender-pc", hostname: "DESKTOP-AB123" }),
  };
  expect(
    await getQueueDeviceLabel((serverId) =>
      serverId === "sender-pc"
        ? { serverId, label: "Robinson's PC", hostname: "DESKTOP-AB123" }
        : undefined,
    ),
  ).toBe("Robinson's PC");
  expect(await getQueueDeviceLabel(() => undefined)).toBe("DESKTOP-AB123");
});
it("uses a later saved local rename without probing the daemon again", async () => {
  env.desktop = {
    invoke: vi.fn().mockResolvedValue({ serverId: "sender-pc", hostname: "DESKTOP-AB123" }),
  };
  let savedName = "Robinson's PC";
  const source = createQueueDeviceLabelSource((serverId) =>
    serverId === "sender-pc" ? { serverId, label: savedName } : undefined,
  );
  expect(await source()).toBe("Robinson's PC");
  savedName = "Studio computer";
  expect(await source()).toBe("Studio computer");
  expect(env.desktop.invoke).toHaveBeenCalledTimes(1);
});
it("rechecks a stopped local daemon before the next queued publication", async () => {
  env.desktop = {
    invoke: vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ serverId: "sender-pc", hostname: "DESKTOP-AB123" }),
  };
  const source = createQueueDeviceLabelSource((serverId) =>
    serverId === "sender-pc" ? { serverId, label: "Robinson's PC" } : undefined,
  );
  expect(await source()).toBe("Desktop");
  expect(await source()).toBe("Robinson's PC");
  expect(env.desktop.invoke).toHaveBeenCalledTimes(2);
});
it("uses the available native device name without desktop commands", async () => {
  env.platform = "ios";
  env.name = "Robinson's iPhone";
  expect(await getQueueDeviceLabel()).toBe("Robinson's iPhone");
});
it("uses a browser label when the browser cannot expose a computer name", async () => {
  expect(await getQueueDeviceLabel()).toBe("Chrome");
});
it("does not block the queue when a local desktop name is unavailable", async () => {
  env.desktop = { invoke: vi.fn().mockRejectedValue(new Error("unavailable")) };
  expect(await getQueueDeviceLabel()).toBe("Desktop");
});
it("bounds display metadata and strips control characters", async () => {
  env.platform = "ios";
  env.name = "\n  Phone\u0000 " + "x".repeat(100);
  const name = await getQueueDeviceLabel();
  expect(name).toHaveLength(64);
  expect(name.startsWith("Phone ")).toBe(true);
});
