import { describe, expect, test } from "vitest";
import {
  getAmbleToolLeafName,
  isLikelyExternalToolName,
  isAmbleToolName,
  isAmbleMcpServerName,
  AMBLE_MCP_SERVER_NAME,
} from "./tool-name-normalization.js";

describe("Amble tool namespace and retained history", () => {
  test("uses Amble as the injected name", () => expect(AMBLE_MCP_SERVER_NAME).toBe("amble"));
  test.each([
    "amble",
    "lyre",
    "amble",
    "amble_remote",
    "lyre_remote",
    "amble_remote",
    "amble_voice",
    "lyre_voice",
    "amble_voice",
  ])("recognizes %s in both provider formats", (alias) => {
    for (const name of [`mcp__${alias}__create_agent`, `${alias}.create_agent`]) {
      expect(isAmbleToolName(name)).toBe(true);
      expect(getAmbleToolLeafName(name)).toBe("create_agent");
    }
    expect(isAmbleToolName(`mcp__${alias}__speak`)).toBe(false);
  });
  test.each(["amble", "lyre", "paseo"])("reserves exact internal alias %s", (name) =>
    expect(isAmbleMcpServerName(name)).toBe(true),
  );
  test.each([
    "ambles",
    "lyres",
    "ambles",
    "external",
    "amble_remote",
    "lyre_remote",
    "mcp__other__create_agent",
    "other.create_agent",
  ])("does not claim unrelated names %s", (name) => {
    expect(isAmbleMcpServerName(name)).toBe(false);
    if (!name.endsWith("_remote")) {
      expect(isAmbleToolName(name)).toBe(false);
      expect(getAmbleToolLeafName(name)).toBeNull();
    }
  });
});

describe("an external server whose name contains an underscore", () => {
  test.each(["mcp__claude_ai_Gmail__send_message", "mcp__my_team_tools__create_agent"])(
    "reads %s as another server's tool, never as Amble's",
    (name) => {
      expect(isAmbleToolName(name)).toBe(false);
      expect(getAmbleToolLeafName(name)).toBeNull();
      expect(isLikelyExternalToolName(name)).toBe(true);
    },
  );
  test("an Amble server variant with an underscore keeps the whole tool name", () => {
    expect(getAmbleToolLeafName("mcp__amble_remote__create_schedule")).toBe("create_schedule");
  });
});
