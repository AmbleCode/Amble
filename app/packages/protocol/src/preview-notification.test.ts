import { describe, expect, it } from "vitest";
import {
  buildPreviewNotificationPayload,
  isPreviewNotificationData,
} from "./preview-notification.js";

describe("isPreviewNotificationData", () => {
  it("accepts a complete preview notification payload", () => {
    expect(
      isPreviewNotificationData({
        serverId: "srv-1",
        workspaceId: "workspace-1",
        scriptName: "preview",
        preview: "ready",
      }),
    ).toBe(true);
  });

  it("rejects payloads missing a target or carrying an unknown state", () => {
    expect(isPreviewNotificationData(null)).toBe(false);
    expect(
      isPreviewNotificationData({
        serverId: "srv-1",
        workspaceId: "workspace-1",
        scriptName: "preview",
        preview: "starting",
      }),
    ).toBe(false);
    expect(
      isPreviewNotificationData({
        serverId: "srv-1",
        workspaceId: "  ",
        scriptName: "preview",
        preview: "ready",
      }),
    ).toBe(false);
  });
});

describe("buildPreviewNotificationPayload", () => {
  it("builds the default preview ready notification with its port", () => {
    expect(
      buildPreviewNotificationPayload({
        serverId: "srv-1",
        workspaceId: "workspace-1",
        scriptName: "preview",
        state: "ready",
        port: 5173,
      }),
    ).toEqual({
      title: "Preview ready",
      body: "Ready on port 5173.",
      data: {
        serverId: "srv-1",
        workspaceId: "workspace-1",
        scriptName: "preview",
        preview: "ready",
      },
    });
  });

  it("names a custom service and its failure exit code", () => {
    expect(
      buildPreviewNotificationPayload({
        serverId: "srv-1",
        workspaceId: "workspace-1",
        scriptName: "api",
        state: "failed",
        exitCode: 1,
      }),
    ).toEqual({
      title: "Service failed",
      body: "api exited with code 1.",
      data: {
        serverId: "srv-1",
        workspaceId: "workspace-1",
        scriptName: "api",
        preview: "failed",
      },
    });
  });

  it("falls back to generic copy without a port or exit code", () => {
    expect(
      buildPreviewNotificationPayload({
        serverId: "srv-1",
        workspaceId: "workspace-1",
        scriptName: "preview",
        state: "ready",
      }).body,
    ).toBe("Ready to view.");
    expect(
      buildPreviewNotificationPayload({
        serverId: "srv-1",
        workspaceId: "workspace-1",
        scriptName: "preview",
        state: "failed",
      }).body,
    ).toBe("stopped unexpectedly.");
  });
});
