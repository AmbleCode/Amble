// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import {
  buildAgentDeepLink,
  buildAgentDeepLinkRoute,
  parseAgentDeepLink,
} from "./agent-deep-link.js";

describe("agent deep links", () => {
  it("round-trips an existing agent target", () => {
    const target = { serverId: "server/main", agentId: "agent 123" };

    const link = buildAgentDeepLink(target);

    expect(link).toBe("amble://h/server%2Fmain/agent/agent%20123");
    expect(buildAgentDeepLinkRoute(target)).toBe("/h/server%2Fmain/agent/agent%20123");
    expect(parseAgentDeepLink(link)).toEqual(target);
  });

  it("still accepts links from earlier schemes", () => {
    const target = { serverId: "server", agentId: "agent-1" };
    expect(parseAgentDeepLink("amble://h/server/agent/agent-1")).toEqual(target);
    expect(parseAgentDeepLink("amble-foundation://h/server/agent/agent-1")).toEqual(target);
    expect(parseAgentDeepLink("amble://h/server/agent/agent-1")).toEqual(target);
  });

  it("rejects links outside the exact agent route", () => {
    expect(parseAgentDeepLink("https://h/server/agent/agent-1")).toBeNull();
    expect(parseAgentDeepLink("amble://app/h/server/agent/agent-1")).toBeNull();
    expect(parseAgentDeepLink("amble://h/server/agent/agent-1?message=hello")).toBeNull();
    expect(parseAgentDeepLink("amble://h/server/agent/agent-1/extra")).toBeNull();
  });

  it("retains existing inherited links without broadening accepted routes", () => {
    expect(parseAgentDeepLink("amble://h/server/agent/agent-1")).toEqual({
      serverId: "server",
      agentId: "agent-1",
    });
    expect(
      parseAgentDeepLink("amble-foundation://h/server/agent/agent-1?message=hello"),
    ).toBeNull();
    expect(parseAgentDeepLink("amble-foundation://user@h/server/agent/agent-1")).toBeNull();
    expect(parseAgentDeepLink("amble-foundation://h/server/agent/agent-1#fragment")).toBeNull();
    expect(parseAgentDeepLink("amble-foundation://h/server/agent/agent-1/extra")).toBeNull();
  });
});
