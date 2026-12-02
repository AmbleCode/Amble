import { expect, test, vi } from "vitest";
import path from "node:path";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createProviderInstallationHost } from "./host.js";

function fixture() {
  let providers: Record<string, unknown> = { codex: { enabled: true, env: { EXISTING: "kept" } } };
  const config = {
    get: vi.fn(() => ({ providers })),
    patch: vi.fn((patch: { providers: Record<string, unknown> }) => {
      providers = { ...providers, ...patch.providers };
    }),
  };
  const find = vi.fn(async (name: string) => (name === "/managed/node" ? name : null));
  const host = createProviderInstallationHost(config as never, find);
  return {
    host,
    config,
    find,
    set: (value: Record<string, unknown>) => {
      providers = value;
    },
  };
}

test("OpenCode installation preflight discovers its launcher without a version probe", async () => {
  const f = fixture();
  f.find.mockResolvedValue(null);
  expect(await f.host.check("opencode")).toBe(false);
  expect(f.find).toHaveBeenCalledWith("opencode", { probe: false });
  f.set({ opencode: { command: ["/managed/opencode"] } });
  f.find.mockResolvedValue("/managed/opencode");
  expect(await f.host.check("opencode")).toBe(true);
  expect(f.find).toHaveBeenLastCalledWith("/managed/opencode", { probe: false });
});

test("host activation preserves existing provider environment and refuses a changed override", async () => {
  const f = fixture();
  const expected = await f.host.configuration("codex");
  f.set({ codex: { enabled: false } });
  await expect(
    f.host.activate("codex", expected, ["/managed/node", "/managed/codex.js"], "/managed"),
  ).rejects.toThrow("PROVIDER_INSTALL_CONFIG_CHANGED");
  expect(f.config.patch).not.toHaveBeenCalled();
  f.set({ codex: { enabled: true, env: { EXISTING: "kept" } } });
  await f.host.activate("codex", expected, ["/managed/node", "/managed/codex.js"], "/managed");
  expect(f.config.patch).toHaveBeenCalledWith({
    providers: {
      codex: {
        command: ["/managed/node", "/managed/codex.js"],
        env: { EXISTING: "kept", PATH: expect.stringContaining("/managed") },
      },
    },
  });
  expect(await f.host.check("codex")).toBe(true);
});

test("custom commands remain authoritative and never enter managed activation", async () => {
  const f = fixture();
  f.set({ codex: { command: ["/custom/codex"] } });
  await expect(f.host.configuration("codex")).rejects.toThrow("PROVIDER_INSTALL_CUSTOM_COMMAND");
  expect(f.config.patch).not.toHaveBeenCalled();
});

test("inspection distinguishes managed and custom commands without exposing version output", async () => {
  const f = fixture();
  const destination = await mkdtemp(path.join(tmpdir(), "provider-tools-"));
  const root = path.join(destination, "codex-abcdef");
  await mkdir(root);
  const command = path.join(root, "node");
  const script = path.join(root, "codex.js");
  await writeFile(command, "");
  await writeFile(script, "");
  await writeFile(
    path.join(root, "managed-provider.json"),
    JSON.stringify({ providerId: "codex", version: "0.100.0", command: [command, script] }),
  );
  const runVersion = vi.fn(async () => ({
    stdout: "codex-cli 0.100.0\nprivate ignored",
    stderr: "",
  }));
  f.find.mockImplementation(async (value: string) => (value === command ? value : null));
  f.set({ codex: { command: [command, script] } });
  const host = createProviderInstallationHost(f.config as never, f.find, destination, runVersion);
  expect(await host.inspect?.("codex")).toEqual({ installedVersion: "0.100.0", source: "managed" });
  expect(await host.configuration("codex")).toBeTruthy();
  f.set({ codex: { command: [path.join(process.cwd(), "custom", "codex")] } });
  expect(await host.inspect?.("codex")).toEqual({ installedVersion: null, source: "custom" });
  await expect(host.configuration("codex")).rejects.toThrow("PROVIDER_INSTALL_CUSTOM_COMMAND");
  expect(runVersion).toHaveBeenCalledOnce();
  await rm(destination, { recursive: true, force: true });
});

