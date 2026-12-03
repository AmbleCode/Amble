import * as assert from "node:assert/strict";
import type * as vscode from "vscode";
import { existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";

/** Opt-in engineering fixture: native prompts select only this run's marked scratch host. */
export function installStudioLocalFixture(api: typeof vscode) {
  const home =
    process.env.AMBLE_VSCODE_STUDIO_TEST_HOME ?? process.env.LYRE_VSCODE_STUDIO_TEST_HOME;
  if (!home) return undefined;
  const directory =
    process.env.AMBLE_VSCODE_UI_EVIDENCE_DIRECTORY ?? process.env.LYRE_VSCODE_UI_EVIDENCE_DIRECTORY;
  assert.ok(directory);
  assert.equal(
    process.env.AMBLE_VSCODE_INSTALLED_TEST ?? process.env.LYRE_VSCODE_INSTALLED_TEST,
    "true",
  );
  assert.equal(realpathSync(home), realpathSync(join(directory, "host-home")));
  const marker = JSON.parse(readFileSync(join(home, ".amble-vscode-test.json"), "utf8"));
  assert.equal(
    marker.runId,
    process.env.AMBLE_VSCODE_TEST_RUN_ID ?? process.env.LYRE_VSCODE_TEST_RUN_ID,
  );
  assert.equal(
    marker.artifactSha256,
    process.env.AMBLE_VSCODE_TEST_ARTIFACT_SHA256 ?? process.env.LYRE_VSCODE_TEST_ARTIFACT_SHA256,
  );
  assert.equal(marker.home, resolve(home));
  const originals = new Map<string, PropertyDescriptor>();
  const errors: string[] = [];
  const information: string[] = [];
  function replace(name: string, value: unknown) {
    const original = Object.getOwnPropertyDescriptor(api.window, name);
    assert.ok(original);
    originals.set(name, original);
    Object.defineProperty(api.window, name, { ...original, value });
  }
  replace("showQuickPick", async (items: unknown) => {
    assert.ok(Array.isArray(items), "Only the native Studio host choices are selected");
    const choice =
      items.find((item) => item.id === "action:add") ?? items.find((item) => item.id === "local");
    assert.ok(choice, "Unexpected native chooser");
    return choice;
  });
  replace("showOpenDialog", async (options: vscode.OpenDialogOptions) => {
    assert.equal(options.canSelectFiles, false);
    assert.equal(options.canSelectFolders, true);
    assert.ok(options.title?.startsWith("Select"));
    return [api.Uri.file(home)];
  });
  if (
    (process.env.AMBLE_VSCODE_STUDIO_SAVE_TEST ?? process.env.LYRE_VSCODE_STUDIO_SAVE_TEST) ===
    "true"
  ) {
    const destination = join(directory, "native-download", "README.md");
    replace("showSaveDialog", async (options: vscode.SaveDialogOptions) => {
      assert.equal(options.title, "Save README.md");
      assert.equal(options.saveLabel, "Save download");
      assert.equal(existsSync(destination), false, "The isolated destination must be fresh");
      mkdirSync(join(directory, "native-download"), { recursive: true });
      return api.Uri.file(destination);
    });
  }
  replace("showWarningMessage", async (message: string, _options: unknown, action: string) => {
    assert.equal(message, "Stop the selected Amble host?");
    assert.equal(action, "Stop this host");
    return action;
  });
  replace("showErrorMessage", async (message: string) => {
    errors.push(message);
  });
  replace("showInformationMessage", async (message: string) => {
    information.push(message);
  });
  return {
    async start(wait: (label: string, predicate: () => boolean) => Promise<void>) {
      await api.commands.executeCommand("lyre.startLocalHost");
      assert.deepEqual(errors, [], "Actual CLI start must succeed");
      assert.ok(information.some((message) => message.includes(": running")));
      // The observer registers the scratch project using the real installed CLI.
      await wait("Actual host project registration", () =>
        existsSync(join(directory, "project-ready.json")),
      );
      const ready = JSON.parse(readFileSync(join(directory, "project-ready.json"), "utf8"));
      assert.equal(ready.runId, marker.runId);
      assert.equal(ready.artifactSha256, marker.artifactSha256);
      await api.commands.executeCommand("lyre.startLocalHost");
      await api.commands.executeCommand("lyre.localHostStatus");
      assert.deepEqual(errors, [], "Reusing and observing the selected daemon must succeed");
      await api.commands.executeCommand("lyre.connectStudio");
      assert.deepEqual(errors, [], "Real local host selection must succeed");
    },
    async stop() {
      await api.commands.executeCommand("lyre.disconnectStudio");
      await api.commands.executeCommand("lyre.stopLocalHost");
      assert.deepEqual(errors, [], "Actual confirmed CLI stop must succeed");
      assert.ok(information.some((message) => message.includes(": stopped")));
    },
    restore() {
      for (const [name, original] of originals) Object.defineProperty(api.window, name, original);
    },
  };
}
