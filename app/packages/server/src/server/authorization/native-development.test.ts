import { expect, test } from "vitest";
import { SessionAuthorization } from "./index.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";

test.each([
  "native.artifact.export",
  "native.build.readiness.inspect",
  "native.build.readiness.cancel",
])("%s has explicit permission mappings in both directions", (operation) => {
  const input = { type: `${operation}.request` } as SessionInboundMessage;
  const output = { type: `${operation}.response` } as SessionOutboundMessage;
  const denied = new SessionAuthorization(["workspace.read"]);
  expect(denied.allowsInbound(input)).toBe(false);
  expect(denied.allowsOutbound(output)).toBe(false);
  const allowed = new SessionAuthorization([
    operation === "native.artifact.export" ? "publish.manage" : "workspace.write",
  ]);
  expect(allowed.allowsInbound(input)).toBe(true);
  expect(allowed.allowsOutbound(output)).toBe(true);
  allowed.replacePermissions([]);
  expect(allowed.allowsInbound(input)).toBe(false);
  expect(allowed.allowsOutbound(output)).toBe(false);
  expect(
    new SessionAuthorization(["publish.manage", "workspace.write"], true).allowsInbound(input),
  ).toBe(false);
});
test("watch events require development permission and remain unavailable to app-only viewers", () => {
  const event = { type: "connected.build.watch" } as SessionOutboundMessage;
  expect(new SessionAuthorization(["workspace.write"]).allowsOutbound(event)).toBe(true);
  expect(new SessionAuthorization(["workspace.read"]).allowsOutbound(event)).toBe(false);
  expect(new SessionAuthorization(["workspace.write"], true).allowsOutbound(event)).toBe(false);
});