test("a pre-marker managed CLI is recognized only with its exact locked package bin and runtime", async () => {
  const f = fixture();
  const destination = await mkdtemp(path.join(tmpdir(), "provider-tools-"));
  const root = path.join(destination, "codex-abcdef");
  const runtime = path.join(
    root,
    ".lyre",
    "runtime",
    process.platform === "win32" ? "node.exe" : "bin/node",
  );
  const packageRoot = path.join(root, ".lyre", "tools", "node_modules", "@openai", "codex");
  const bin = path.join(packageRoot, "codex.js");
  await mkdir(path.dirname(runtime), { recursive: true });
  await mkdir(packageRoot, { recursive: true });
  await writeFile(runtime, "");
  await writeFile(bin, "");
  await writeFile(
    path.join(packageRoot, "package.json"),
    JSON.stringify({ name: "@openai/codex", version: "0.100.0", bin: { codex: "codex.js" } }),
  );
  await writeFile(
    path.join(root, ".lyre", "tools", "package-lock.json"),
    JSON.stringify({
      packages: {
        "": { dependencies: { "@openai/codex": "0.100.0" } },
        "node_modules/@openai/codex": { version: "0.100.0" },
      },
    }),
  );
  const command = [runtime, bin];
  f.find.mockImplementation(async (value: string) => (value === runtime ? value : null));
  f.set({ codex: { command } });
  const runVersion = vi.fn(async () => ({ stdout: "codex-cli 0.100.0", stderr: "" }));
  const host = createProviderInstallationHost(f.config as never, f.find, destination, runVersion);
  expect(await host.inspect?.("codex")).toEqual({ installedVersion: "0.100.0", source: "managed" });
  f.set({ codex: { command: [runtime, path.join(root, "other.js")] } });
  expect(await host.inspect?.("codex")).toEqual({ installedVersion: null, source: "custom" });
  await rm(destination, { recursive: true, force: true });
});

test("an inspection whose PATH search never finishes still answers within its deadline", async () => {
  vi.useFakeTimers();
  try {
    const config = {
      get: () => ({ providers: { codex: { enabled: true } } }),
      patch: vi.fn(),
    };
    // A machine with many PATH entries probes candidates one at a time, so this is what
    // a slow search looks like from the status poll: a promise that never settles.
    const find = vi.fn(() => new Promise<string | null>(() => {}));
    const host = createProviderInstallationHost(config as never, find as never);

    const inspection = host.inspect!("codex");
    await vi.advanceTimersByTimeAsync(8_000);
    await expect(inspection).resolves.toEqual({ installedVersion: null, source: "system" });
    expect(find).toHaveBeenCalledWith("codex");
  } finally {
    vi.useRealTimers();
  }
});

test.each([
  ["@mariozechner/pi-coding-agent", "0.73.1", "dist/cli.js"],
  ["@earendil-works/pi-coding-agent", "1.3.0", "dist/bundle/cli.js"],
])(
  "pre-receipt Pi %s remains updateable only with the exact locked identity, runtime and bin",
  async (packageName, version, entry) => {
    const destination = await mkdtemp(path.join(tmpdir(), "provider-tools-"));
    try {
      const root = path.join(destination, "pi-abcdef");
      const tools = path.join(root, ".lyre", "tools");
      const runtime = path.join(
        root,
        ".lyre/runtime",
        process.platform === "win32" ? "node.exe" : "bin/node",
      );
      const packageRoot = path.join(tools, "node_modules", packageName);
      const bin = path.join(packageRoot, entry);
      await mkdir(path.dirname(runtime), { recursive: true });
      await mkdir(path.dirname(bin), { recursive: true });
      await writeFile(runtime, "");
      await writeFile(bin, "");
      const pkg = { name: packageName, version, bin: { pi: entry } };
      await writeFile(path.join(packageRoot, "package.json"), JSON.stringify(pkg));
      await writeFile(
        path.join(tools, "package-lock.json"),
        JSON.stringify({
          packages: {
            "": { dependencies: { [packageName]: version } },
            [`node_modules/${packageName}`]: { version },
          },
        }),
      );
      const command = [runtime, bin];
      const config = {
        get: () => ({ providers: { pi: { enabled: true, command, env: { KEEP: "yes" } } } }),
        patch: vi.fn(),
      };
      const probe = vi.fn(async () => ({ stdout: version, stderr: "" }));
      const host = createProviderInstallationHost(
        config as never,
        async () => runtime,
        destination,
        probe,
      );
      expect(await host.inspect!("pi")).toEqual({ source: "managed", installedVersion: version });
      expect(JSON.parse(await host.configuration("pi"))).toMatchObject({
        enabled: true,
        command,
        env: { KEEP: "yes" },
      });
      await writeFile(
        path.join(packageRoot, "package.json"),
        JSON.stringify({ ...pkg, name: "@unreviewed/pi-coding-agent" }),
      );
      expect(await host.inspect!("pi")).toEqual({ source: "custom", installedVersion: null });
      await expect(host.configuration("pi")).rejects.toThrow("PROVIDER_INSTALL_CUSTOM_COMMAND");
      expect(probe).toHaveBeenCalledOnce();
    } finally {
      await rm(destination, { recursive: true, force: true });
    }
  },
);

