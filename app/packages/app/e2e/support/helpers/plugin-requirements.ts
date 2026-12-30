// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { spawnTsx, stopOwnedChild, stopOwnedListeningProcess } from "./spawn-node";
import { removeOwnedTempDirectory } from "./owned-temp";
import { expect, test as base, type Page } from "../fixtures";
import { connectDaemonClient } from "./daemon-client-loader";
import { addConnectedHostAndReload } from "./hosts";
import { gotoAppShell, openSettings } from "./app";
import { openHostSection, selectSettingsHost } from "./settings";
import { approveClientPluginsInUi } from "./plugin-execution-approval";
import { pluginRequirements } from "./plugin-fixture";
import {
  backToPlugins,
  expectPluginFailed,
  expectPluginHealthy,
  openPluginPage,
  selectInstalledTab,
  selectPluginPageAction,
} from "./plugin-gallery";

const PLUGIN_ID = "requirements-example";

export const test = base.extend<{
  requirementHost: { serverId: string; port: number; directory: string; client: DaemonClient };
}>({
  // The daemon compiles from source on a loaded runner, so it needs more than the test's budget.
  requirementHost: [
    async ({ e2eWorker }, provide) => {
      void e2eWorker;
      const directory = await mkdtemp(path.join(tmpdir(), "paseo-plugin-requirement-ui-"));
      await writeRequirements(directory, "^99.0.0");
      await writeFile(
        path.join(directory, "index.client.ts"),
        `export default function(client) {
      return () => {};
    }`,
      );
      const daemon = spawnTsx(
        path.resolve(__dirname, "../../../../server/src/server/test-utils/versioned-daemon.ts"),
        ["99.0.0"],
        { stdio: ["ignore", "pipe", "pipe", "ipc"] },
      );
      const ready = Promise.withResolvers<{ port: number; serverId: string }>();
      const timeout = setTimeout(
        () => ready.reject(new Error(`Versioned daemon startup timed out: ${output}`)),
        90_000,
      );
      let output = "";
      daemon.stdout?.on("data", (data) => {
        output += data;
      });
      daemon.stderr?.on("data", (data) => {
        output += data;
      });
      daemon.once("error", ready.reject);
      daemon.once("exit", () => ready.reject(new Error(`Versioned daemon exited: ${output}`)));
      daemon.once("message", (message) => {
        if (
          typeof message !== "object" ||
          message === null ||
          !("port" in message) ||
          typeof message.port !== "number" ||
          !("serverId" in message) ||
          typeof message.serverId !== "string"
        ) {
          ready.reject(new Error("Invalid versioned daemon startup message"));
          return;
        }
        ready.resolve({ port: message.port, serverId: message.serverId });
      });
      let ownedPort: number | null = null;
      try {
        const host = await ready.promise;
        if (!Number.isInteger(host.port) || host.port < 1 || host.port > 65_535) {
          throw new Error(`Versioned daemon announced an invalid port: ${host.port}`);
        }
        ownedPort = host.port;
        clearTimeout(timeout);
        const client = await connectDaemonClient<DaemonClient>({
          port: host.port,
          clientIdPrefix: "requirements",
        });
        try {
          await client.installDirectoryPlugin(directory);
          await provide({ ...host, directory, client });
        } finally {
          await client.close();
        }
      } finally {
        clearTimeout(timeout);
        if (ownedPort === null) await stopOwnedChild(daemon);
        else await stopOwnedListeningProcess(daemon, ownedPort);
        await removeOwnedTempDirectory(directory, "paseo-plugin-requirement-ui-");
      }
    },
    { timeout: 150_000 },
  ],
});

async function writeRequirements(directory: string, paseo: string) {
  await writeFile(
    path.join(directory, "paseo-plugin.json"),
    JSON.stringify({ id: PLUGIN_ID, requirements: { paseo } }),
  );
}

export async function openRequirementHost(page: Page, host: { serverId: string; port: number }) {
  await gotoAppShell(page);
  await addConnectedHostAndReload(page, { ...host, label: "Plugin requirements" });
  await openSettings(page);
  await selectSettingsHost(page, host.serverId);
  await openHostSection(page, host.serverId, "plugins");
  await selectInstalledTab(page);
}

export async function expectAppMismatch(page: Page) {
  await expectPluginFailed(page, PLUGIN_ID);
  await expect(
    page.getByText(/Plugin "requirements-example" requires runtime \^99\.0\.0\. Your app is/),
  ).toBeVisible();
}

export async function correctRequirementAndReload(
  page: Page,
  directory: string,
  options?: { approvePrompt?: boolean },
) {
  await writeRequirements(directory, pluginRequirements.paseo);
  await reloadRequirementsPlugin(page);
  if (options?.approvePrompt) {
    await approveClientPluginsInUi(page, [PLUGIN_ID]);
  }
  await backToPlugins(page, PLUGIN_ID);
  await expectPluginHealthy(page, PLUGIN_ID);
  await expect(page.getByText(/Your app is/)).toHaveCount(0);
}

export async function rejectDaemonMismatch(page: Page, directory: string) {
  await writeRequirements(directory, ">=100.0.0");
  await reloadRequirementsPlugin(page);
  await backToPlugins(page, PLUGIN_ID);
  await expectPluginFailed(page, PLUGIN_ID);
  await expect(page.getByText(/Your daemon is 99.0.0/).first()).toBeVisible();
}

/** Reload lives on the plugin's page. */
async function reloadRequirementsPlugin(page: Page) {
  await openPluginPage(page, PLUGIN_ID);
  await selectPluginPageAction(page, PLUGIN_ID, "Reload");
}
