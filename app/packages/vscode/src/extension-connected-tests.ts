import * as assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as vscode from "vscode";
import type { ViewState, ViewUpdate } from "./view";

/** Test driver only: selects fixture dialogs and observes the real installed webview bridge. */
export function installConnectedFixture(home: string, api: typeof vscode) {
  assert.ok(existsSync(join(home, ".amble-vscode-test")), "Explicit scratch host required");
  const original = {
    register: api.window.registerWebviewViewProvider,
  };
  const restores: Array<() => void> = [];
  let latest: ViewState | undefined;
  let receive: ((message: unknown) => void) | undefined;
  let accepted = false;
  let selectedHome = home;
  function replace(target: object, key: string, value: unknown) {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    assert.ok(key in target, `Existing API ${key}`);
    Object.defineProperty(target, key, {
      configurable: true,
      enumerable: descriptor?.enumerable ?? false,
      writable: true,
      value,
    });
    restores.push(() => {
      if (descriptor) Object.defineProperty(target, key, descriptor);
      else Reflect.deleteProperty(target, key);
    });
  }
  replace(api.window, "showQuickPick", async (items: readonly vscode.QuickPickItem[]) => {
    const local = items.find((item) => item.label === "This computer");
    assert.ok(local, "Only the local fixture connection picker is automated");
    return local;
  });
  replace(api.window, "showOpenDialog", async () => [api.Uri.file(selectedHome)]);
  const register: typeof original.register = (id, provider, options) =>
    original.register(
      id,
      id === "lyre.conversations"
        ? {
            resolveWebviewView(view, context, token) {
              const post = view.webview.postMessage.bind(view.webview);
              const event = view.webview.onDidReceiveMessage;
              replace(view.webview, "postMessage", (message: ViewUpdate) => {
                if (message.type === "state") latest = message.state;
                if (message.type === "sendResult" && message.requestId === "native-roundtrip")
                  accepted = message.ok;
                return post(message);
              });
              const observe: vscode.Event<unknown> = (listener, thisArgs, disposables) => {
                receive = (message) => listener.call(thisArgs, message);
                return event(listener, thisArgs, disposables);
              };
              replace(view.webview, "onDidReceiveMessage", observe);
              return provider.resolveWebviewView(view, context, token);
            },
          }
        : provider,
      options,
    );
  replace(api.window, "registerWebviewViewProvider", register);
  async function wait(label: string, predicate: () => boolean, timeout = 30000) {
    const deadline = Date.now() + timeout;
    while (!predicate()) {
      assert.ok(
        Date.now() < deadline,
        `${label}; state=${latest?.connection}; ${latest?.detail ?? ""}`,
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  return {
    async run() {
      const started = Date.now();
      await wait("Real view bridge registration", () => receive !== undefined);
      selectedHome = join(home, "missing-host");
      await vscode.commands.executeCommand("lyre.connect");
      assert.equal(latest?.connection, "error");
      assert.match(latest?.detail ?? "", /No running local Amble host/);
      selectedHome = home;
      await vscode.commands.executeCommand("lyre.connect");
      await wait(
        "Authenticated real host and workspace",
        () => latest?.connection === "online" && !!latest.selectedWorkspaceId,
      );
      assert.ok(
        latest?.providers.some((provider) => provider.id === "codex" && provider.available),
        "Existing Codex provider required",
      );
      receive!({ type: "selectProvider", providerId: "codex" });
      await wait(
        "Host model catalog",
        () => latest?.selectedProviderId === "codex" && !!latest.models?.length,
      );
      const model =
        latest!.models!.find((entry) => entry.id.includes("mini")) ?? latest!.models![0];
      receive!({
        type: "start",
        workspaceId: latest!.selectedWorkspaceId,
        providerId: "codex",
        model: model.id,
      });
      await wait(
        "Agent creation through installed extension",
        () => !!latest?.selectedAgentId && !latest.busy,
        60000,
      );
      const agentId = latest!.selectedAgentId!;
      receive!({
        type: "send",
        agentId,
        requestId: "native-roundtrip",
        text: "Reply with exactly AMBLE_VSCODE_CONNECTED_OK. Do not access files or run tools.",
      });
      await wait("Real message acknowledgement", () => accepted, 60000);
      await wait(
        "Real streamed provider reply",
        () =>
          !!latest?.timeline?.rows.some(
            (row) =>
              row.kind === "assistant_message" && row.text.includes("AMBLE_VSCODE_CONNECTED_OK"),
          ),
        180000,
      );
      receive!({ type: "stop", agentId });
      await vscode.commands.executeCommand("lyre.refresh");
      await vscode.commands.executeCommand("lyre.disconnect");
      assert.equal(latest?.connection, "offline");
      await vscode.commands.executeCommand("lyre.connect");
      await wait(
        "Reconnect restores real history",
        () =>
          latest?.selectedAgentId === agentId &&
          !!latest.timeline?.rows.some(
            (row) =>
              row.kind === "assistant_message" && row.text.includes("AMBLE_VSCODE_CONNECTED_OK"),
          ),
      );
      await vscode.commands.executeCommand("lyre.disconnect");
      const evidence =
        process.env.AMBLE_VSCODE_CONNECTED_RECEIPT ?? process.env.LYRE_VSCODE_CONNECTED_RECEIPT;
      if (evidence)
        writeFileSync(
          evidence,
          JSON.stringify(
            {
              passed: true,
              durationSeconds: (Date.now() - started) / 1000,
              provider: "codex",
              model: model.id,
              installedExtension: true,
              realHost: true,
              dialogSelection: "fixture",
              webviewActions: "test-driver injection through the registered bridge",
              checks: [
                "missing host denial",
                "local owner authentication",
                "workspace and model catalogs",
                "agent creation",
                "send acknowledgement",
                "live assistant history",
                "stop/refresh",
                "disconnect/reconnect history",
              ],
            },
            null,
            2,
          ) + "\n",
        );
      console.log("AMBLE_VSCODE_CONNECTED_PASS: installed VSIX, real local host and Codex reply");
    },
    restore() {
      for (let index = restores.length - 1; index >= 0; index--) restores[index]();
    },
  };
}
