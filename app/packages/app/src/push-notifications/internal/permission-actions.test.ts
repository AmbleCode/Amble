import { describe, expect, it } from "vitest";
import {
  isPermissionNotificationAction,
  resolvePermissionNotificationResponse,
} from "./permission-actions";

const baseData = {
  serverId: "srv-1",
  agentId: "agent-1",
  permissionRequestId: "perm-1",
  allowActionId: "allow-once",
  denyActionId: "deny-once",
};

describe("isPermissionNotificationAction", () => {
  it("matches only the registered approve and deny identifiers", () => {
    expect(isPermissionNotificationAction("approve")).toBe(true);
    expect(isPermissionNotificationAction("deny")).toBe(true);
    expect(isPermissionNotificationAction("expo.modules.notifications.actions.DEFAULT")).toBe(
      false,
    );
  });
});

describe("resolvePermissionNotificationResponse", () => {
  it("builds an allow response with the request's selected action", () => {
    expect(
      resolvePermissionNotificationResponse({
        actionIdentifier: "approve",
        data: baseData,
      }),
    ).toEqual({
      serverId: "srv-1",
      agentId: "agent-1",
      requestId: "perm-1",
      response: { behavior: "allow", selectedActionId: "allow-once" },
    });
  });

  it("builds a deny response with the request's selected action", () => {
    expect(
      resolvePermissionNotificationResponse({
        actionIdentifier: "deny",
        data: baseData,
      }),
    ).toEqual({
      serverId: "srv-1",
      agentId: "agent-1",
      requestId: "perm-1",
      response: { behavior: "deny", selectedActionId: "deny-once", message: "Denied by user" },
    });
  });

  it("omits a missing selected action id and still responds", () => {
    expect(
      resolvePermissionNotificationResponse({
        actionIdentifier: "approve",
        data: { serverId: "srv-1", agentId: "agent-1", permissionRequestId: "perm-1" },
      }),
    ).toEqual({
      serverId: "srv-1",
      agentId: "agent-1",
      requestId: "perm-1",
      response: { behavior: "allow" },
    });
  });

  it("returns null for a default tap or incomplete data", () => {
    expect(
      resolvePermissionNotificationResponse({
        actionIdentifier: "expo.modules.notifications.actions.DEFAULT",
        data: baseData,
      }),
    ).toBeNull();
    expect(
      resolvePermissionNotificationResponse({
        actionIdentifier: "approve",
        data: { serverId: "srv-1", agentId: "agent-1" },
      }),
    ).toBeNull();
    expect(
      resolvePermissionNotificationResponse({ actionIdentifier: "approve", data: undefined }),
    ).toBeNull();
  });
});
