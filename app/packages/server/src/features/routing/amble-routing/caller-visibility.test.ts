import { describe, expect, test } from "vitest";
import { routingEntryVisibleToCaller, type RoutingCallerLookup } from "./caller-visibility.js";

const lookup = (
  principals: Record<string, { permissions: string[]; developer?: unknown }>,
): RoutingCallerLookup => ({
  ownerOf: (agentId) => {
    if (agentId === "daemon-agent") return { kind: "daemon" };
    if (agentId === "local-agent") return undefined;
    return { kind: "device", principalId: agentId };
  },
  principalOf: (id) => {
    if (id === "revoked") throw new Error("revoked");
    return principals[id] ?? null;
  },
});

describe("routingEntryVisibleToCaller", () => {
  const principals = {
    owner: { permissions: ["workspace.read", "workspace.write"] },
    dev: { permissions: ["workspace.read", "workspace.write"], developer: { projectIds: ["p"] } },
    viewer: { permissions: ["workspace.read"] },
  };
  test("owners and callers without a device owner see it", () => {
    const l = lookup(principals);
    expect(routingEntryVisibleToCaller(l, "owner")).toBe(true);
    expect(routingEntryVisibleToCaller(l, "local-agent")).toBe(true);
    expect(routingEntryVisibleToCaller(l, "daemon-agent")).toBe(true);
    expect(routingEntryVisibleToCaller(l, undefined)).toBe(true);
  });
  test("developer, app-only, unknown and revoked principals never see it", () => {
    const l = lookup(principals);
    for (const id of ["dev", "viewer", "unknown", "revoked"])
      expect(routingEntryVisibleToCaller(l, id)).toBe(false);
  });
});
