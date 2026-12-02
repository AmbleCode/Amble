import { describe, expect, test } from "vitest";
import { OWNER_PERMISSIONS, SessionAuthorization } from "./index.js";

/**
 * Event triggers (ADR-0184): the host is the Owner gate. The request and its answer need
 * daemon.manage, so a Viewer session never reaches the handler, whatever the app shows.
 */
describe("event trigger operations", () => {
  const request = { type: "event.triggers.manage.request" } as const;
  const response = { type: "event.triggers.manage.response" } as never;
  const owner = new SessionAuthorization(OWNER_PERMISSIONS);
  const viewer = new SessionAuthorization(["desktop.use"], true);
  const readOnly = new SessionAuthorization(["daemon.read"], true);
  const withoutManage = new SessionAuthorization(
    OWNER_PERMISSIONS.filter((permission) => permission !== "daemon.manage"),
  );

  test("the Owner is allowed in both directions", () => {
    expect(owner.allowsInbound(request)).toBe(true);
    expect(owner.allowsOutbound(response)).toBe(true);
  });
  test.each([
    ["a Viewer", viewer],
    ["a Viewer holding daemon.read", readOnly],
    ["a session without daemon.manage", withoutManage],
  ])("%s is denied in both directions", (_name, session) => {
    expect(session.allowsInbound(request)).toBe(false);
    expect(session.allowsOutbound(response)).toBe(false);
  });
});
