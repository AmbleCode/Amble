import * as assert from "node:assert/strict";
import type * as vscode from "vscode";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { installStudioLocalFixture } from "./extension-studio-local-tests";

function knownRoute(message: Record<string, unknown>): string | undefined {
  if (message.kind !== "route") return undefined;
  if (
    typeof message.route === "string" &&
    ["/", "/open-project", "/index.html", "/+not-found"].includes(message.route)
  )
    return message.route;
  return "other-internal-route";
}

/** Test driver only: observes the actual installed webview, never fabricates its ready/checkpoint replies. */
export function installStudioFixture(api: typeof vscode) {
  const local = installStudioLocalFixture(api);
  const original = Object.getOwnPropertyDescriptor(api.window, "createWebviewPanel");
  assert.ok(original && typeof original.value === "function", "Native panel producer exists");
  const create: typeof api.window.createWebviewPanel = original.value;
  let panel: vscode.WebviewPanel | undefined;
  let studioReady = 0,
    clientReady = 0,
    checkpoints = 0;
  let sessionId = "";
  const owned: vscode.Disposable[] = [];
  const replacement: typeof create = (...args) => {
    const result = create(...args);
    if (args[0] === "lyre.studio") {
      panel = result;
      const extension = api.extensions.getExtension("lyrestudio.amble-studio");
      assert.ok(extension);
      const resource = new URL(
        result.webview
          .asWebviewUri(api.Uri.joinPath(extension.extensionUri, "dist", "studio", "index.html"))
          .toString(),
      );
      console.log(
        "AMBLE_STUDIO_NATIVE_RESOURCE_METADATA",
        JSON.stringify({
          cspSource: result.webview.cspSource,
          uriScheme: api.env.uriScheme,
          protocol: resource.protocol,
          credentials: Boolean(resource.username || resource.password),
          query: Boolean(resource.search),
          fragment: Boolean(resource.hash),
        }),
      );
      const nativePost = result.webview.postMessage.bind(result.webview);
      Object.defineProperty(result.webview, "postMessage", {
        configurable: true,
        value: (raw: unknown) => {
          const message = raw as Record<string, unknown> | null;
          console.log(
            "AMBLE_STUDIO_NATIVE_HOST_MESSAGE",
            JSON.stringify({ channel: message?.channel, kind: message?.kind }),
          );
          const delivery = nativePost(raw);
          void Promise.resolve(delivery).then((delivered) => {
            console.log(
              "AMBLE_STUDIO_NATIVE_DELIVERY",
              JSON.stringify({ kind: message?.kind, delivered }),
            );
            return delivered;
          });
          return delivery;
        },
      });
      owned.push(
        result.webview.onDidReceiveMessage((raw: unknown) => {
          if (!raw || typeof raw !== "object") return;
          const message = raw as Record<string, unknown>;
          if (typeof message.channel === "string" && message.channel.startsWith("lyre.studio")) {
            console.log(
              "AMBLE_STUDIO_NATIVE_MESSAGE",
              JSON.stringify({
                channel: message.channel,
                kind: message.kind,
                version: message.version,
                // This fixture uses a fresh offline profile: only classify known
                // static routes; never log arbitrary route parameters.
                route: knownRoute(message),
              }),
            );
          }
          if (message.channel === "lyre.studio" && message.kind === "ready") {
            studioReady++;
            sessionId = String(message.sessionId);
          }
          if (message.channel === "lyre.studio.host" && message.kind === "ready") clientReady++;
          if (message.channel === "lyre.studio.persistence" && message.kind === "saved")
            checkpoints++;
        }),
      );
    }
    return result;
  };
  Object.defineProperty(api.window, "createWebviewPanel", { ...original, value: replacement });
  const wait = async (label: string, predicate: () => boolean) => {
    const deadline = Date.now() + 60_000;
    while (!predicate()) {
      assert.ok(
        Date.now() < deadline,
        `${label}: actual bundled client did not respond; bootstrap=${studioReady}, foundation=${clientReady}, saved=${checkpoints}`,
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  };
  const observeRenderer = async (
    phase: "renderer" | "reloaded" | "connected" | "connectedReloaded",
  ) => {
    const evidenceDirectory =
      process.env.AMBLE_VSCODE_UI_EVIDENCE_DIRECTORY ??
      process.env.LYRE_VSCODE_UI_EVIDENCE_DIRECTORY;
    if (!evidenceDirectory) return;
    assert.equal(
      process.env.AMBLE_VSCODE_INSTALLED_TEST ?? process.env.LYRE_VSCODE_INSTALLED_TEST,
      "true",
    );
    const runId = process.env.AMBLE_VSCODE_TEST_RUN_ID ?? process.env.LYRE_VSCODE_TEST_RUN_ID;
    const artifactSha256 =
      process.env.AMBLE_VSCODE_TEST_ARTIFACT_SHA256 ?? process.env.LYRE_VSCODE_TEST_ARTIFACT_SHA256;
    assert.match(runId ?? "", /^[a-zA-Z0-9_-]{1,64}$/u);
    assert.match(artifactSha256 ?? "", /^[a-f0-9]{64}$/u);
    const receipt = join(evidenceDirectory, `${phase}-acceptance.json`);
    assert.equal(existsSync(receipt), false, "Acceptance must come from this running renderer");
    writeFileSync(
      join(evidenceDirectory, `${phase}-ready.json`),
      JSON.stringify({ sessionId, runId, artifactSha256 }),
      { flag: "wx" },
    );
    await wait(`Native ${phase} observation`, () => existsSync(receipt));
    const observed = JSON.parse(readFileSync(receipt, "utf8"));
    assert.equal(observed.sessionId, sessionId);
    assert.equal(observed.runId, runId);
    assert.equal(observed.artifactSha256, artifactSha256);
    assert.equal(observed.passed, true);
  };
  return {
    async run() {
      await api.commands.executeCommand("lyre.openStudio");
      await wait(
        "Real webview bootstrap and foundation composition",
        () => studioReady === 1 && clientReady === 1,
      );
      assert.ok(panel, "Studio is in an editor tab");
      assert.match(panel.webview.html, /Content-Security-Policy/);
      assert.doesNotMatch(panel.webview.html, /localCredential|owner-credential|Bearer /);
      await observeRenderer("renderer");
      await api.commands.executeCommand("lyre.reloadStudio");
      await wait(
        "Actual draft checkpoint before fresh renderer boot",
        () => checkpoints === 1 && studioReady === 2 && clientReady === 2,
      );
      assert.ok(sessionId.length >= 16);
      await observeRenderer("reloaded");
      if (local) {
        await local.start(wait);
        await observeRenderer("connected");
        await api.commands.executeCommand("lyre.reloadStudio");
        await wait(
          "Connected checkpoint and fresh renderer",
          () => checkpoints === 2 && studioReady === 3 && clientReady === 3,
        );
        await observeRenderer("connectedReloaded");
        await local.stop();
        console.log(
          "AMBLE_VSCODE_STUDIO_LOCAL_PASS: actual CLI start/reuse/status, authenticated IPC project list, connected checkpoint/reload and confirmed stop",
        );
      }
      await api.commands.executeCommand("lyre.disconnectStudio");
      console.log(
        "AMBLE_VSCODE_STUDIO_BOOTSTRAP_PASS: real editor tab, packaged foundation bootstrap/composition, actual checkpoint and reload; offline only",
      );
    },
    restore() {
      panel?.dispose();
      for (const disposable of owned) disposable.dispose();
      Object.defineProperty(api.window, "createWebviewPanel", original);
      local?.restore();
    },
  };
}
