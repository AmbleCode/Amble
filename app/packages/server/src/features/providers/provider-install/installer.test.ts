import { expect, test, vi } from "vitest";
import { ProviderInstaller } from "./installer.js";
import { createProviderInstallationHost } from "./host.js";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { LEGACY_OPENCODE_INSTALL_RECIPE, PROVIDER_INSTALL_RECIPES } from "./recipes.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

test.each([
  { update: false, legacyOpenCode: false },
  { update: true, legacyOpenCode: false },
  { update: true, legacyOpenCode: true },
])("OpenCode selects its fixed per-job recipe: %j", async ({ update, legacyOpenCode }) => {
  const recipe = legacyOpenCode
    ? LEGACY_OPENCODE_INSTALL_RECIPE
    : PROVIDER_INSTALL_RECIPES.find((item) => item.id === "opencode")!;
  const previousVersion = legacyOpenCode ? "1.18.29" : "2.1.1";
  let activated = false;
  const host = {
    check: vi.fn(async () => activated),
    inspect: vi.fn(async () => ({
      installedVersion: activated ? recipe.version : previousVersion,
      source: "managed" as const,
    })),
    configuration: vi.fn(async () => "previous"),
    activate: vi.fn(async () => {
      activated = true;
    }),
    close: vi.fn(async () => {}),
  };
  const prepare = vi.fn(async () => ({
    command: ["/managed/opencode.exe"],
    runtimePath: "/managed",
    discard: vi.fn(async () => {}),
  }));
  const installer = new ProviderInstaller({
    destination: "/managed",
    connect: async () => host,
    prepare,
  });
  try {
    installer.start("owner", "host", "opencode", update, { legacyOpenCode });
    await installer.wait("owner");
    expect(prepare).toHaveBeenCalledWith(
      "/managed",
      recipe,
      expect.any(AbortSignal),
      expect.any(Function),
    );
    expect(installer.get("owner").job?.phase).toBe("installed");
    expect(installer.get("owner").recipes.find((item) => item.id === "opencode")?.version).toBe(
      "2.1.2",
    );
    expect(host.activate.mock.calls[0]).toHaveLength(update ? 4 : 5);
  } finally {
    await installer.close();
  }
});

test.each([
  { providerId: "opencode", update: false },
  { providerId: "codex", update: true },
  { providerId: "unknown", update: true },
])(
  "the private legacy selector cannot install v1 fresh or select another provider: %j",
  async ({ providerId, update }) => {
    const connect = vi.fn();
    const prepare = vi.fn();
    const installer = new ProviderInstaller({ destination: "/managed", connect, prepare });
    try {
      expect(() =>
        installer.start("owner", "host", providerId, update, { legacyOpenCode: true }),
      ).toThrow("PROVIDER_INSTALL_UNAVAILABLE");
      expect(connect).not.toHaveBeenCalled();
      expect(prepare).not.toHaveBeenCalled();
      expect(installer.get("owner").job).toBeNull();
    } finally {
      await installer.close();
    }
  },
);

test.each([
  { legacyOpenCode: false, installedVersion: "1.18.29", source: "managed" },
  { legacyOpenCode: true, installedVersion: "2.1.1", source: "managed" },
  { legacyOpenCode: false, installedVersion: "3.0.0", source: "system" },
  { legacyOpenCode: false, installedVersion: "2.1.1", source: "custom" },
  { legacyOpenCode: false, installedVersion: null, source: "missing" },
  { legacyOpenCode: false, installedVersion: "2.1", source: "managed" },
  { legacyOpenCode: false, installedVersion: "2.99999999999999999999.1", source: "managed" },
  { legacyOpenCode: false, installedVersion: undefined, source: undefined },
] as const)(
  "an OpenCode update refuses changed or unverified major/source before preparation: %j",
  async ({ legacyOpenCode, installedVersion, source }) => {
    const host = {
      check: vi.fn(async () => true),
      inspect: source
        ? vi.fn(async () => ({ installedVersion: installedVersion ?? null, source }))
        : undefined,
      configuration: vi.fn(async () => "previous"),
      activate: vi.fn(),
      close: vi.fn(async () => {}),
    };
    const prepare = vi.fn();
    const installer = new ProviderInstaller({
      destination: "/managed",
      connect: async () => host,
      prepare,
    });
    try {
      installer.start("owner", "host", "opencode", true, { legacyOpenCode });
      await installer.wait("owner");
      expect(installer.get("owner").job).toMatchObject({
        phase: "error",
        code: "PROVIDER_INSTALL_CONFIG_CHANGED",
      });
      expect(prepare).not.toHaveBeenCalled();
      expect(host.activate).not.toHaveBeenCalled();
    } finally {
      await installer.close();
    }
  },
);

test.each([
  [new Error("PROVIDER_SETUP_TIMEOUT"), "PROVIDER_INSTALL_CHECK_TIMEOUT"],
  [new Error("private probe output"), "PROVIDER_INSTALL_PREFLIGHT"],
])(
  "a failed initial provider check is distinct from an installer connection failure (%s)",
  async (failure, code) => {
    const host = {
      check: vi.fn(async () => {
        throw failure;
      }),
      configuration: vi.fn(async () => "null"),
      activate: vi.fn(),
      close: vi.fn(async () => {}),
    };
    const prepare = vi.fn();
    const installer = new ProviderInstaller({
      destination: "/unused",
      connect: async () => host,
      prepare,
    });
    try {
      installer.start("owner", "host", "opencode");
      await installer.wait("owner");
      const job = installer.get("owner").job;
      expect(job).toMatchObject({ phase: "error", code });
      expect(job?.message).not.toContain("contact");
      expect(job?.message).not.toContain("private probe output");
      expect(prepare).not.toHaveBeenCalled();
      expect(host.configuration).not.toHaveBeenCalled();
      expect(host.close).toHaveBeenCalledOnce();
    } finally {
      await installer.close();
    }
  },
);

