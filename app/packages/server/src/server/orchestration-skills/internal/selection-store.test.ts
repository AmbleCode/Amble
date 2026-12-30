// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { afterEach, describe, expect, it } from "vitest";
import { DaemonConfigStore, type MutableDaemonConfigPatch } from "../../daemon-config-store";
import { loadPersistedConfig } from "../../persisted-config";
import { createSkillSelectionStore } from "./selection-store";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

async function createStore() {
  const root = await createTempDir("paseo-agent-skills-config-", { cleanup: "manual" });
  roots.push(root);
  const config = new DaemonConfigStore(root, {
    mcp: { injectIntoAgents: false },
    browserTools: { enabled: false },
    providers: {},
    metadataGeneration: { providers: [] },
    autoArchiveAfterMerge: false,
    enableTerminalAgentHooks: false,
    appendSystemPrompt: "",
  });
  return { config, root, store: createSkillSelectionStore(config) };
}

describe("daemon agent skill selection", () => {
  it("keeps legacy selections enabled under their current names without changing other skills", async () => {
    const { config, root, store } = await createStore();
    await config.setAgentSkillSelection({
      mode: "custom",
      skills: ["paseo", "paseo-help", "peer-coordination"],
    });
    expect(await store.get()).toEqual({
      mode: "custom",
      skills: ["amble", "amble-help", "peer-coordination"],
    });
    await store.set({ mode: "custom", skills: ["paseo-advisor", "amble-advisor", "paseo-plugin"] });
    expect(loadPersistedConfig(root).agents?.skills?.selection).toEqual({
      mode: "custom",
      skills: ["amble-advisor", "amble-plugin"],
    });
  });
  it("defaults missing selection to no bundled skills without persisting it", async () => {
    const { root, store } = await createStore();
    expect(await store.get()).toEqual({ mode: "custom", skills: [] });
    expect(await store.isSet()).toBe(false);
    expect(loadPersistedConfig(root).agents?.skills).toBeUndefined();
  });

  it("persists a normalized custom selection under agents.skills.selection", async () => {
    const { root, store } = await createStore();
    await store.set({ mode: "custom", skills: ["paseo-loop", "amble", "amble"] });
    expect(loadPersistedConfig(root).agents?.skills?.selection).toEqual({
      mode: "custom",
      skills: ["amble", "paseo-loop"],
    });
  });

  it("replaces a custom selection with all without retaining custom skill names", async () => {
    const { config, root, store } = await createStore();
    await store.set({ mode: "custom", skills: ["amble"] });

    await store.set({ mode: "all" });

    expect(config.get().skills?.selection).toEqual({ mode: "all" });
    expect(loadPersistedConfig(root).agents?.skills?.selection).toEqual({ mode: "all" });
  });

  it("does not expose selection through the generic config patch path", async () => {
    const { config, root, store } = await createStore();

    await config.patch({
      skills: { selection: { mode: "custom", skills: ["amble"] } },
    } as MutableDaemonConfigPatch);

    expect(await store.isSet()).toBe(false);
    expect(loadPersistedConfig(root).agents?.skills).toBeUndefined();
  });
});
