import { cp, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, vi } from "vitest";
import { createPaseoApi } from "@getpaseo/client";
import { DaemonClient } from "../test-utils/daemon-client.js";
import { createTestPaseoDaemon } from "../test-utils/paseo-daemon.js";

// First-party plugins declare `requirements.paseo` against the shipped runtime line (server package version).
const FIRST_PARTY_FOUNDATION_VERSION = "0.11.2";
import { PluginService } from "./index.js";
import { boardSchema } from "../../../../../extensions/amble-teams/shared/actions.js";

// Release qualification can exercise the extracted ZIP; ordinary CI uses source.
const pluginSource = process.env.LYRE_TEAMS_TEST_SOURCE
  ? path.resolve(process.env.LYRE_TEAMS_TEST_SOURCE)
  : fileURLToPath(new URL("../../../../../extensions/amble-teams/", import.meta.url));

test("Teams rejects old hosts and same-version old clients while supporting current v0.1.6 owner records", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-teams-integration-"));
  const workspaceDirectory = path.join(root, "workspace");
  const pluginDirectory = path.join(root, "teams-download");
  await cp(pluginSource, pluginDirectory, { recursive: true });
  await mkdir(workspaceDirectory);
  const oldHost = await createTestPaseoDaemon({ daemonVersion: "0.1.6", pluginsEnabled: false });
  const oldClient = new DaemonClient({
    url: `ws://127.0.0.1:${oldHost.port}/ws`,
    appVersion: "0.1.6",
  });
  // A same-product-version older host has no injected extension storage contract.
  const oldCapabilities = vi
    .spyOn(PluginService.prototype, "extensionCapabilities")
    .mockReturnValue([]);
  try {
    await oldClient.connect();
    await expect(oldClient.installDirectoryPlugin(pluginDirectory)).rejects.toThrow(
      "PLUGIN_CAPABILITY_UNAVAILABLE",
    );
    expect(await oldClient.getPluginCatalog()).toEqual([]);
    expect(await oldClient.listPlugins()).toEqual([]);
  } finally {
    oldCapabilities.mockRestore();
    await oldClient.close();
    await oldHost.close();
  }
  const host = await createTestPaseoDaemon({
    daemonVersion: "0.1.6",
    foundationVersion: FIRST_PARTY_FOUNDATION_VERSION,
    pluginsEnabled: true,
  });
  const client = new DaemonClient({
    url: `ws://127.0.0.1:${host.port}/ws`,
    appVersion: "0.1.6",
    capabilities: { teams_people_v1: true },
  });
  const legacy = new DaemonClient({
    url: `ws://127.0.0.1:${host.port}/ws`,
    appVersion: "0.1.6",
    capabilities: { plugin_requirement_capabilities: false },
  });
  const agentTeamsOnly = new DaemonClient({
    url: `ws://127.0.0.1:${host.port}/ws`,
    appVersion: "0.1.6",
    capabilities: { plugin_requirement_capabilities: true, teams_people_v1: false },
  });
  try {
    await client.connect();
    await legacy.connect();
    await agentTeamsOnly.connect();
    await expect(client.installDirectoryPlugin(pluginDirectory)).resolves.toMatchObject({
      id: "amble-teams",
      status: "running",
    });
    const created = await client.createWorkspace({
      source: { kind: "directory", path: workspaceDirectory },
    });
    expect(created.workspace).not.toBeNull();
    const workspaceId = created.workspace!.id;
    const board = boardSchema.parse(
      await client.invokePluginRpc("amble-teams", "teams.read", { workspaceId }),
    );
    const changed = boardSchema.parse(
      await client.invokePluginRpc("amble-teams", "teams.change", {
        workspaceId,
        revision: board.revision,
        command: { kind: "configure", name: "Release team", paused: true, maxWorkers: 2 },
      }),
    );
    expect(changed.name).toBe("Release team");
    expect(changed.paused).toBe(true);
    const api = createPaseoApi(client);
    const agent = await api.workspaces
      .ref(workspaceId)
      .agents.create({ config: { provider: "claude/test-model" }, title: "Teams test worker" });
    let current = changed;
    const change = async (command: unknown) => {
      current = boardSchema.parse(
        await client.invokePluginRpc("amble-teams", "teams.change", {
          workspaceId,
          revision: current.revision,
          command,
        }),
      );
    };
    await change({ kind: "configure", name: "Release team", paused: false, maxWorkers: 2 });
    await change({
      kind: "addMember",
      name: "Worker",
      role: "Test",
      agentId: agent.id,
      parentId: null,
    });
    await change({
      kind: "addTask",
      title: "Test assignment",
      description: "Report a short result",
      memberId: current.members[0].id,
      dependencies: [],
      criteria: ["Reviewed output"],
    });
    await change({ kind: "start", taskId: current.tasks[0].id });
    await expect
      .poll(
        async () => {
          current = boardSchema.parse(
            await client.invokePluginRpc("amble-teams", "teams.read", { workspaceId }),
          );
          return current.tasks[0].status;
        },
        { timeout: 10000 },
      )
      .toBe("review");
    expect(current.tasks[0].delivery).toBe("observed");
    expect(current.tasks[0].criteria[0].status).toBe("not-checked");
    await change({ kind: "accept", taskId: current.tasks[0].id });
    expect(current.tasks[0].status).toBe("accepted");
    await api.dispose();
    expect((await client.getPluginCatalog()).map((entry) => entry.id)).toContain("amble-teams");
    expect(await legacy.getPluginCatalog()).toEqual([]);
    expect(await agentTeamsOnly.getPluginCatalog()).toEqual([]);
    await expect(
      agentTeamsOnly.invokePluginRpc("amble-teams", "teams.read", { workspaceId }),
    ).rejects.toThrow("PLUGIN_CLIENT_INCOMPATIBLE");
    await expect(
      legacy.invokePluginRpc("amble-teams", "teams.read", { workspaceId }),
    ).rejects.toThrow("PLUGIN_CLIENT_INCOMPATIBLE");
    await client.reloadPlugin("amble-teams");
    expect(
      boardSchema.parse(await client.invokePluginRpc("amble-teams", "teams.read", { workspaceId }))
        .name,
    ).toBe("Release team");
    await client.removePlugin("amble-teams");
    expect(await readdir(path.join(host.paseoHome, "plugin-data", "amble-teams"))).toHaveLength(1);
    expect((await client.fetchWorkspaces()).entries.map((value) => value.id)).toContain(
      workspaceId,
    );
  } finally {
    await legacy.close();
    await agentTeamsOnly.close();
    await client.close();
    await host.close();
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}, 90_000);
