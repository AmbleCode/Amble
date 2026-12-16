import { describe, expect, it } from "vitest";
import type { SandboxToolsSettings } from "@getpaseo/protocol/sandbox-tools";
import { formFromSettings, sandboxToolsStatus, settingsFromForm } from "./model";

const saved: SandboxToolsSettings = {
  enabled: true,
  mode: "off",
  scope: "agent",
  backend: "podman",
  workspaceAccess: "none",
  extraFolders: [{ hostPath: "/data/a", containerPath: "/a", readOnly: true }],
  image: "debian:bookworm-slim",
  network: "bridge",
};

describe("sandbox tools form", () => {
  it("round-trips and keeps fields the screen does not edit", () => {
    const form = formFromSettings(saved);
    expect(form.folders).toBe("/data/a");
    const next = settingsFromForm(
      { ...form, mode: "all", folders: "/data/a\nC:\\out|rw\n\n" },
      saved,
    );
    expect(next).toMatchObject({ mode: "all", backend: "podman", network: "bridge" });
    expect(next.extraFolders).toEqual([
      { hostPath: "/data/a", containerPath: "/a", readOnly: true },
      { hostPath: "C:\\out", readOnly: false },
    ]);
  });

  it("clears an empty setup command and falls back to the saved image", () => {
    const next = settingsFromForm(
      { ...formFromSettings(saved), setupCommand: "  ", image: " " },
      saved,
    );
    expect(next.setupCommand).toBeUndefined();
    expect(next.image).toBe(saved.image);
  });

  it("states what is wrong before what is running", () => {
    const base = { settings: saved, fileState: "present" as const, engine: null };
    expect(sandboxToolsStatus(null, false)).toBe("loading");
    expect(sandboxToolsStatus(base, true)).toBe("failed");
    expect(sandboxToolsStatus({ ...base, fileState: "invalid" }, false)).toBe("invalid");
    expect(sandboxToolsStatus(base, false)).toBe("engineNone");
    expect(sandboxToolsStatus({ ...base, engine: "podman" }, false)).toBe("enginePodman");
  });
});
