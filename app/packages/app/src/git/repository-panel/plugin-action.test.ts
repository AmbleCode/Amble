import { describe, expect, it } from "vitest";
import { GITHUB_PANEL_INSTALL_ENTRY, resolveGithubPluginAction } from "./plugin-action";

const base = { installUnavailable: null, connected: true, busy: false };

describe("resolveGithubPluginAction", () => {
  it("offers Install when the plugin is missing", () => {
    expect(resolveGithubPluginAction({ ...base, availability: { kind: "not-installed" } })).toEqual(
      { kind: "install", label: "Install GitHub plugin", disabledReason: null },
    );
  });

  it("offers Enable when installed but disabled", () => {
    expect(resolveGithubPluginAction({ ...base, availability: { kind: "disabled" } })).toEqual({
      kind: "enable",
      label: "Enable GitHub plugin",
      disabledReason: null,
    });
  });

  it("explains a blocked install instead of hiding it", () => {
    const action = resolveGithubPluginAction({
      ...base,
      availability: { kind: "not-installed" },
      installUnavailable: "Enable plugins above before installing on this computer.",
    });
    expect(action.kind === "install" && action.disabledReason).toMatch(/Enable plugins/);
  });

  it("blocks Enable while offline", () => {
    const action = resolveGithubPluginAction({
      ...base,
      connected: false,
      availability: { kind: "disabled" },
    });
    expect(action.kind === "enable" && action.disabledReason).toMatch(/Connect/);
  });

  it("shows pending text while busy", () => {
    expect(
      resolveGithubPluginAction({ ...base, busy: true, availability: { kind: "not-installed" } }),
    ).toMatchObject({ label: "Installing…" });
  });

  it("offers no action for a failed plugin or an unreadable plugin list", () => {
    expect(resolveGithubPluginAction({ ...base, availability: { kind: "failed" } }).kind).toBe(
      "none",
    );
    const offline = resolveGithubPluginAction({
      ...base,
      connected: false,
      availability: { kind: "unknown" },
    });
    expect(offline.kind === "none" && offline.reason).toMatch(/Connect/);
  });

  it("describes the plugin by the id the gate checks", () => {
    expect(GITHUB_PANEL_INSTALL_ENTRY.id).toBe("github-panel");
    expect(GITHUB_PANEL_INSTALL_ENTRY.installInput.source).toMatch(
      /app\/extensions\/github-panel$/,
    );
  });
});
