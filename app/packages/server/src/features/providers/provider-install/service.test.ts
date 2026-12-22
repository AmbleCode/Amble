import { expect, test, vi } from "vitest";
import { ProviderInstaller } from "./installer.js";
import { HostProviderInstallation } from "./service.js";
import type { ProviderInstallationHost } from "./types.js";
import { createProviderInstallationHost } from "./host.js";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { ProviderInstallations } from "../../../server/agent/provider-installation/provider-installations.js";
import { PROVIDER_INSTALL_RECIPES } from "./recipes.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

test.each([
  ["1.18.29", "1.18.30", true],
  ["1.18.30", "1.18.30", false],
  ["1.19.3", "1.18.30", false],
  ["2.0.10", "2.1.2", true],
  ["2.1.2", "2.1.2", false],
])(
  "OpenCode %s stays on its existing update major",
  async (installedVersion, version, updateAvailable) => {
    const installer = new ProviderInstaller({ destination: "/unused", connect: vi.fn() });
    const service = new HostProviderInstallation({
      paseoHome: "/unused",
      serverId: "host",
      daemonConfigStore: {} as never,
      installer,
      inspectHost: () =>
        ({
          inspect: async (id: string) => ({
            installedVersion: id === "opencode" ? String(installedVersion) : null,
            source: id === "opencode" ? ("managed" as const) : ("missing" as const),
          }),
          close: vi.fn(),
        }) as never,
    });
    try {
      const snapshot = await service.status("owner", true);
      expect(snapshot.recipes.find(({ id }) => id === "opencode")).toMatchObject({
        installedVersion,
        version,
        updateAvailable,
      });
    } finally {
      await service.close();
    }
  },
);

test("OpenCode updates inspect the newly selected managed executable and stop offering the old version", async () => {
  const destination = await createTempDir("opencode-update-", { cleanup: "manual" });
  const managed = path.join(destination, "opencode-abcdef");
  const system = path.join(destination, "system-opencode.exe");
  const command = [path.join(managed, "opencode.exe")];
  let providers: Record<string, unknown> = {};
  const config = {
    get: () => ({ providers }),
    patch: (patch: { providers: Record<string, unknown> }) => {
      providers = { ...providers, ...patch.providers };
    },
    restoreProviderIf: vi.fn(() => false),
  };
  const probe = vi.fn(async (executable: string) => ({
    stdout: executable === command[0] ? "1.18.30\n" : "1.18.29\n",
    stderr: "",
  }));
  const host = () =>
    createProviderInstallationHost(
      config as never,
      async (name) => (path.isAbsolute(name) ? name : system),
      destination,
      probe,
    );
  const installer = new ProviderInstaller({
    destination,
    connect: async () => host(),
    prepare: async () => {
      await mkdir(managed);
      await writeFile(command[0]!, "");
      await writeFile(
        path.join(managed, "managed-provider.json"),
        JSON.stringify({ providerId: "opencode", version: "1.18.30", command }),
      );
      return { command, runtimePath: managed, discard: async () => {} };
    },
  });
  const service = new HostProviderInstallation({
    paseoHome: destination,
    serverId: "host",
    daemonConfigStore: config as never,
    installer,
    inspectHost: host,
  });
  try {
    await writeFile(system, "");
    const before = await service.status("owner", true);
    expect(before.recipes.find(({ id }) => id === "opencode")).toMatchObject({
      installedVersion: "1.18.29",
      version: "1.18.30",
      source: "system",
      updateAvailable: true,
    });
    const started = await service.start("owner", "opencode", true);
    expect(started.recipes.find(({ id }) => id === "opencode")).not.toHaveProperty(
      "updateAvailable",
    );
    await installer.wait("owner");
    expect(service.status("owner").job?.phase).toBe("installed");
    const after = await service.status("owner", true);
    expect(after.recipes.find(({ id }) => id === "opencode")).toMatchObject({
      installedVersion: "1.18.30",
      source: "managed",
      updateAvailable: false,
    });
    expect(probe).toHaveBeenCalledWith(command[0], ["--version"], expect.any(Object));
    await expect(service.start("owner", "opencode", true)).rejects.toThrow(
      "PROVIDER_INSTALL_UPDATE_UNAVAILABLE",
    );
  } finally {
    await service.close();
    await removeTempDir(destination);
  }
});

