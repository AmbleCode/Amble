import { expect, test } from "vitest";
import { OWNER_PERMISSIONS, SessionAuthorization } from "../../../server/authorization/index.js";
import { SessionInboundMessageSchema } from "../../../server/messages.js";

test("existing config import route retains manage denial for app-only, developers and revocation", () => {
  const message = SessionInboundMessageSchema.parse({
    type: "set_daemon_config_request",
    requestId: "reviewed",
    config: {
      sharedAgentProfilesImport: { version: 1, expectedRevision: "a".repeat(64), profiles: [] },
    },
  });
  expect(
    new SessionAuthorization(["daemon.read", "workspace.read", "workspace.write"]).allowsInbound(
      message,
    ),
  ).toBe(false);
  expect(new SessionAuthorization(OWNER_PERMISSIONS, true).allowsInbound(message)).toBe(false);
  const owner = new SessionAuthorization(OWNER_PERMISSIONS);
  expect(owner.allowsInbound(message)).toBe(true);
  owner.replacePermissions([]);
  expect(owner.allowsInbound(message)).toBe(false);
});