test("an update that still selects the old CLI version fails and rolls back", async () => {
  const host = {
    check: vi.fn(async () => true),
    inspect: vi.fn(async () => ({ installedVersion: "0.100.0", source: "managed" as const })),
    configuration: vi.fn(async () => "previous"),
    activate: vi.fn(async () => {}),
    rollback: vi.fn(async () => true),
    close: vi.fn(async () => {}),
  };
  const discard = vi.fn(async () => {});
  const installer = new ProviderInstaller({
    destination: "/managed",
    connect: async () => host,
    prepare: async () => ({ command: ["/managed/codex"], runtimePath: "/managed", discard }),
  });
  installer.start("owner", "host", "codex", true);
  await installer.wait("owner");
  expect(installer.get("owner").job).toMatchObject({
    phase: "error",
    code: "PROVIDER_INSTALL_VERSION_CHECK",
  });
  expect(host.rollback).toHaveBeenCalledWith("codex", "previous");
  expect(discard).toHaveBeenCalledOnce();
  await installer.close();
});

test.each([true, false])(
  "failed verification rolls back only an unchanged override (%s)",
  async (rollbackAllowed) => {
    const prepared = {
      command: ["/managed/node", "/managed/codex.js"],
      runtimePath: "/managed",
      discard: vi.fn(async () => {}),
    };
    const host = {
      check: vi.fn(async () => false),
      configuration: vi.fn(async () => "null"),
      activate: vi.fn(async () => {}),
      rollback: vi.fn(async () => rollbackAllowed),
      close: vi.fn(async () => {}),
    };
    const installer = new ProviderInstaller({
      destination: "/managed",
      connect: async () => host,
      prepare: async () => prepared,
    });
    installer.start("owner", "host", "codex", true);
    await vi.waitFor(() => expect(installer.get("owner").job?.phase).toBe("error"));
    expect(host.rollback).toHaveBeenCalledWith("codex", "null");
    expect(prepared.discard).toHaveBeenCalledTimes(rollbackAllowed ? 1 : 0);
    await installer.close();
  },
);

test.each([false, true])(
  "same-version revision verification rolls back only unchanged configuration (concurrent edit: %s)",
  async (concurrentEdit) => {
    const destination = await createTempDir("provider-revision-rollback-", { cleanup: "manual" });
    try {
      const makeCommand = async (name: string, revision?: number) => {
        const root = path.join(destination, name);
        await mkdir(root);
        const command = [path.join(root, "bun.exe"), path.join(root, "omp.js")];
        for (const file of command) await writeFile(file, "");
        await writeFile(
          path.join(root, "managed-provider.json"),
          JSON.stringify({
            providerId: "omp",
            version: "18.1.19",
            command,
            ...(revision !== undefined ? { installationRevision: revision } : {}),
          }),
        );
        return command;
      };
      const beforeCommand = await makeCommand("omp-abcdef");
      const afterCommand = await makeCommand("omp-ghijkl");
      const previous = { command: beforeCommand, enabled: true, env: { KEEP: "yes" } };
      let current = previous;
      const config = {
        get: () => ({ providers: { omp: current } }),
        patch: vi.fn((patch: { providers: { omp: Partial<typeof previous> } }) => {
          current = { ...current, ...patch.providers.omp };
        }),
        restoreProviderIf: vi.fn((_provider: string, after: string, before: string) => {
          if (JSON.stringify(current) !== after) return false;
          current = JSON.parse(before);
          return true;
        }),
      };
      const probe = vi.fn(async () => {
        if (concurrentEdit) current = { ...current, enabled: false };
        return { stdout: "18.1.19", stderr: "" };
      });
      const host = createProviderInstallationHost(
        config as never,
        async (value) => value,
        destination,
        probe,
      );
      const discard = vi.fn(async () => {});
      const installer = new ProviderInstaller({
        destination,
        connect: async () => host,
        prepare: async () => ({ command: afterCommand, runtimePath: destination, discard }),
      });
      installer.start("owner", "host", "omp", true);
      await installer.wait("owner");
      expect(installer.get("owner").job).toMatchObject({
        phase: "error",
        code: "PROVIDER_INSTALL_VERSION_CHECK",
      });
      expect(config.patch).toHaveBeenCalledOnce();
      if (concurrentEdit) {
        expect(current).toMatchObject({
          command: afterCommand,
          enabled: false,
          env: { KEEP: "yes" },
        });
        expect(config.restoreProviderIf).not.toHaveBeenCalled();
        expect(discard).not.toHaveBeenCalled();
      } else {
        expect(current).toEqual(previous);
        expect(config.restoreProviderIf).toHaveBeenCalledOnce();
        expect(discard).toHaveBeenCalledOnce();
      }
      await installer.close();
    } finally {
      await removeTempDir(destination);
    }
  },
);
