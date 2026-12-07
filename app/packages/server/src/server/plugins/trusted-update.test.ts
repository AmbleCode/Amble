import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import pino from "pino";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { PluginUpdatePreview, PluginUpdateResult } from "@getpaseo/protocol/messages";
import { DaemonConfigStore } from "../daemon-config-store.js";
import { PluginService } from "./index.js";

const homes: string[] = [];
afterEach(async () => {
  await Promise.all(homes.splice(0).map((home) => rm(home, { recursive: true, force: true })));
});

type Sources = Record<
  string,
  { source: "directory"; path: string; enabled?: boolean; trusted?: boolean }
>;

async function service(plugins: Sources) {
  const home = await mkdtemp(path.join(tmpdir(), "amble-trusted-update-"));
  homes.push(home);
  const store = new DaemonConfigStore(home, {
    mcp: { injectIntoAgents: true },
    browserTools: { enabled: false },
    providers: {},
    metadataGeneration: { providers: [] },
    autoArchiveAfterMerge: false,
    enableTerminalAgentHooks: false,
    appendSystemPrompt: "",
    pluginsEnabled: true,
    plugins,
  });
  return new PluginService(pino({ level: "silent" }), store, "0.4.0", {});
}

const registry = { url: "https://registry.example", id: "owner/example" };
function pending(id: string, version: string, registryBacked = true): PluginUpdatePreview {
  const identity = {
    kind: "npm" as const,
    packageName: id,
    pluginPath: ".",
    ...(registryBacked ? { registry } : {}),
  };
  const target = {
    kind: "npm" as const,
    version,
    resolved: `https://registry.example/${id}-${version}.tgz`,
    integrity: "sha512-abc",
  };
  return {
    id,
    outcome: "update",
    current: { identity, currentRevision: "1.0.0" },
    target,
    links: [],
    proposal: {
      id,
      expected: { identity, installationRoot: "/root", revision: "1.0.0" },
      target,
    },
  } as PluginUpdatePreview;
}

describe("trusted plugin updates", () => {
  test("applies the reviewed pin only for trusted, enabled, registry-backed plugins", async () => {
    const svc = await service({
      trusted: { source: "directory", path: "/p/trusted", trusted: true },
      untrusted: { source: "directory", path: "/p/untrusted" },
      off: { source: "directory", path: "/p/off", trusted: true, enabled: false },
      explicit: { source: "directory", path: "/p/explicit", trusted: true },
    });
    const preview = vi
      .spyOn(svc, "previewUpdates")
      .mockImplementation(async ({ pluginId }) => [
        pending(pluginId ?? "", "2.0.0", pluginId !== "explicit"),
      ]);
    const apply = vi
      .spyOn(svc, "applyUpdates")
      .mockResolvedValue([{ id: "trusted", outcome: "updated" } as PluginUpdateResult]);

    await svc.applyTrustedUpdates();

    expect(preview.mock.calls.map(([input]) => input.pluginId).sort()).toEqual([
      "explicit",
      "trusted",
    ]);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0]?.[0].map((proposal) => proposal.id)).toEqual(["trusted"]);
  });

  test("does nothing when no plugin is trusted or nothing is pending", async () => {
    const svc = await service({ plain: { source: "directory", path: "/p/plain" } });
    const apply = vi.spyOn(svc, "applyUpdates");
    expect(await svc.applyTrustedUpdates()).toEqual([]);
    expect(apply).not.toHaveBeenCalled();

    const trusted = await service({ a: { source: "directory", path: "/p/a", trusted: true } });
    vi.spyOn(trusted, "previewUpdates").mockResolvedValue([
      { id: "a", outcome: "current", links: [] } as PluginUpdatePreview,
    ]);
    const applyTrusted = vi.spyOn(trusted, "applyUpdates");
    expect(await trusted.applyTrustedUpdates()).toEqual([]);
    expect(applyTrusted).not.toHaveBeenCalled();
  });

  test("a failed target stays held until the reviewed pin moves", async () => {
    const svc = await service({ a: { source: "directory", path: "/p/a", trusted: true } });
    let version = "2.0.0";
    vi.spyOn(svc, "previewUpdates").mockImplementation(async () => [pending("a", version)]);
    const apply = vi
      .spyOn(svc, "applyUpdates")
      .mockResolvedValue([{ id: "a", outcome: "error", error: "boom" }]);

    await svc.applyTrustedUpdates();
    await svc.applyTrustedUpdates();
    expect(apply).toHaveBeenCalledTimes(1);

    version = "2.1.0";
    await svc.applyTrustedUpdates();
    expect(apply).toHaveBeenCalledTimes(2);
  });

  test("the owner's toggle is stored on the plugin and reported in its list item", async () => {
    const svc = await service({ a: { source: "directory", path: "/p/a" } });
    expect((await svc.setPluginTrusted("a", true)).trusted).toBe(true);
    expect((await svc.setPluginTrusted("a", false)).trusted).toBeUndefined();
    await expect(svc.setPluginTrusted("missing", true)).rejects.toThrow(/not configured/);
  });
});
