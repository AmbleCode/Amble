import { expect, test } from "vitest";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import { profileRevision, SharedConfigurationService } from "./service.js";

function createStore(initial: MutableDaemonConfig) {
  let current = initial;
  return {
    get: () => current,
    patch: async (
      patch: MutableDaemonConfigPatch | ((value: MutableDaemonConfig) => MutableDaemonConfigPatch),
    ) => {
      const next = typeof patch === "function" ? patch(current) : patch;
      current = { ...current, ...next } as MutableDaemonConfig;
      return current;
    },
  };
}

const local = { id: "p1", name: "Local", provider: "codex", extraLocal: "keep" };
const config = { agentProfiles: [local] } as unknown as MutableDaemonConfig;

function importPatch(expectedRevision: string, name = "Shared") {
  return {
    sharedAgentProfilesImport: {
      version: 1,
      expectedRevision,
      profiles: [{ id: "p1", name, provider: "codex" }],
    },
  };
}

test("publicConfig adds the profile revision only for owners", () => {
  const service = new SharedConfigurationService(createStore(config));
  expect(service.publicConfig(config, true).sharedAgentProfiles).toEqual({
    version: 1,
    revision: profileRevision(config),
  });
  expect(service.publicConfig(config, false).sharedAgentProfiles).toBeUndefined();
});

test("import applies at the current revision and keeps local advanced fields", async () => {
  const store = createStore(config);
  const service = new SharedConfigurationService(store);
  const result = await service.applyPatch(importPatch(profileRevision(config)), true);
  expect(result.agentProfiles).toEqual([{ ...local, name: "Shared" }]);
});

test("import is refused after the profiles changed since review", async () => {
  const store = createStore(config);
  const service = new SharedConfigurationService(store);
  const stale = profileRevision(config);
  await store.patch({ agentProfiles: [{ ...local, name: "Edited" }] } as MutableDaemonConfigPatch);
  await expect(service.applyPatch(importPatch(stale), true)).rejects.toThrow(
    "SHARED_CONFIGURATION_CHANGED_REVIEW_AGAIN",
  );
  expect(store.get().agentProfiles?.[0]?.name).toBe("Edited");
});

test("import is denied without owner permission before any data is read", async () => {
  const store = createStore(config);
  const service = new SharedConfigurationService(store);
  await expect(service.applyPatch(importPatch(profileRevision(config)), false)).rejects.toThrow(
    "SHARED_CONFIGURATION_DENIED",
  );
});

test("profile imports cannot set the orchestration permission level", async () => {
  const store = createStore(config);
  const service = new SharedConfigurationService(store);
  const patch = {
    ...importPatch(profileRevision(config)),
    orchestration: { workerPermissionLevel: "full" },
  };
  await expect(service.applyPatch(patch, false)).rejects.toThrow("SHARED_CONFIGURATION_DENIED");
  await expect(service.applyPatch(patch, true)).rejects.toThrow("SHARED_CONFIGURATION_INVALID");
  expect(store.get().orchestration).toBeUndefined();
});
