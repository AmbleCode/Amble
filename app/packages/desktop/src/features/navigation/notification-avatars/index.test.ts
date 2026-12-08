import { describe, expect, it, vi } from "vitest";

const createFromPath = vi.fn((file: string) => ({
  file,
  isEmpty: () => file.endsWith("empty.png"),
}));
vi.mock("electron", () => ({
  app: { getPath: () => "unused" },
  ipcMain: { handle: vi.fn() },
  nativeImage: { createFromPath },
}));

const { notificationSenderIcon, readNotificationSender, senderNotificationTitle } =
  await import("./index.js");

function store(paths: Record<string, string>) {
  return {
    store: () => true,
    remove: () => undefined,
    prune: () => undefined,
    picturePath: (profile: unknown) => paths[String(profile)] ?? null,
  };
}

describe("desktop Bot notification icon", () => {
  it("is the Bot's copy when this desktop keeps one", () => {
    const icon = notificationSenderIcon(
      { profile: "dot-1", displayName: "Mira" },
      store({ "dot-1": "/data/profile-a.png" }),
    );
    expect(icon).toMatchObject({ file: "/data/profile-a.png" });
  });

  it("falls back (null) without a sender, without a copy, or with an unreadable copy", () => {
    const files = store({ "dot-1": "/data/empty.png" });
    expect(notificationSenderIcon(null, files)).toBeNull();
    expect(notificationSenderIcon({ profile: "dot-2", displayName: "Kael" }, files)).toBeNull();
    expect(notificationSenderIcon({ profile: "dot-1", displayName: "Mira" }, files)).toBeNull();
  });

  it("reads only a well-formed sender from the renderer", () => {
    expect(readNotificationSender({ profile: "dot-1", displayName: " Mira\n Bot " })).toEqual({
      profile: "dot-1",
      displayName: "Mira Bot",
    });
    expect(readNotificationSender({ profile: "dot-1" })).toBeNull();
    expect(readNotificationSender({ profile: " ", displayName: "Mira" })).toBeNull();
    expect(readNotificationSender("dot-1")).toBeNull();
    expect(readNotificationSender(undefined)).toBeNull();
  });

  it("titles the notification with the Bot's name and its own title once", () => {
    const sender = { profile: "dot-1", displayName: "Mira" };
    expect(senderNotificationTitle(sender, "Agent finished")).toBe("Mira: Agent finished");
    expect(senderNotificationTitle(sender, "Mira")).toBe("Mira");
  });
});
