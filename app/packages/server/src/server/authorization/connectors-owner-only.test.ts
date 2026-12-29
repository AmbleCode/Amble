import { describe, expect, it } from "vitest";
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import { SessionAuthorization } from "./index.js";

// ADR-0161: the catalogue, account lifecycle and retired broker messages are Owner-only. A Viewer
// never sees a connector list, setup state or result, even holding the Owner permission list.
// ADR-0333 and ADR-0334 add an agent's connected apps and an app's tool list under the same rule.
const OPERATIONS = [
  "connectors.catalog",
  "connectors.account",
  "connectors.composio",
  "connectors.agent_apps.list",
  "connectors.tools.list",
  "connectors.availability",
] as const;

describe("connectors are Owner-only at the host boundary", () => {
  const owner = new SessionAuthorization(["daemon.manage"]);
  const withoutManage = [
    [],
    ["daemon.read"],
    ["workspace.read", "workspace.write", "workspace.manage"],
    ["hub.execute"],
    ["desktop.use"],
  ] as const;

  for (const operation of OPERATIONS) {
    const request = { type: `${operation}.request` } as SessionInboundMessage;
    const response = { type: `${operation}.response` } as SessionOutboundMessage;

    it(`${operation} is allowed for the Owner in both directions`, () => {
      expect(owner.allowsInbound(request)).toBe(true);
      expect(owner.allowsOutbound(response)).toBe(true);
    });

    it(`${operation} is refused for every principal without daemon.manage`, () => {
      for (const permissions of withoutManage) {
        const principal = new SessionAuthorization([...permissions]);
        expect(principal.allowsInbound(request), permissions.join()).toBe(false);
        expect(principal.allowsOutbound(response), permissions.join()).toBe(false);
      }
    });

    it(`${operation} is refused for a Viewer even holding the Owner permission list`, () => {
      const viewer = new SessionAuthorization(["daemon.manage"], true);
      expect(viewer.allowsInbound(request)).toBe(false);
      expect(viewer.allowsOutbound(response)).toBe(false);
    });
  }
});
