import { describe, expect, it } from "vitest";
import type { TerminalProfile } from "@getpaseo/protocol/messages";
import type { ConnectedCliAgent } from "@getpaseo/protocol/connected-cli-agents";
import { projectCliCatalog } from "./catalog";

describe("project CLI catalog", () => {
  it("shows each configured project tool once while keeping profile variants", () => {
    const profiles: TerminalProfile[] = [
      { id: "default-codex", name: "Codex", command: "codex", args: [] },
      {
        id: "unity-a",
        name: "Unity CLI",
        command: "C:/Unity/Unity.exe",
        args: ["-projectPath", "A"],
      },
      {
        id: "unity-b",
        name: "Unity batch",
        command: "D:/Tools/unity.exe",
        args: ["-projectPath", "B"],
      },
      { id: "blender", name: "Blender CLI", command: "blender", args: [] },
    ];
    const entries = [
      { provider: "Unity CLI", connectedAt: "2026-09-23T12:00:00.000Z" },
    ] as ConnectedCliAgent[];
    expect(projectCliCatalog(profiles, entries)).toMatchObject([
      { key: "blender", name: "Blender CLI", lastConnectedAt: null, profiles: [{ id: "blender" }] },
      { key: "codex", name: "Codex", profiles: [{ id: "default-codex" }] },
      {
        key: "unity",
        name: "Unity CLI",
        lastConnectedAt: "2026-09-23T12:00:00.000Z",
        profiles: [{ id: "unity-a" }, { id: "unity-b" }],
      },
    ]);
  });
  it("matches native work dates by command while retaining named project tool dates", () => {
    const tools = projectCliCatalog([{ id: "codex", name: "My Codex", command: "codex" }], [
      { provider: "codex", connectedAt: "2026-09-30T12:00:00.000Z" },
    ] as ConnectedCliAgent[]);
    expect(tools[0]?.lastConnectedAt).toBe("2026-09-30T12:00:00.000Z");
  });
});
