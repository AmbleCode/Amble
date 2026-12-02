import * as assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import * as vscode from "vscode";
import type { AmbleExtensionApi, SharedConnectionInfo } from "./connection-api";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(label: string, predicate: () => boolean, timeout = 30_000) {
  const deadline = Date.now() + timeout;
  while (!predicate()) {
    assert.ok(Date.now() < deadline, `${label}: timed out`);
    await sleep(100);
  }
}

/** Test driver only: swaps one property of the installed extension's own API object. */
function patch(target: object, key: string, value: unknown): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  assert.ok(key in target, `Existing API ${key}`);
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: descriptor?.enumerable ?? false,
    writable: true,
    value,
  });
  return () => {
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else Reflect.deleteProperty(target, key);
  };
}

/**
 * Real isolated VS Code with both exact VSIX files installed (Studio first). It observes the
 * installed extensions and records what happened; it never fabricates an activation or a
 * connection. The driver script turns this observation into the pair receipt.
 */
export async function runPair(): Promise<void> {
  assert.equal(
    (process.env.AMBLE_VSCODE_INSTALLED_TEST ?? process.env.LYRE_VSCODE_INSTALLED_TEST),
    "true",
    "Pair acceptance requires installed VSIX files",
  );
  const observation = (process.env.AMBLE_VSCODE_PAIR_OBSERVATION ?? process.env.LYRE_VSCODE_PAIR_OBSERVATION);
  assert.ok(observation && !existsSync(observation), "A fresh observation path is required");
  const studio = vscode.extensions.getExtension("lyrestudio.amble-studio");
  const agents = vscode.extensions.getExtension("lyrestudio.amble-agents");
  assert.ok(studio && agents, "Both approved extensions are installed");
  const checks: string[] = [];

  for (const extension of [studio, agents]) {
    assert.ok(
      extension.extensionPath.includes("installed-") &&
        extension.extensionPath.includes("extensions"),
      `${extension.id} comes from the isolated installed VSIX, not source`,
    );
    assert.equal(extension.isActive, false, `${extension.id} starts inactive in a fresh profile`);
  }
  assert.deepEqual(agents.packageJSON.extensionDependencies, ["lyrestudio.amble-studio"]);
  checks.push("pair-installed-exact");

  await agents.activate();
  assert.equal(agents.isActive, true, "Amble Agents activates");
  assert.equal(studio.isActive, true, "Activating Agents activated its Studio dependency first");
  checks.push("dependency-activation");

  const api = studio.exports as AmbleExtensionApi | undefined;
  assert.ok(
    api?.version === 1 && typeof api.connection?.current === "function",
    "Studio exposes the public connection API",
  );
  // Agents registers its commands only after its own compatibility check accepted this API.
  const commands = new Set(await vscode.commands.getCommands(true));
  for (const extension of [studio, agents]) {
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
        commands.has(`workbench.view.extension.${id}`),
        `${id} is registered in its declared destination`,
      );
    }
  }
  checks.push("declared-view-containers-registered");
  const contributed = (
    (agents.packageJSON.contributes?.commands ?? []) as Array<{ command: string }>
  ).map(({ command }) => command);
  for (const id of ["lyre.agents.connect", "lyre.agents.disconnect"])
    assert.ok(contributed.includes(id), `${id} is contributed`);
  for (const id of contributed)
    assert.ok(commands.has(id), `${id} registered, so Agents accepted the installed Studio API`);
  checks.push("agents-accepted-studio-api");

  assert.equal(api.connection.current().selected, false, "A fresh profile has no selected host");
  await vscode.commands.executeCommand("lyre.agents.disconnect");
  assert.equal(api.connection.current().selected, false, "Agents adds no second selection");
  checks.push("shared-connection-offline");

  // Optional: the same explicit scratch host the Studio conversation fixture uses.
  let hostBacked = false;
  const home = (process.env.AMBLE_VSCODE_CONNECTED_HOME ?? process.env.LYRE_VSCODE_CONNECTED_HOME);
  if (home) {
    assert.ok(existsSync(join(home, ".amble-vscode-test")), "Explicit scratch host required");
    const studioApi = createRequire(join(studio.extensionPath, "package.json"))(
      "vscode",
    ) as typeof vscode;
    const restores = [
      patch(studioApi.window, "showQuickPick", async (items: readonly vscode.QuickPickItem[]) => {
        const local = items.find((item) => item.label === "This computer");
        assert.ok(local, "Only the local fixture connection picker is automated");
        return local;
      }),
      patch(studioApi.window, "showOpenDialog", async () => [studioApi.Uri.file(home)]),
    ];
    const seen: SharedConnectionInfo[] = [];
    const stop = api.connection.subscribe((info) => seen.push(info));
    const session = api.createAgentSession();
    try {
      await vscode.commands.executeCommand("lyre.agents.connect");
      await until(
        "Agents selection reaches the shared connection",
        () => api.connection.current().selected,
      );
      assert.match(api.connection.current().scopeKey ?? "", /^[a-f0-9]{64}$/);
      assert.ok(
        seen.some((info) => info.selected),
        "A second subscriber saw the selection",
      );
      await until(
        "The Agents presentation follows the shared connection",
        () => String(session.snapshot().connection) === "online",
        60_000,
      );
      await vscode.commands.executeCommand("lyre.agents.disconnect");
      await until(
        "Agents disconnect clears the shared selection",
        () => !api.connection.current().selected,
      );
      await until(
        "The Agents presentation follows the disconnect",
        () => String(session.snapshot().connection) === "offline",
      );
      hostBacked = true;
    } finally {
      stop();
      await session.dispose();
      for (let index = restores.length - 1; index >= 0; index--) restores[index]();
      try {
        api.connection.disconnect();
      } catch {
        /* Best-effort cleanup of the scratch selection. */
      }
    }
  }

  writeFileSync(
    observation,
    JSON.stringify({
      passed: true,
      extensions: [studio, agents].map((extension) => ({
        identity: `${extension.packageJSON.publisher}.${extension.packageJSON.name}`,
        version: String(extension.packageJSON.version),
      })),
      checks,
      hostBackedSharedConnection: hostBacked,
    }) + "\n",
    { flag: "wx" },
  );
  console.log(
    `AMBLE_VSCODE_PAIR_PASS: installed Studio and Agents VSIX files, dependency activation, shared connection ${hostBacked ? "with a real scratch host" : "offline only"}`,
  );
}