test.each([
  ["no receipt", undefined, null],
  ["old receipt", null, null],
  ["stale", 0, 0],
  ["current", 1, 1],
  ["newer", 2, 2],
  ["invalid", "1", null],
  ["negative", -1, null],
  ["fractional", 1.5, null],
  ["unsafe", Number.MAX_SAFE_INTEGER + 1, null],
] as const)(
  "OMP %s reports revision only after exact managed-install recognition",
  async (_label, revision, expectedRevision) => {
    const destination = await mkdtemp(path.join(tmpdir(), "provider-tools-"));
    try {
      const root = path.join(destination, "omp-abcdef");
      const tools = path.join(root, ".lyre/tools");
      const runtime = path.join(tools, "node_modules/bun/bin/bun.exe");
      const packageRoot = path.join(tools, "node_modules/@oh-my-pi/pi-coding-agent");
      const bin = path.join(packageRoot, "dist/cli.js");
      await mkdir(path.dirname(runtime), { recursive: true });
      await mkdir(path.dirname(bin), { recursive: true });
      await writeFile(runtime, "");
      await writeFile(bin, "");
      await writeFile(
        path.join(packageRoot, "package.json"),
        JSON.stringify({
          name: "@oh-my-pi/pi-coding-agent",
          version: "18.1.19",
          bin: { omp: "dist/cli.js" },
        }),
      );
      await writeFile(
        path.join(tools, "package-lock.json"),
        JSON.stringify({
          packages: {
            "": { dependencies: { "@oh-my-pi/pi-coding-agent": "18.1.19", bun: "1.3.14" } },
            "node_modules/@oh-my-pi/pi-coding-agent": { version: "18.1.19" },
          },
        }),
      );
      const command = [runtime, bin];
      const record = {
        providerId: "omp",
        version: "18.1.19",
        command,
        ...(revision !== null ? { installationRevision: revision } : {}),
      };
      if (revision !== undefined) {
        await writeFile(path.join(root, "managed-provider.json"), JSON.stringify(record));
      }
      const config = {
        get: () => ({ providers: { omp: { enabled: true, command } } }),
        patch: vi.fn(),
      };
      const probe = vi.fn(async () => ({ stdout: "18.1.19", stderr: "" }));
      const host = createProviderInstallationHost(
        config as never,
        async () => runtime,
        destination,
        probe,
      );
      expect(await host.inspect!("omp")).toEqual({
        source: "managed",
        installedVersion: "18.1.19",
        installedRevision: expectedRevision,
      });
      await expect(host.configuration("omp")).resolves.toBeTruthy();
      if (revision === 1) {
        await writeFile(
          path.join(root, "managed-provider.json"),
          JSON.stringify({ ...record, version: "18.1.18" }),
        );
        expect(await host.inspect!("omp")).toEqual({
          source: "managed",
          installedVersion: "18.1.19",
          installedRevision: null,
        });
      }
      await writeFile(
        path.join(root, "managed-provider.json"),
        JSON.stringify({ ...record, providerId: "pi" }),
      );
      expect(await host.inspect!("omp")).toEqual({ source: "custom", installedVersion: null });
      await expect(host.configuration("omp")).rejects.toThrow("PROVIDER_INSTALL_CUSTOM_COMMAND");
      expect(probe).toHaveBeenCalledTimes(revision === 1 ? 2 : 1);
    } finally {
      await rm(destination, { recursive: true, force: true });
    }
  },
);

test("rollback restores a prior override only while the activated value is unchanged", async () => {
  let providers: Record<string, Record<string, unknown>> = {
    codex: { enabled: true, env: { KEEP: "yes" } },
  };
  const config = {
    get: () => ({ providers }),
    patch: vi.fn(
      (patch: {
        providers?: Record<string, Record<string, unknown>>;
        removeProviders?: string[];
      }) => {
        for (const id of patch.removeProviders ?? []) delete providers[id];
        for (const [id, value] of Object.entries(patch.providers ?? {}))
          providers[id] = { ...providers[id], ...value };
      },
    ),
    restoreProviderIf: vi.fn((provider: string, activated: string, previous: string) => {
      if (JSON.stringify(providers[provider] ?? null) !== activated) return false;
      const prior = JSON.parse(previous) as Record<string, unknown> | null;
      if (prior === null) delete providers[provider];
      else providers[provider] = prior;
      return true;
    }),
  };
  const host = createProviderInstallationHost(config as never);
  const before = await host.configuration("codex");
  await host.activate("codex", before, ["/managed/node", "/managed/codex.js"], "/managed");
  providers.codex!.enabled = false;
  expect(await host.rollback?.("codex", before)).toBe(false);
  expect(config.patch).toHaveBeenCalledTimes(1);
  providers.codex!.enabled = true;
  expect(await host.rollback?.("codex", before)).toBe(true);
  expect(providers.codex).toEqual({ enabled: true, env: { KEEP: "yes" } });
  expect(config.patch).toHaveBeenCalledTimes(1);
  expect(config.restoreProviderIf).toHaveBeenCalledOnce();
});
