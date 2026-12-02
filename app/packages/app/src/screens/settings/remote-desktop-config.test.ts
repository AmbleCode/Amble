import type { MutableDaemonConfig } from "@getpaseo/protocol/messages";
import {
  MutableDaemonConfigPatchSchema,
  MutableDaemonConfigSchema,
} from "@getpaseo/protocol/messages";
import { describe, expect, it } from "vitest";
import {
  REMOTE_DESKTOP_STREAM_APP_KIND_LABELS,
  createRemoteDesktopPatch,
  createRemoteDesktopStreamAppId,
  getRemoteDesktopSectionState,
  hasRemoteDesktopStreamAppErrors,
  validateRemoteDesktopStreamApp,
} from "./remote-desktop-config";

function makeConfig(remoteDesktop: MutableDaemonConfig["remoteDesktop"]): MutableDaemonConfig {
  return {
    relay: { enabled: false },
    mcp: { injectIntoAgents: false },
    browserTools: { enabled: false },
    providers: {},
    metadataGeneration: { providers: [] },
    autoArchiveAfterMerge: false,
    enableTerminalAgentHooks: false,
    appendSystemPrompt: "",
    remoteDesktop,
  };
}

describe("remote desktop tab visibility", () => {
  it("hides the tab when the host engine is not registered", () => {
    expect(
      getRemoteDesktopSectionState({
        isConnected: true,
        supported: false,
        config: makeConfig(undefined),
      }).isVisible,
    ).toBe(false);
  });

  it("shows the tab when the host engine is registered", () => {
    const state = getRemoteDesktopSectionState({
      isConnected: true,
      supported: true,
      config: makeConfig(undefined),
    });
    expect(state.isVisible).toBe(true);
    expect(state.streamApps).toEqual([]);
  });

  it("hides the section when the host is disconnected", () => {
    expect(
      getRemoteDesktopSectionState({
        isConnected: false,
        supported: true,
        config: makeConfig(undefined),
      }).isVisible,
    ).toBe(false);
  });
});

describe("remote desktop settings round-trip", () => {
  it("reads the configured stream app list", () => {
    const state = getRemoteDesktopSectionState({
      isConnected: true,
      supported: true,
      config: makeConfig({
        enabled: false,
        binaryPath: "",
        hostAddress: "127.0.0.1",
        port: 47990,
        encoder: "auto",
        bitrateMbps: 30,
        iceServers: [],
        streamApps: [{ id: "app-1", kind: "unity-project", targetRef: "/home/user/unity/MyGame" }],
      }),
    });
    expect(state).toMatchObject({
      isVisible: true,
      isLoading: false,
      streamApps: [{ id: "app-1", kind: "unity-project", targetRef: "/home/user/unity/MyGame" }],
    });
  });

  it("writes stream apps through the daemon patch schema and reads them back", () => {
    const streamAppId = createRemoteDesktopStreamAppId();
    const patch = createRemoteDesktopPatch({
      streamApps: [
        {
          id: streamAppId,
          kind: "unity-project",
          targetRef: "/home/user/unity/MyGame",
          displayLabel: "My Game",
        },
        { id: createRemoteDesktopStreamAppId(), kind: "file", targetRef: "/home/user/app.blend" },
      ],
    });

    const parsedPatch = MutableDaemonConfigPatchSchema.parse(patch);
    const next = MutableDaemonConfigSchema.parse({ ...makeConfig(undefined), ...parsedPatch });

    expect(next.remoteDesktop).toMatchObject({
      streamApps: [
        {
          id: streamAppId,
          kind: "unity-project",
          targetRef: "/home/user/unity/MyGame",
          displayLabel: "My Game",
        },
        { kind: "file", targetRef: "/home/user/app.blend" },
      ],
    });
  });
});

describe("remote desktop stream app labels", () => {
  it("names the directory-streaming kind generically for any app", () => {
    expect(REMOTE_DESKTOP_STREAM_APP_KIND_LABELS["unity-project"]).toBe("App");
    expect(Object.values(REMOTE_DESKTOP_STREAM_APP_KIND_LABELS).join(" ")).not.toContain("Unity");
  });
});

describe("remote desktop stream app validation", () => {
  it("accepts an app directory, a file, and a command entry", () => {
    for (const kind of ["unity-project", "file", "command"]) {
      expect(
        hasRemoteDesktopStreamAppErrors(
          validateRemoteDesktopStreamApp({
            kind,
            targetRef: "/home/user/project",
            displayLabel: "",
          }),
        ),
      ).toBe(false);
    }
  });

  it("rejects unknown kinds and empty target refs", () => {
    const errors = validateRemoteDesktopStreamApp({
      kind: "desktop",
      targetRef: "  ",
      displayLabel: "",
    });
    expect(hasRemoteDesktopStreamAppErrors(errors)).toBe(true);
    expect(errors.kind).not.toBeNull();
    expect(errors.targetRef).not.toBeNull();
  });
});
