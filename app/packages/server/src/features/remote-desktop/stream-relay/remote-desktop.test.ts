import { afterEach, describe, expect, test } from "vitest";
import { MutableDaemonConfigSchema } from "@amble/protocol/messages";
import { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import { loadPersistedConfig } from "../../../server/persisted-config.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

describe("DaemonConfigStore remoteDesktop", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) {
      removeTempDirSync(dir);
    }
  });

  test("patches, persists, and revalidates the stream app list", () => {
    const ambleHome = createTempDirSync("amble-remote-desktop-", { cleanup: "manual" });
    tempDirs.push(ambleHome);
    const store = new DaemonConfigStore(ambleHome, {
      relay: { enabled: false },
      mcp: { injectIntoAgents: false },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
    });

    expect(store.get().remoteDesktop?.streamApps ?? []).toEqual([]);

    const next = store.patchSync({
      remoteDesktop: {
        streamApps: [
          {
            id: "app-1",
            kind: "unity-project",
            targetRef: "/home/user/unity/MyGame",
            projectIds: ["game", "tools"],
          },
        ],
      },
    });

    expect(next.remoteDesktop).toMatchObject({
      streamApps: [
        {
          id: "app-1",
          kind: "unity-project",
          targetRef: "/home/user/unity/MyGame",
          projectIds: ["game", "tools"],
        },
      ],
    });
    expect(loadPersistedConfig(ambleHome).daemon?.remoteDesktop).toMatchObject({
      streamApps: [
        {
          id: "app-1",
          kind: "unity-project",
          targetRef: "/home/user/unity/MyGame",
          projectIds: ["game", "tools"],
        },
      ],
    });
    expect(() => MutableDaemonConfigSchema.parse(store.get())).not.toThrow();
  });
});