test("one authenticated owner sees and cancels its job; another cannot observe or cancel it", async () => {
  let finish!: (value: {
    command: string[];
    runtimePath: string;
    discard: () => Promise<void>;
  }) => void;
  const prepared = {
    command: ["/managed/node", "/managed/provider.js"],
    runtimePath: "/managed",
    discard: vi.fn(async () => {}),
  };
  const host = {
    check: vi.fn(async () => false),
    configuration: vi.fn(async () => "null"),
    activate: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  };
  const installer = new ProviderInstaller({
    destination: "/owned/tools",
    connect: async () => host,
    prepare: async () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  const service = new HostProviderInstallation({
    paseoHome: "/owned",
    serverId: "host",
    daemonConfigStore: {} as never,
    installer,
  });
  service.start("owner-a", "codex");
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  expect(service.status("owner-b").job).toBeNull();
  service.cancel("owner-b", "codex");
  expect(service.status("owner-a").job?.phase).toBe("installing");
  service.revoke("owner-a");
  finish(prepared);
  await vi.waitFor(() => expect(prepared.discard).toHaveBeenCalled());
  expect(host.activate).not.toHaveBeenCalled();
  expect(service.status("owner-a").job).toBeNull();
  await service.close();
});

test("update is offered only for an older installed CLI and verifies the pinned version after activation", async () => {
  const installed = { installedVersion: "0.100.0", source: "system" as const };
  const inspectionHost = {
    inspect: vi.fn(async () => installed),
    check: vi.fn(async () => true),
    configuration: vi.fn(async () => "null"),
    activate: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  };
  const installHost = {
    ...inspectionHost,
    inspect: vi.fn(async () => ({ installedVersion: "0.154.0", source: "managed" as const })),
  };
  const prepare = vi.fn(async () => ({
    command: ["/managed/node", "/managed/codex.js"],
    runtimePath: "/managed",
    discard: vi.fn(async () => {}),
  }));
  const installer = new ProviderInstaller({
    destination: "/owned/tools",
    connect: async () => installHost,
    prepare,
  });
  const service = new HostProviderInstallation({
    paseoHome: "/owned",
    serverId: "host",
    daemonConfigStore: {} as never,
    installer,
    inspectHost: () => inspectionHost,
  });
  const status = await service.status("owner", true);
  expect(status.recipes.find((recipe) => recipe.id === "codex")).toMatchObject({
    installedVersion: "0.100.0",
    source: "system",
    updateAvailable: true,
  });
  await service.start("owner", "codex", true);
  await vi.waitFor(() => expect(service.status("owner").job?.phase).toBe("installed"));
  expect(prepare).toHaveBeenCalledOnce();
  expect(installHost.activate).toHaveBeenCalledOnce();
  expect(installHost.inspect).toHaveBeenCalledWith("codex");
  installed.installedVersion = "0.154.0";
  await expect(service.start("owner", "codex", true)).rejects.toThrow(
    "PROVIDER_INSTALL_UPDATE_UNAVAILABLE",
  );
  await service.close();
});

test("custom CLI commands are never offered an update", async () => {
  const inspector = {
    inspect: vi.fn(async () => ({ installedVersion: "0.100.0", source: "custom" as const })),
    close: vi.fn(async () => {}),
  };
  const prepare = vi.fn();
  const installer = new ProviderInstaller({
    destination: "/owned/tools",
    connect: async () => {
      throw new Error("should not connect");
    },
    prepare,
  });
  const service = new HostProviderInstallation({
    paseoHome: "/owned",
    serverId: "host",
    daemonConfigStore: {} as never,
    installer,
    inspectHost: () => inspector as never,
  });
  expect(
    (await service.status("owner", true)).recipes.find((recipe) => recipe.id === "codex")
      ?.updateAvailable,
  ).toBe(false);
  await expect(service.start("owner", "codex", true)).rejects.toThrow(
    "PROVIDER_INSTALL_UPDATE_UNAVAILABLE",
  );
  expect(prepare).not.toHaveBeenCalled();
  await service.close();
});

test.each(["revoke", "cancel"] as const)(
  "pending update cannot launch after %s",
  async (action) => {
    let finish!: (value: { installedVersion: string; source: "system" }) => void;
    const inspected = new Promise<{ installedVersion: string; source: "system" }>((resolve) => {
      finish = resolve;
    });
    const inspector = {
      inspect: vi.fn(async () => inspected),
      close: vi.fn(async () => {}),
    };
    const connect = vi.fn();
    const installer = new ProviderInstaller({
      destination: "/owned/tools",
      connect,
    });
    const service = new HostProviderInstallation({
      paseoHome: "/owned",
      serverId: "host",
      daemonConfigStore: {} as never,
      installer,
      inspectHost: () => inspector as never,
    });
    const pending = service.start("owner", "codex", true);
    await vi.waitFor(() => expect(inspector.inspect).toHaveBeenCalled());
    if (action === "revoke") service.revoke("owner");
    else service.cancel("owner", "codex");
    finish({ installedVersion: "0.100.0", source: "system" });
    await expect(pending).rejects.toThrow("PROVIDER_INSTALL_REVOKED");
    expect(connect).not.toHaveBeenCalled();
    await service.close();
  },
);

test.each([
  { source: "managed", installedVersion: "18.1.19", installedRevision: null, available: true },
  { source: "managed", installedVersion: "18.1.19", available: true },
  { source: "managed", installedVersion: "18.1.19", installedRevision: 0, available: true },
  { source: "managed", installedVersion: "18.1.19", installedRevision: 1, available: true },
  { source: "managed", installedVersion: "18.1.19", installedRevision: 2, available: false },
  { source: "managed", installedVersion: "18.1.19", installedRevision: 3, available: false },
  { source: "managed", installedVersion: "18.1.20", installedRevision: null, available: false },
  { source: "system", installedVersion: "18.1.19", installedRevision: null, available: false },
  { source: "custom", installedVersion: "18.1.19", installedRevision: null, available: false },
  { source: "missing", installedVersion: null, installedRevision: null, available: false },
] as const)("same-version security refresh respects the managed revision: %j", async (input) => {
  let refreshed = false;
  const inspection = () =>
    refreshed
      ? { source: "managed" as const, installedVersion: "18.1.19", installedRevision: 2 }
      : input;
  const host: ProviderInstallationHost = {
    inspect: vi.fn(async () => inspection()),
    check: vi.fn(async () => true),
    configuration: vi.fn(async () => "unchanged-settings"),
    activate: vi.fn(async () => {
      refreshed = true;
    }),
    close: vi.fn(async () => {}),
  };
  const prepare = vi.fn(async () => ({
    command: ["/managed/bun", "/managed/omp.js"],
    runtimePath: "/managed",
    discard: vi.fn(async () => {}),
  }));
  const installer = new ProviderInstaller({
    destination: "/owned/tools",
    connect: async () => host,
    prepare,
  });
  const service = new HostProviderInstallation({
    paseoHome: "/owned",
    serverId: "host",
    daemonConfigStore: {} as never,
    installer,
    inspectHost: () => host,
  });
  try {
    const status = await service.status("owner", true);
    const recipe = status.recipes.find(({ id }) => id === "omp")!;
    expect(recipe.updateAvailable).toBe(input.available);
    expect(recipe).not.toHaveProperty("installedRevision");
    expect(recipe).not.toHaveProperty("installationRevision");
    expect(recipe).not.toHaveProperty("available");
    if (input.available) {
      await service.start("owner", "omp", true);
      await installer.wait("owner");
      expect(service.status("owner").job?.phase).toBe("installed");
      expect(host.activate).toHaveBeenCalledWith(
        "omp",
        "unchanged-settings",
        ["/managed/bun", "/managed/omp.js"],
        "/managed",
      );
      expect(
        (await service.status("owner", true)).recipes.find(({ id }) => id === "omp")
          ?.updateAvailable,
      ).toBe(false);
      await expect(service.start("owner", "omp", true)).rejects.toThrow(
        "PROVIDER_INSTALL_UPDATE_UNAVAILABLE",
      );
      expect(prepare).toHaveBeenCalledOnce();
    } else {
      await expect(service.start("owner", "omp", true)).rejects.toThrow(
        "PROVIDER_INSTALL_UPDATE_UNAVAILABLE",
      );
      expect(prepare).not.toHaveBeenCalled();
    }
  } finally {
    await service.close();
  }
});

test.each(["revoke", "cancel"] as const)(
  "same-version refresh cannot begin after %s during inspection",
  async (action) => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const host = {
      inspect: vi.fn(async () => {
        await pending;
        return { source: "managed", installedVersion: "18.1.19", installedRevision: null };
      }),
      close: vi.fn(async () => {}),
    };
    const connect = vi.fn();
    const installer = new ProviderInstaller({ destination: "/owned/tools", connect });
    const service = new HostProviderInstallation({
      paseoHome: "/owned",
      serverId: "host",
      daemonConfigStore: {} as never,
      installer,
      inspectHost: () => host as never,
    });
    const starting = service.start("owner", "omp", true);
    if (action === "revoke") service.revoke("owner");
    else service.cancel("owner", "omp");
    release();
    await expect(starting).rejects.toThrow("PROVIDER_INSTALL_REVOKED");
    expect(connect).not.toHaveBeenCalled();
    await service.close();
  },
);

test.each([
  ["is older than the pin", true],
  ["lost its program to the CLI's own updater", false],
])(
  "Update reinstalls a desktop-installed Claude copy that %s, without the CLI's updater",
  async (_case, programExists) => {
    const base = await createTempDir("claude-update-", { cleanup: "manual" });
    const paseoHome = path.join(base, "home");
    const desktop = path.join(base, "user-data", "provider-tools", "claude-abcdef");
    const next = path.join(paseoHome, "provider-tools", "claude-ghijkl");
    const pinned = PROVIDER_INSTALL_RECIPES.find((item) => item.id === "claude")!.version;
    const receipt = async (root: string, version: string) => {
      const command = [path.join(root, "claude.exe")];
      await mkdir(root, { recursive: true });
      await writeFile(command[0]!, "");
      await writeFile(
        path.join(root, "managed-provider.json"),
        JSON.stringify({ providerId: "claude", version, command }),
      );
      return command;
    };
    const old = await receipt(desktop, "2.1.287");
    if (!programExists) await rm(old[0]!);
    let providers: Record<string, unknown> = { claude: { command: old } };
    const config = {
      get: () => ({ providers }),
      patch: (patch: { providers: Record<string, unknown> }) => {
        providers = { ...providers, ...patch.providers };
      },
      restoreProviderIf: vi.fn(() => false),
    };
    const host = () =>
      createProviderInstallationHost(
        config as never,
        async (name) => name,
        path.join(paseoHome, "provider-tools"),
        async (executable) => ({
          stdout: `${executable.includes("claude-ghijkl") ? pinned : "2.1.287"}\n`,
          stderr: "",
        }),
      );
    const installer = new ProviderInstaller({
      destination: path.join(paseoHome, "provider-tools"),
      connect: async () => host(),
      prepare: async () => ({
        command: await receipt(next, pinned),
        runtimePath: next,
        discard: async () => {},
      }),
    });
    const service = new HostProviderInstallation({
      paseoHome,
      serverId: "host",
      daemonConfigStore: config as never,
      installer,
      inspectHost: host,
    });
    const cliUpdate = vi.fn();
    const client = { installation: { update: cliUpdate, checkForUpdates: vi.fn() } };
    const installations = new ProviderInstallations({
      logger: createTestLogger(),
      resolveClient: () => client as never,
    });
    installations.useManagedCopies(service.managedCopies());
    try {
      expect(await installations.checkForUpdates("claude")).toEqual({
        status: "available",
        versions: [pinned],
      });
      installations.update("claude");
      await vi.waitFor(() =>
        expect(installations.getUpdate("claude")?.operation.status).toBe("succeeded"),
      );
      expect((providers.claude as { command: string[] }).command[0]).toContain("claude-ghijkl");
      expect(await installations.checkForUpdates("claude", { refresh: true })).toEqual({
        status: "current",
      });
      expect(cliUpdate).not.toHaveBeenCalled();
      expect(client.installation.checkForUpdates).not.toHaveBeenCalled();
    } finally {
      await service.close();
      await removeTempDir(base);
    }
  },
);
