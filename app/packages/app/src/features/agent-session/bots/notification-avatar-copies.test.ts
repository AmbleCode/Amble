import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/navigation/notification-avatars", () => ({
  notificationAvatarsSupported: () => false,
  pruneNotificationAvatars: vi.fn(),
  storeNotificationAvatar: vi.fn(),
}));
vi.mock("./mascot-characters", () => ({
  mascotAssetForIdentity: (id: string, choice?: string) => `asset:${id}:${choice ?? "auto"}`,
}));
vi.mock("./pets", () => ({ useBotLookSource: vi.fn() }));

const { notificationPictureSource } = await import("./notification-avatar-copies");

const pet = { slug: "p", displayName: "P", creator: "me", spritesheetUrl: "file:///cache/p.png" };

describe("a Bot's notification picture", () => {
  it("is its character, saved or automatic", () => {
    expect(notificationPictureSource("dot-1", { kind: "character", choice: "mint" })).toEqual({
      kind: "asset",
      module: "asset:dot-1:mint",
    });
    expect(notificationPictureSource("dot-1", { kind: "character", choice: undefined })).toEqual({
      kind: "asset",
      module: "asset:dot-1:auto",
    });
  });

  it("is the first frame of a pet sheet the person's own computers or this device hold", () => {
    expect(
      notificationPictureSource("dot-1", { kind: "sheet", pet: { ...pet, custom: true } as never }),
    ).toEqual({ kind: "sheet", uri: "file:///cache/p.png" });
  });

  it("is none for a catalog pet or an orb, so the notification keeps the app icon", () => {
    expect(notificationPictureSource("dot-1", { kind: "catalog", pet: pet as never })).toEqual({
      kind: "none",
    });
    expect(
      notificationPictureSource("dot-1", { kind: "orb", seed: "dot-1", paletteIndex: 2 }),
    ).toEqual({ kind: "none" });
  });
});
