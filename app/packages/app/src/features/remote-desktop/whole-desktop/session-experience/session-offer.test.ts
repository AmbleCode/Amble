import { describe, expect, it } from "vitest";
import type { StreamDesktopAvailability } from "@getpaseo/protocol/whole-desktop";
import { decideSessionOffer } from "./session-offer";

const availability = (
  patch: Partial<StreamDesktopAvailability> = {},
): StreamDesktopAvailability => ({
  available: true,
  protocol: "native",
  reason: null,
  screens: [
    { id: "s1", label: "Display 1", width: 1920, height: 1080 },
    { id: "s2", label: "Display 2", width: 2560, height: 1440 },
  ],
  ...patch,
});
const resume = (screenId: string) => ({ serverId: "h", screenId, rememberedAt: 1 });

describe("decideSessionOffer", () => {
  it("offers resume for the remembered screen", () => {
    expect(
      decideSessionOffer({ connected: true, availability: availability(), resume: resume("s2") }),
    ).toEqual({ kind: "resume", screenId: "s2", screenLabel: "Display 2" });
  });

  it("prefers a linked screen over resume", () => {
    expect(
      decideSessionOffer({
        connected: true,
        availability: availability(),
        linkedScreenId: "s1",
        resume: resume("s2"),
      })?.kind,
    ).toBe("link");
  });

  it("falls back to resume when the linked screen no longer exists", () => {
    expect(
      decideSessionOffer({
        connected: true,
        availability: availability(),
        linkedScreenId: "gone",
        resume: resume("s2"),
      })?.screenId,
    ).toBe("s2");
  });

  it("offers nothing when the screen is gone, offline, unavailable or legacy", () => {
    expect(
      decideSessionOffer({ connected: true, availability: availability(), resume: resume("x") }),
    ).toBeNull();
    expect(
      decideSessionOffer({ connected: false, availability: availability(), resume: resume("s1") }),
    ).toBeNull();
    expect(
      decideSessionOffer({
        connected: true,
        availability: availability({ available: false, protocol: null, reason: "host-offline" }),
        resume: resume("s1"),
      }),
    ).toBeNull();
    expect(
      decideSessionOffer({
        connected: true,
        availability: availability({ protocol: "rdp" }),
        resume: resume("s1"),
      }),
    ).toBeNull();
    expect(
      decideSessionOffer({ connected: true, availability: null, resume: resume("s1") }),
    ).toBeNull();
  });
});
