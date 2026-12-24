import { describe, expect, it } from "vitest";
import { redirectSystemPath } from "@/app/+native-intent";
import { remoteDesktopLinkRoute } from "./deep-link";

describe("remote desktop deep link", () => {
  it("routes a computer link to the chooser", () => {
    expect(remoteDesktopLinkRoute("amble://h/srv-1/remote-desktop")).toBe(
      "/remote-desktop?serverId=srv-1",
    );
  });

  it("carries a named screen as screenId and never adds open", () => {
    const route = remoteDesktopLinkRoute("amble://h/srv-1/remote-desktop/screen%3Aos%3A1");
    expect(route).toBe("/remote-desktop?serverId=srv-1&screenId=screen%3Aos%3A1");
    expect(route).not.toContain("open=");
  });

  it.each([
    "amble://h/srv-1/remote-desktop?open=desktop",
    "amble://h/srv-1/remote-desktop/s1/more",
    "amble://h/srv-1/agent/a1",
    "amble://settings",
    "https://example.com/h/srv-1/remote-desktop",
    "amble://h/srv%201/remote-desktop",
    `amble://h/srv-1/remote-desktop/${"a".repeat(3000)}`,
  ])("ignores %s", (link) => {
    expect(remoteDesktopLinkRoute(link)).toBeNull();
  });

  it("is applied by the native entry hook, and other links are untouched", () => {
    expect(redirectSystemPath({ path: "amble://h/srv-1/remote-desktop/s1", initial: true })).toBe(
      "/remote-desktop?serverId=srv-1&screenId=s1",
    );
    expect(redirectSystemPath({ path: "amble://settings", initial: false })).toBe(
      "amble://settings",
    );
  });
});
