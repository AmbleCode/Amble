import { describe, expect, it } from "vitest";
import { aiAgentsTabForHostSection } from "@/screens/settings/ai-agents-tabs";
import { hostRailSlug } from "@/screens/settings/task-groups";
import { normalizeHostSectionSlug } from "@/utils/host-routes";
import { CROSS_COMPUTER_CAPABILITIES, permissionDestination } from "./destination";

describe("permission links", () => {
  it.each(CROSS_COMPUTER_CAPABILITIES)(
    "opens an existing settings section for the %s permission",
    (capability) => {
      const { route, reveal } = permissionDestination("studio", capability);
      const [, , hosts, serverId, section, ...rest] = route.split("/");

      expect([hosts, serverId, rest]).toEqual(["hosts", "studio", []]);
      // A slug the route table does not know falls back to another page without a word.
      expect(normalizeHostSectionSlug(section!)).toBe(section);
      expect(section).toBe("tools");
      expect(aiAgentsTabForHostSection(section!)).toBeNull();
      expect(reveal).toEqual({
        kind: "host-section",
        serverId: "studio",
        section,
        anchor: `host-remote-access-${capability}`,
      });
    },
  );

  it("opens Tools & prompts for the former Amble Tools and MCP tools addresses", () => {
    for (const section of ["amble-tools", "mcp"] as const) {
      expect(normalizeHostSectionSlug(section)).toBe(section);
      expect(aiAgentsTabForHostSection(section)).toBeNull();
      expect(hostRailSlug(section)).toBe("tools");
    }
  });
});
