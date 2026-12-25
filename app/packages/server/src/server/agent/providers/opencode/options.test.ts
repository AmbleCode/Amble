import { describe, expect, it } from "vitest";
import { buildOpenCodePermissionRules } from "./options.js";

describe("buildOpenCodePermissionRules", () => {
  it.each(["paseo", "lyre"])("applies saved %s_ tool rules to the amble_ tool names", (prefix) => {
    const rules = buildOpenCodePermissionRules(
      { permission: { [`${prefix}_create_agent`]: "allow" } },
      undefined,
    );
    expect(rules).toEqual([
      { permission: `${prefix}_create_agent`, pattern: "*", action: "allow" },
      { permission: "amble_create_agent", pattern: "*", action: "allow" },
    ]);
  });
});

it("lets a deny-all session load the tools it allows on demand", () => {
  const rules = buildOpenCodePermissionRules(
    { permission: { "*": "deny", amble_list_agents: "allow" } },
    undefined,
  );
  expect(rules?.slice(-2)).toEqual([
    { permission: "amble_tools", pattern: "*", action: "allow" },
    { permission: "amble_call", pattern: "*", action: "allow" },
  ]);
  // Nothing is added when no Amble tool is allowed, or the author ruled on an entry.
  expect(buildOpenCodePermissionRules({ permission: { "*": "deny" } }, undefined)).toHaveLength(1);
  expect(
    buildOpenCodePermissionRules(
      { permission: { "*": "deny", amble_list_agents: "allow", amble_call: "deny" } },
      undefined,
    )?.filter((rule) => rule.permission === "amble_call"),
  ).toEqual([{ permission: "amble_call", pattern: "*", action: "deny" }]);
});
