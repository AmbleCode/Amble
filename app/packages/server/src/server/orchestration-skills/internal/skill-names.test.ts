import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DaemonConfigStore } from "../../daemon-config-store";
import { loadPersistedConfig } from "../../persisted-config";
import { createSkillSelectionStore } from "./selection-store";
import { currentSkillName, RENAMED_SKILLS } from "./skill-names.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("renamed skill ids", () => {
  it("resolves the Lyre-branded ids to the Amble skills", () => {
    expect(
      ["lyre", "lyre-advisor", "lyre-committee", "lyre-handoff", "lyre-help", "lyre-plugin"].map(
        currentSkillName,
      ),
    ).toEqual([
      "amble",
      "amble-advisor",
      "amble-committee",
      "amble-handoff",
      "amble-help",
      "amble-plugin",
    ]);
  });
  it("keeps the earlier ids and unrelated ids resolving as before", () => {
    expect(currentSkillName("paseo-help")).toBe("amble-help");
    expect(currentSkillName("amble-help")).toBe("amble-help");
    expect(currentSkillName("peer-coordination")).toBe("peer-coordination");
  });
  it("lists every old id as legacy so installed copies are cleaned up", () => {
    expect(Object.keys(RENAMED_SKILLS)).toContain("lyre-help");
  });
  it("keeps a saved selection under the Lyre-branded ids enabled under the Amble names", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "amble-skill-alias-"));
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
    const store = createSkillSelectionStore(config);
    await config.setAgentSkillSelection({
      mode: "custom",
      skills: ["lyre", "lyre-help", "lyre-advisor", "peer-coordination"],
    });
    expect(await store.get()).toEqual({
      mode: "custom",
      skills: ["amble", "amble-advisor", "amble-help", "peer-coordination"],
    });
    await store.set({ mode: "custom", skills: ["lyre-plugin", "amble-plugin"] });
    expect(loadPersistedConfig(root).agents?.skills?.selection).toEqual({
      mode: "custom",
      skills: ["amble-plugin"],
    });
  });
});
