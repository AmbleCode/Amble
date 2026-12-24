import { describe, expect, it } from "vitest";
import { parseAgentDeepLink } from "./agent-deep-link.js";

// COMPAT(amble-link-scheme): agent links minted by earlier releases use amble-foundation://
// (v0.1.x) or amble-foundation://; both must keep resolving.
describe("agent deep links from earlier releases", () => {
  it.each(["amble-foundation", "amble"])(
    "accepts the %s scheme",
    (scheme) => {
      expect(parseAgentDeepLink(`${scheme}://h/server/agent/agent-1`)).toEqual({
        serverId: "server",
        agentId: "agent-1",
      });
    },
  );
});
