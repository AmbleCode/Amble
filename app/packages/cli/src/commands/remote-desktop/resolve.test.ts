import { describe, expect, it } from "vitest";
import type { HostSummary } from "@getpaseo/client";
import {
  remoteDesktopComputers,
  requireRemoteDesktopScreen,
  resolveRemoteDesktopComputer,
} from "./resolve.js";

function host(patch: Partial<HostSummary>): HostSummary {
  return {
    registrationId: "reg-1",
    serverId: "srv-1",
    label: "Studio",
    source: { id: "local", key: "k" },
    metadata: {},
    enabled: true,
    status: "online",
    targetDescription: "",
    lastOnlineAt: null,
    nextRetryAt: null,
    error: null,
    ...patch,
  } as HostSummary;
}

describe("remote desktop computer lookup", () => {
  const hosts = [
    host({}),
    host({ registrationId: "reg-2", serverId: "srv-2", label: "Laptop", status: "offline" }),
    host({ registrationId: "reg-3", serverId: null, label: "No server yet" }),
  ];

  it("lists only computers that report a server ID", () => {
    expect(remoteDesktopComputers(hosts).map((entry) => entry.computer)).toEqual([
      "srv-1",
      "srv-2",
    ]);
  });

  it("matches a server ID, a registration ID or an exact name", () => {
    expect(resolveRemoteDesktopComputer(hosts, "srv-2").label).toBe("Laptop");
    expect(resolveRemoteDesktopComputer(hosts, "reg-2").computer).toBe("srv-2");
    expect(resolveRemoteDesktopComputer(hosts, "studio").computer).toBe("srv-1");
  });

  it("refuses an unknown or ambiguous computer instead of guessing", () => {
    expect(() => resolveRemoteDesktopComputer(hosts, "nope")).toThrow(
      expect.objectContaining({ code: "COMPUTER_NOT_FOUND" }),
    );
    expect(() => resolveRemoteDesktopComputer(hosts, "  ")).toThrow(
      expect.objectContaining({ code: "MISSING_COMPUTER" }),
    );
    const twins = [host({}), host({ registrationId: "reg-9", serverId: "srv-9" })];
    expect(() => resolveRemoteDesktopComputer(twins, "Studio")).toThrow(
      expect.objectContaining({ code: "COMPUTER_AMBIGUOUS" }),
    );
  });

  it("refuses a computer whose ID cannot be carried in a link", () => {
    expect(() =>
      resolveRemoteDesktopComputer([host({ serverId: "has space" })], "has space"),
    ).toThrow(expect.objectContaining({ code: "COMPUTER_ID_UNSUPPORTED" }));
  });

  it("validates the screen", () => {
    expect(requireRemoteDesktopScreen(undefined)).toBeUndefined();
    expect(requireRemoteDesktopScreen(" screen:os:1 ")).toBe("screen:os:1");
    expect(() => requireRemoteDesktopScreen("a/b")).toThrow(
      expect.objectContaining({ code: "INVALID_SCREEN" }),
    );
    expect(() => requireRemoteDesktopScreen("")).toThrow();
  });
});
