import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import { loadPersistedConfig } from "../../../server/persisted-config.js";
import { loadConfig } from "../../../server/config.js";

const SPEECH_FEATURES = {
  dictation: { enabled: false, stt: { provider: "local" } },
  voiceMode: { enabled: false, stt: { provider: "local" }, tts: { provider: "local" } },
} as const;

test("effective task defaults survive unrelated edits without persisting and explicit OFF survives reload", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "amble-tasks-patch-"));
  try {
    const loaded = loadConfig(home, { env: {} });
    const store = new DaemonConfigStore(home, {
      relay: { enabled: false },
      mcp: { injectIntoAgents: false },
      features: { ...SPEECH_FEATURES, remoteAccess: loaded.remoteAccess },
    });
    await store.patch({
      features: { remoteAccess: { desktop: { enabled: true, minimumRole: "viewer" } } },
    });
    expect(store.get().features?.remoteAccess?.orchestration).toEqual({
      enabled: true,
      minimumRole: "owner",
    });
    expect(loadPersistedConfig(home).features?.remoteAccess?.orchestration).toBeUndefined();
    expect(loadConfig(home, { env: {} }).remoteAccess?.orchestration?.enabled).toBe(true);
    await store.patch({
      features: { remoteAccess: { orchestration: { enabled: false, minimumRole: "owner" } } },
    });
    const reloaded = loadConfig(home, { env: {} });
    expect(reloaded.remoteAccess?.orchestration).toEqual({ enabled: false, minimumRole: "owner" });
    expect(reloaded.remoteAccess?.desktop).toEqual({ enabled: true, minimumRole: "viewer" });
    expect(reloaded.peerCoordination).toBeUndefined();
    expect(reloaded.orchestration).toBeUndefined();
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("host capability edits persist independently and survive reload", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "amble-host-capabilities-"));
  try {
    const initial = {
      relay: { enabled: false },
      mcp: { injectIntoAgents: false },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
      features: { ...SPEECH_FEATURES },
    };
    const store = new DaemonConfigStore(home, initial);
    await store.patch({
      features: {
        remoteAccess: {
          desktop: { enabled: true, minimumRole: "developer" },
        },
      },
    });
    await store.patch({
      features: {
        remoteAccess: {
          models: { enabled: true, minimumRole: "owner" },
        },
      },
    });
    await store.patch({
      features: { remoteAccess: { wake: { enabled: true, minimumRole: "developer" } } },
    });
    // An older client editing another field cannot reset the saved wake rule.
    await store.patch({
      features: {
        remoteAccess: {
          shareApp: { enabled: true, minimumRole: "developer" },
          publish: { enabled: false, minimumRole: "owner" },
        },
      },
    });
    await store.patch({
      features: { remoteAccess: { models: { enabled: true, minimumRole: "owner" } } },
    });
    expect(loadPersistedConfig(home).features?.remoteAccess).toEqual({
      desktop: { enabled: true, minimumRole: "developer" },
      models: { enabled: true, minimumRole: "owner" },
      wake: { enabled: true, minimumRole: "developer" },
      shareApp: { enabled: true, minimumRole: "developer" },
      publish: { enabled: false, minimumRole: "owner" },
    });
    expect(store.get().features?.remoteAccess).toEqual(
      loadPersistedConfig(home).features?.remoteAccess,
    );
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
