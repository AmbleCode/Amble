import { describe, expect, it } from "vitest";
import type { TerminalProfile } from "@getpaseo/protocol/messages";
import { getCliCommandIcon, getTerminalProfileIcon } from "./catalog";

describe("available CLI command icons", () => {
  it.each([
    ["claude", "claude"],
    ["codex", "codex"],
    ["opencode", "opencode"],
    ["pi", "pi"],
    ["gemini", "gemini"],
    ["copilot", "copilot"],
    ["cursor-agent", "cursor"],
    ["aider", "aider"],
    ["goose", "goose"],
    ["amp", "amp-acp"],
    ["gh", "github"],
    ["Unity", "unity"],
    ["blender", "blender"],
    ["C:\\Tools\\CODEX.CMD", "codex"],
    ["/usr/local/bin/claude", "claude"],
    ["C:/Program Files/Unity/Unity.exe", "unity"],
    ["C:\\Tools\\gh.exe", "github"],
    ["/Applications/Blender.app/Contents/MacOS/Blender", "blender"],
    ["droid", "factory-droid"],
    ["qwen", "qwen-code"],
    ["vibe", "mistral-vibe"],
    ["codebuddy", "codebuddy-code"],
    ["cortex", "cortex-code"],
  ])("resolves the executable %s to %s", (command, icon) => {
    expect(getCliCommandIcon(command)).toBe(icon);
  });

  it.each([
    "",
    "my-unity-wrapper",
    "UnityHelper.exe",
    "unity.backup",
    "codex.fake",
    "npx",
    "uvx",
    "sh",
    "unity --help",
  ])("does not guess an icon for %s", (command) => {
    expect(getCliCommandIcon(command)).toBeUndefined();
  });

  it("preserves explicit overrides and every saved launch field", () => {
    const profile: TerminalProfile = Object.freeze({
      id: "custom",
      name: "Unity batch",
      command: "C:/Tools/Unity.exe",
      args: ["-batchmode", "{{{prompt}}}"],
      icon: "codex",
      customMetadata: "preserve",
    });
    const before = structuredClone(profile);
    expect(getTerminalProfileIcon(profile)).toBe("codex");
    expect(profile).toEqual(before);
  });

  it("does not infer a provider from a custom profile name", () => {
    expect(
      getTerminalProfileIcon({ id: "custom", name: "Unity CLI", command: "my-wrapper" }),
    ).toBeUndefined();
  });
});
