import { describe, expect, it, vi } from "vitest";
import type { HostSummary } from "@getpaseo/client";

const hosts: HostSummary[] = [
  {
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
  } as HostSummary,
];
vi.mock("../../utils/client.js", () => ({
  connectToDaemon: vi.fn(async () => ({
    listHosts: async () => ({ hosts }),
    close: async () => undefined,
  })),
}));
vi.mock("../open.js", () => ({ openDesktopWithLink: vi.fn(async () => undefined) }));

import {
  REMOTE_DESKTOP_OPEN_NOTE,
  createRemoteDesktopCommand,
  runRemoteDesktopList,
  runRemoteDesktopOpen,
} from "./index.js";

describe("amble remote-desktop", () => {
  it("lists saved computers", async () => {
    const result = await runRemoteDesktopList({});
    expect(result.type).toBe("list");
    expect(result.type === "list" ? result.data : []).toEqual([
      { computer: "srv-1", label: "Studio", status: "online" },
    ]);
  });

  it("opens the chooser through a link and says nothing was started", async () => {
    const launch = vi.fn(async () => undefined);
    const result = await runRemoteDesktopOpen("Studio", {}, launch);
    expect(launch).toHaveBeenCalledWith("amble://h/srv-1/remote-desktop");
    expect(result.type === "single" ? result.data : null).toMatchObject({
      computer: "srv-1",
      screen: null,
      status: "opened",
      note: REMOTE_DESKTOP_OPEN_NOTE,
    });
  });

  it("offers a named screen in the link and never adds an open or control flag", async () => {
    const launch = vi.fn(async (_link: string) => undefined);
    await runRemoteDesktopOpen("srv-1", { screen: "screen:os:2" }, launch);
    const link = launch.mock.calls[0]![0];
    expect(link).toBe("amble://h/srv-1/remote-desktop/screen%3Aos%3A2");
    expect(link).not.toMatch(/[?&#]/);
  });

  it("does not launch anything for an unknown computer or a bad screen", async () => {
    const launch = vi.fn(async () => undefined);
    await expect(runRemoteDesktopOpen("ghost", {}, launch)).rejects.toMatchObject({
      code: "COMPUTER_NOT_FOUND",
    });
    await expect(runRemoteDesktopOpen("srv-1", { screen: "a/b" }, launch)).rejects.toMatchObject({
      code: "INVALID_SCREEN",
    });
    expect(launch).not.toHaveBeenCalled();
  });

  it("registers list and open", () => {
    const names = createRemoteDesktopCommand().commands.map((command) => command.name());
    expect(names).toEqual(["list", "open"]);
  });
});
