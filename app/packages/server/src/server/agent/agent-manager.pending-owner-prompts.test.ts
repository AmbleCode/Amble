import { describe, expect, it } from "vitest";
import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";
import { AgentManager } from "./agent-manager.js";

function request(id: string, name: string): AgentPermissionRequest {
  return { id, provider: "claude", name, kind: "other" } as AgentPermissionRequest;
}

function check(
  agents: Array<Array<AgentPermissionRequest>>,
  sitePrompts: Array<AgentPermissionRequest>,
  ignore?: (request: AgentPermissionRequest) => boolean,
): boolean {
  const state = {
    agents: new Map(
      agents.map((requests, index) => [
        `agent-${index}`,
        { pendingPermissions: new Map(requests.map((entry) => [entry.id, entry])) },
      ]),
    ),
    sitePrompts: new Map([["agent-0", new Map(sitePrompts.map((entry) => [entry.id, entry]))]]),
  };
  return AgentManager.prototype.hasPendingOwnerPrompts.call(state as never, ignore);
}

describe("AgentManager.hasPendingOwnerPrompts", () => {
  it("is false with nothing waiting", () => {
    expect(check([[], []], [])).toBe(false);
  });

  it("sees a tool permission waiting on any agent", () => {
    expect(check([[], [request("p1", "shell")]], [])).toBe(true);
  });

  it("sees a host card such as a sign-in", () => {
    expect(check([[]], [request("s1", "site_login")])).toBe(true);
  });

  it("skips the kind the caller already tracks", () => {
    const ignoreAccess = (entry: AgentPermissionRequest) =>
      entry.name === "computer_use_app_access";
    expect(
      check(
        [[request("a1", "computer_use_app_access")]],
        [request("a2", "computer_use_app_access")],
        ignoreAccess,
      ),
    ).toBe(false);
    expect(
      check([[request("a1", "computer_use_app_access"), request("p1", "shell")]], [], ignoreAccess),
    ).toBe(true);
  });
});
