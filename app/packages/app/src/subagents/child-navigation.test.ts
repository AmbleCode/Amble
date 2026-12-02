import { describe, expect, it } from "vitest";
import type { WorkspaceTabTarget } from "@/workspace-tabs/model";
import {
  buildProviderSubagentTarget,
  hasNestedSubagentPanel,
  providerSubagentNavigationTarget,
  returnPathForContext,
} from "./child-navigation";

const SERVER = "server-1";
const PARENT_AGENT = "parent-agent";

function providerTarget(target: WorkspaceTabTarget): { parentAgentId: string; subagentId: string } {
  if (target.kind !== "provider_subagent") {
    throw new Error(`expected a provider subagent target, got ${target.kind}`);
  }
  return { parentAgentId: target.parentAgentId, subagentId: target.subagentId };
}

describe("buildProviderSubagentTarget", () => {
  it("carries the owning managed agent and the child's own id", () => {
    expect(
      providerTarget(
        buildProviderSubagentTarget({
          serverId: SERVER,
          parentAgentId: PARENT_AGENT,
          subagentId: "child-a",
        }),
      ),
    ).toEqual({ parentAgentId: PARENT_AGENT, subagentId: "child-a" });
  });

  it("keeps the nesting context out of the tab identity", () => {
    // The layout identifies a tab by these two ids alone. A nesting field here would fork identity
    // for every consumer that compares targets.
    expect(
      Object.keys(
        buildProviderSubagentTarget({
          serverId: SERVER,
          parentAgentId: PARENT_AGENT,
          subagentId: "child-a",
          parentSubagentId: "grandparent",
        }),
      ).sort(),
    ).toEqual(["kind", "parentAgentId", "subagentId"]);
  });
});

describe("providerSubagentNavigationTarget", () => {
  it("normalizes an absent parent subagent to null so nested and direct children differ", () => {
    expect(
      providerSubagentNavigationTarget({
        serverId: SERVER,
        parentAgentId: PARENT_AGENT,
        subagentId: "child-a",
      }).context.parentSubagentId,
    ).toBeNull();
  });

  it("keeps the owning subagent for a nested child", () => {
    const navigation = providerSubagentNavigationTarget({
      serverId: SERVER,
      parentAgentId: PARENT_AGENT,
      subagentId: "grandchild",
      parentSubagentId: "child-a",
    });
    expect(navigation.context).toEqual({
      serverId: SERVER,
      parentAgentId: PARENT_AGENT,
      subagentId: "grandchild",
      parentSubagentId: "child-a",
    });
    expect(providerTarget(navigation.target)).toEqual({
      parentAgentId: PARENT_AGENT,
      subagentId: "grandchild",
    });
  });
});

describe("returnPathForContext", () => {
  it("returns from a direct child to its managed parent conversation", () => {
    // Compact navigation needs an explicit return to the owning conversation.
    expect(
      returnPathForContext({
        serverId: SERVER,
        parentAgentId: PARENT_AGENT,
        subagentId: "child-a",
        parentSubagentId: null,
      })?.target,
    ).toEqual({ kind: "agent", agentId: PARENT_AGENT });
  });

  it("returns to the managed parent when the host reports no provider parent", () => {
    expect(
      returnPathForContext({
        serverId: SERVER,
        parentAgentId: PARENT_AGENT,
        subagentId: "child-a",
      })?.target,
    ).toEqual({ kind: "agent", agentId: PARENT_AGENT });
  });

  it("opens the owning subagent as a direct child, not as a grandchild again", () => {
    const returnPath = returnPathForContext({
      serverId: SERVER,
      parentAgentId: PARENT_AGENT,
      subagentId: "grandchild",
      parentSubagentId: "child-a",
    });
    if (!returnPath) throw new Error("expected a return path");
    expect(providerTarget(returnPath.target)).toEqual({
      parentAgentId: PARENT_AGENT,
      subagentId: "child-a",
    });
    expect(returnPath.context.parentSubagentId).toBeNull();
  });

  it("keeps the same host and managed agent as the child it returns from", () => {
    const returnPath = returnPathForContext({
      serverId: SERVER,
      parentAgentId: PARENT_AGENT,
      subagentId: "grandchild",
      parentSubagentId: "child-a",
    });
    expect(returnPath?.context.serverId).toBe(SERVER);
    expect(returnPath?.context.parentAgentId).toBe(PARENT_AGENT);
  });
});

describe("hasNestedSubagentPanel", () => {
  it("is false for a host that does not report children", () => {
    expect(hasNestedSubagentPanel(0)).toBe(false);
  });

  it("is true once the panel has a child to open", () => {
    expect(hasNestedSubagentPanel(1)).toBe(true);
  });
});
