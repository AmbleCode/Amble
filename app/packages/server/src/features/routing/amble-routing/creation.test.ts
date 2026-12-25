import { describe, expect, test } from "vitest";
import { routeMcpCreation, routeSessionCreation, type RoutingStart } from "./creation.js";
import { stripRoutingLabels } from "./chat-state.js";
import { AMBLE_ROUTING_BACKUPS_LABEL } from "@amble/protocol/amble-routing";

function start(modeId?: string): RoutingStart {
  return {
    providerId: "claude",
    modelId: "sonnet",
    modeId,
    strategy: "priority",
    enrollment: { entryId: "e1", service: "claude", strategy: "priority" },
  };
}

describe("routed creation starting mode", () => {
  test("a session chat starts in the entry's saved mode, replacing the picker's mode", () => {
    const routed = routeSessionCreation(
      { config: { provider: "amble-routing", model: "amble-routing:priority" } },
      () => start("bypassPermissions"),
    );
    expect(routed.input.config).toMatchObject({
      provider: "claude",
      model: "sonnet",
      modeId: "bypassPermissions",
    });
  });

  test("an entry with no saved mode leaves the provider default", () => {
    const routed = routeSessionCreation(
      { config: { provider: "amble-routing", modeId: "ignored" } },
      () => start(),
    );
    expect(routed.input.config.modeId).toBeUndefined();
  });

  test("an agent's MCP creation never receives the owner's saved mode", () => {
    const routed = routeMcpCreation({ provider: "amble-routing", title: "t" }, () =>
      start("bypassPermissions"),
    );
    expect(routed.input).not.toHaveProperty("mode");
    expect(routed.input).not.toHaveProperty("modeId");
  });
});

test("a Bot backup list survives label stripping; other routing labels do not", () => {
  const labels = stripRoutingLabels({
    "amble.routing.enabled": "true",
    "amble.routing.entry": "e1",
    [AMBLE_ROUTING_BACKUPS_LABEL]: '["e1","e2"]',
    "amble.limits.policy": "wait",
  });
  expect(labels).toEqual({
    [AMBLE_ROUTING_BACKUPS_LABEL]: '["e1","e2"]',
    "amble.limits.policy": "wait",
  });
});
