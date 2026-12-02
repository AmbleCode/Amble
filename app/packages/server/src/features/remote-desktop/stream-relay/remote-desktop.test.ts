import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { MutableDaemonConfigSchema } from "@getpaseo/protocol/messages";
import { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import { loadPersistedConfig } from "../../../server/persisted-config.js";

describe("DaemonConfigStore remoteDesktop", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("patches, persists, and revalidates the stream app list", () => {
    const paseoHome = mkdtempSync(path.join(tmpdir(), "paseo-remote-desktop-"));
    tempDirs.push(paseoHome);
    const store = new DaemonConfigStore(paseoHome, {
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
    expect(loadPersistedConfig(paseoHome).daemon?.remoteDesktop).toMatchObject({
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
