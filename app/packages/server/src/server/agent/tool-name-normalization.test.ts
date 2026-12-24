// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";

import { getAmbleToolLeafName, isAmbleToolName } from "@amble/protocol/tool-name-normalization";

describe("isAmbleToolName", () => {
  it("detects Claude Code format", () => {
    expect(isAmbleToolName("mcp__amble__create_agent")).toBe(true);
    expect(isAmbleToolName("mcp__amble__list_agents")).toBe(true);
  });

  it("detects amble_voice variant", () => {
    expect(isAmbleToolName("mcp__amble_voice__create_agent")).toBe(true);
    expect(isAmbleToolName("amble_voice.create_agent")).toBe(true);
  });

  it("excludes speak tools", () => {
    expect(isAmbleToolName("mcp__amble_voice__speak")).toBe(false);
    expect(isAmbleToolName("mcp__amble__speak")).toBe(false);
    expect(isAmbleToolName("amble.speak")).toBe(false);
  });

  it("detects Codex dot format", () => {
    expect(isAmbleToolName("amble.create_agent")).toBe(true);
  });

  it("rejects non-amble tools", () => {
    expect(isAmbleToolName("Bash")).toBe(false);
    expect(isAmbleToolName("Read")).toBe(false);
    expect(isAmbleToolName("mcp__other_server__some_tool")).toBe(false);
  });
});

describe("getAmbleToolLeafName", () => {
  it("extracts leaf from Claude Code format", () => {
    expect(getAmbleToolLeafName("mcp__amble__create_agent")).toBe("create_agent");
  });

  it("extracts leaf from Codex format", () => {
    expect(getAmbleToolLeafName("amble.create_agent")).toBe("create_agent");
    expect(getAmbleToolLeafName("amble.list_agents")).toBe("list_agents");
  });

  it("returns null for non-amble tools", () => {
    expect(getAmbleToolLeafName("Bash")).toBeNull();
  });
});
