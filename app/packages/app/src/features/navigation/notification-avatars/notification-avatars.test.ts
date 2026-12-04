import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import { describe, expect, it } from "vitest";
import {
  NotificationAvatars,
  appGroupFor,
  fileName,
  profileKey,
  relativePath,
} from "./notification-avatars";
import { senderOfAgentLabels, senderOfNotificationData, senderTitle } from "./sender";

describe("notification avatar names", () => {
  it("keys a Bot id as Conduit does: trimmed and lowercased", () => {
    expect(profileKey("  Dot-ABC  ")).toBe("dot-abc");
    expect(profileKey("   ")).toBeNull();
    expect(profileKey(undefined)).toBeNull();
  });

  it("names the file with Conduit's URL-safe, unpadded base64 of the key", () => {
    // Swift: Data("dot-abc".utf8).base64EncodedString() == "ZG90LWFiYw==" with "/" "+" "=" replaced.
    expect(fileName("dot-abc")).toBe("profile-ZG90LWFiYw.png");
    // Bytes that encode to "+" and "/" in standard base64 become "-" and "_".
    expect(fileName("?>?")).toBe("profile-Pz4_.png");
    expect(fileName("~~~?")).toBe("profile-fn5-Pw.png");
  });

  it("puts every copy in the unscoped bucket", () => {
    expect(relativePath("Dot-ABC")).toEqual([
      NotificationAvatars.directoryName,
      "unscoped",
      "profile-ZG90LWFiYw.png",
    ]);
    expect(relativePath("")).toBeNull();
  });

  it("uses the App Group the iOS extension is configured with", () => {
    expect(appGroupFor("net.lyrestudio.lyre")).toBe("group.net.lyrestudio.lyre.notifications");
  });
});

describe("notification sender", () => {
  it("reads the Bot a host named on a push", () => {
    expect(senderOfNotificationData({ profile: " dot-1 ", botName: "Mira\n the  Bot" })).toEqual({
      profile: "dot-1",
      displayName: "Mira the Bot",
    });
  });

  it("falls back to no sender for any other push", () => {
    expect(senderOfNotificationData(undefined)).toBeNull();
    expect(senderOfNotificationData({ profile: "dot-1" })).toBeNull();
    expect(senderOfNotificationData({ botName: "Mira" })).toBeNull();
    expect(senderOfNotificationData({ profile: 7, botName: "Mira" })).toBeNull();
  });

  it("reads a Bot from its agent's descriptor label and ignores other agents", () => {
    const labels = {
      [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
        version: 1,
        dotId: "dot-1",
        name: "Mira",
        instructions: "Watch the build.",
        createdAt: 1,
      }),
    };
    expect(senderOfAgentLabels(labels)).toEqual({ profile: "dot-1", displayName: "Mira" });
    expect(senderOfAgentLabels({})).toBeNull();
    expect(senderOfAgentLabels(undefined)).toBeNull();
  });

  it("keeps the notification's own title beside the Bot's name, once", () => {
    const sender = { profile: "dot-1", displayName: "Mira" };
    expect(senderTitle(sender, "Agent finished")).toBe("Mira: Agent finished");
    expect(senderTitle(sender, " Mira ")).toBe("Mira");
    expect(senderTitle(sender, "")).toBe("Mira");
  });
});
