import { describe, expect, it } from "vitest";
import { parseAgentDeepLink } from "./agent-deep-link.js";

// COMPAT(amble-link-scheme): agent links minted by earlier releases use lyre-foundation://
// (v0.1.x) or amble-foundation://; both must keep resolving.
describe("agent deep links from earlier releases", () => {
  it.each(["lyre-foundation", "amble-foundation", "lyre", "amble", "paseo"])(
    "accepts the %s scheme",
    (scheme) => {
      expect(parseAgentDeepLink(`${scheme}://h/server/agent/agent-1`)).toEqual({
        serverId: "server",
        agentId: "agent-1",
      });
    },
  );
});
