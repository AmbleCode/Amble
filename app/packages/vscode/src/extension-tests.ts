import * as assert from "node:assert/strict";
import * as vscode from "vscode";
import { createRequire } from "node:module";
import { join } from "node:path";
import { installConnectedFixture } from "./extension-connected-tests";
import { runPair } from "./extension-pair-tests";
import { installStudioFixture } from "./extension-studio-tests";

/** Real isolated activation, optionally followed by an explicitly selected scratch-host test. */
export async function run(): Promise<void> {
  // Both exact VSIX files are installed together: the pair run replaces the Studio-only checks.
  if ((process.env.AMBLE_VSCODE_PAIR_TEST ?? process.env.LYRE_VSCODE_PAIR_TEST) === "true")
    return runPair();
  const previousWebSocket = globalThis.WebSocket;
  const fixtureHome =
    process.env.AMBLE_VSCODE_CONNECTED_HOME ?? process.env.LYRE_VSCODE_CONNECTED_HOME;
  const extension = vscode.extensions.getExtension("lyrestudio.amble-studio");
  assert.ok(extension, "Development extension is discovered");
  if (fixtureHome)
    assert.equal(extension.isActive, false, "Connected test requires a fresh profile");
  const installedApi = createRequire(join(extension.extensionPath, "package.json"))(
    "vscode",
  ) as typeof vscode;
  const connected = fixtureHome ? installConnectedFixture(fixtureHome, installedApi) : undefined;
  const studio = installStudioFixture(installedApi);
  if (
    (process.env.AMBLE_VSCODE_INSTALLED_TEST ?? process.env.LYRE_VSCODE_INSTALLED_TEST) === "true"
  ) {
    assert.ok(
      extension.extensionPath.includes("installed-"),
      "Candidate comes from the isolated installed VSIX",
    );
    assert.ok(
      extension.extensionPath.includes("extensions"),
      "Candidate is installed, not loaded from source",
    );
  }
  await extension.activate();
  assert.equal(extension.isActive, true);
  assert.equal(
    globalThis.WebSocket,
    previousWebSocket,
    "The companion does not mutate another extension's runtime",
  );
  const commands = await vscode.commands.getCommands(true);
  const containers = Object.values(
    extension.packageJSON.contributes.viewsContainers,
  ).flat() as Array<{ id: string }>;
  for (const { id } of containers) {
    assert.match(
      id,
      /^[a-zA-Z0-9_-]+$/,
      "View container IDs satisfy the installed VS Code contract",
    );
    assert.ok(
      commands.includes(`workbench.view.extension.${id}`),
      `${id} is registered in its declared destination`,
    );
  }
  for (const command of [
    "lyre.connect",
    "lyre.disconnect",
    "lyre.refresh",
    "lyre.open",
    "lyre.openStudio",
    "lyre.connectStudio",
    "lyre.disconnectStudio",
    "lyre.reloadStudio",
    "lyre.startLocalHost",
    "lyre.localHostStatus",
    "lyre.stopLocalHost",
  ])
    assert.ok(commands.includes(command), `${command} registered`);
  await vscode.commands.executeCommand("lyre.open");
  await vscode.commands.executeCommand("lyre.refresh");
  await vscode.commands.executeCommand("lyre.disconnect");
  console.log(
    `AMBLE_VSCODE_ACTIVATION_PASS: ${(process.env.AMBLE_VSCODE_INSTALLED_TEST ?? process.env.LYRE_VSCODE_INSTALLED_TEST) === "true" ? "installed VSIX" : "development source"}, real extension host, commands and offline view`,
  );
  try {
    await studio.run();
    await connected?.run();
  } finally {
    studio.restore();
    await vscode.commands.executeCommand("lyre.disconnect");
    connected?.restore();
  }
}
