import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/navigation/notification-avatars", () => ({
  notificationAvatarsSupported: () => false,
  pruneNotificationAvatars: vi.fn(),
  storeNotificationAvatar: vi.fn(),
}));
vi.mock("./pets", () => ({ useBotLookSource: vi.fn() }));

const { notificationPictureSource } = await import("./notification-avatar-copies");

const pet = { slug: "p", displayName: "P", creator: "me", spritesheetUrl: "file:///cache/p.png" };

describe("a Bot's notification picture", () => {
  it("is the first frame of a pet sheet the person's own computers or this device hold", () => {
    expect(
      notificationPictureSource("dot-1", { kind: "sheet", pet: { ...pet, custom: true } as never }),
    ).toEqual({ kind: "sheet", uri: "file:///cache/p.png" });
  });

  it("is none for a catalog pet or a gradient ball, so the notification keeps the app icon", () => {
    expect(notificationPictureSource("dot-1", { kind: "catalog", pet: pet as never })).toEqual({
      kind: "none",
    });
    expect(
      notificationPictureSource("dot-1", {
        kind: "ball",
        colors: ["#85ECCE", "#23D5A2", "#7480F1"],
        seed: "dot-1",
        paletteIndex: 2,
        custom: false,
      }),
    ).toEqual({ kind: "none" });
  });
});
