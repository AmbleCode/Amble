import { describe, expect, it } from "vitest";
import {
  NOTIFICATION_SOUND_IDS,
  NotificationSoundSchema,
  isNotificationSoundId,
  notificationSoundChannelId,
  notificationSoundFile,
  pushSoundFor,
} from "./notification-sound.js";
import { RegisterPushTokenMessageSchema } from "./messages.js";

describe("notification sound protocol", () => {
  it("keeps the six tones and the system choice, no other value", () => {
    expect(NOTIFICATION_SOUND_IDS).toEqual([
      "system",
      "chime",
      "ding",
      "bell",
      "marimba",
      "bubble",
      "soft",
    ]);
    expect(isNotificationSoundId("marimba")).toBe(true);
    expect(isNotificationSoundId("airhorn")).toBe(false);
    expect(NotificationSoundSchema.safeParse("soft").success).toBe(true);
    expect(NotificationSoundSchema.safeParse("airhorn").success).toBe(false);
  });

  it("maps a tone to the bundled file and Android channel, and system to the default", () => {
    expect(pushSoundFor(undefined)).toEqual({ sound: "default" });
    expect(pushSoundFor("system")).toEqual({ sound: "default" });
    expect(pushSoundFor("chime")).toEqual({
      sound: notificationSoundFile("chime"),
      channelId: notificationSoundChannelId("chime"),
    });
    expect(notificationSoundFile("chime")).toBe("notification_chime.wav");
    expect(notificationSoundChannelId("chime")).toBe("amble-notification-chime");
    expect(notificationSoundChannelId("system")).toBe("default");
  });

  it("is optional in push registration so older apps and computers stay compatible", () => {
    expect(
      RegisterPushTokenMessageSchema.parse({ type: "register_push_token", token: "t" }),
    ).toEqual({ type: "register_push_token", token: "t" });
    expect(
      RegisterPushTokenMessageSchema.parse({
        type: "register_push_token",
        token: "t",
        notificationSound: "bell",
      }).notificationSound,
    ).toBe("bell");
    expect(
      RegisterPushTokenMessageSchema.safeParse({
        type: "register_push_token",
        token: "t",
        notificationSound: "airhorn",
      }).success,
    ).toBe(false);
  });
});
