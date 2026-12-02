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
