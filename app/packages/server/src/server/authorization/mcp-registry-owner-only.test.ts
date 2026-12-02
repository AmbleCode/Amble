import { describe, expect, it } from "vitest";
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import { SessionAuthorization } from "./index.js";

// Stage 7 (ADR-0161): presets only pre-fill the add-server sheet. Saving goes through the host
// registry, so adding a server, reading the saved list and signing in stay Owner-only here.
const OPERATIONS = ["mcp.registry.list", "mcp.registry.set", "mcp.oauth.manage"] as const;

describe("the registry a preset saves into is Owner-only at the host", () => {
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

    it(`${operation} is refused for a Viewer even holding the Owner's permission list`, () => {
      const viewer = new SessionAuthorization(["daemon.manage"], true);
      expect(viewer.allowsInbound(request)).toBe(false);
      expect(viewer.allowsOutbound(response)).toBe(false);
    });
  }
});
