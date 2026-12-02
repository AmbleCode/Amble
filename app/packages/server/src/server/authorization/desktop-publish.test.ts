import { expect, test } from "vitest";
import { DEVELOPER_PERMISSIONS } from "@getpaseo/protocol/developer-access";
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import { SessionAuthorization } from "./index.js";

// ADR-0324: defining what Publish may run is Owner-only; publishing authority is not enough.
test.each(["publish.script.save", "publish.script.delete", "publish.script.version_step"] as const)(
  "%s is refused for every principal that is not an Owner",
  (operation) => {
    const request = { type: `${operation}.request` } as SessionInboundMessage;
    const response = { type: `${operation}.response` } as SessionOutboundMessage;
    for (const permissions of [
      [],
      ["publish.manage"],
      ["workspace.read", "workspace.write", "workspace.manage", "publish.manage"],
      [...DEVELOPER_PERMISSIONS],
      ["hub.execute"],
      ["desktop.use"],
    ] as const) {
      const session = new SessionAuthorization([...permissions]);
      expect(session.allowsInbound(request), permissions.join()).toBe(false);
      expect(session.allowsOutbound(response), permissions.join()).toBe(false);
    }
    expect(new SessionAuthorization(["daemon.manage"]).allowsInbound(request)).toBe(true);
    // A Viewer is refused even holding the Owner's permission.
    expect(new SessionAuthorization(["daemon.manage"], true).allowsInbound(request)).toBe(false);
  },
);

test.each([
  "publish.desktop.inspect",
  "publish.script.list",
  "publish.script.run",
  "publish.web.setup",
] as const)(
  "%s retains publish authority in both directions and denies viewers and revocation",
  (operation) => {
    const request = { type: `${operation}.request` } as SessionInboundMessage;
    const response = { type: `${operation}.response` } as SessionOutboundMessage;
    for (const permissions of [
      [],
      ["workspace.read"],
      ["workspace.write"],
      ["desktop.use"],
    ] as const) {
      const session = new SessionAuthorization(permissions);
      expect(session.allowsInbound(request)).toBe(false);
      expect(session.allowsOutbound(response)).toBe(false);
    }
    const owner = new SessionAuthorization(["publish.manage"]);
    expect(owner.allowsInbound(request)).toBe(true);
    expect(owner.allowsOutbound(response)).toBe(true);
    owner.replacePermissions([]);
    expect(owner.allowsInbound(request)).toBe(false);
    expect(owner.allowsOutbound(response)).toBe(false);
    expect(new SessionAuthorization(["publish.manage"], true).allowsInbound(request)).toBe(false);
  },
);
