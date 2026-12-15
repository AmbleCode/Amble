import assert from "node:assert/strict";
import { createServer } from "node:http";
import path from "node:path";
import { app, BrowserWindow } from "electron";
import {
  executeAutomationCommand,
  type BrowserRegistry,
  type TabContents,
} from "../src/features/browser-access/browser-automation/service.js";
import { BrowserSnapshotEngine } from "../src/features/browser-access/browser-automation/snapshot-engine.js";
import type { BrowserAutomationCommand } from "@getpaseo/protocol/browser-automation/rpc-schemas";

const output = process.argv[2];
assert(output, "An isolated output directory is required");
app.setPath("userData", path.join(output, "profile"));

async function main(): Promise<void> {
  await app.whenReady();
  const server = createServer((_req, res) => {
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy":
        "default-src 'none'; script-src 'unsafe-eval'; require-trusted-types-for 'script'; trusted-types 'none'",
    });
    res.end(
      '<!doctype html><title>Browser automation policy fixture</title><button>Diagnostic button</button><input aria-label="Diagnostic input">',
    );
  });
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      offscreen: true,
    },
  });
  let exitCode = 1;
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    assert(address && typeof address !== "string");
    const wc = win.webContents;
    const tab: TabContents = {
      id: wc.id,
      getURL: () => wc.getURL(),
      getTitle: () => wc.getTitle(),
      isDestroyed: () => wc.isDestroyed(),
      isLoading: () => wc.isLoading(),
      canGoBack: () => wc.navigationHistory.canGoBack(),
      canGoForward: () => wc.navigationHistory.canGoForward(),
      goBack: () => wc.navigationHistory.goBack(),
      goForward: () => wc.navigationHistory.goForward(),
      reload: () => wc.reload(),
      loadURL: (url) => wc.loadURL(url),
      executeJavaScript: (code) => wc.executeJavaScript(code),
      sendInputEvent: (event) => wc.sendInputEvent(event),
      insertText: (text) => wc.insertText(text),
      invalidate: () => wc.invalidate(),
      withFrameProduction: (capture) => capture(),
      captureFrame: async () => {
        throw new Error("Screenshots are outside this fixture");
      },
      sendDebugCommand: async (method, params) => {
        if (!wc.debugger.isAttached()) wc.debugger.attach("1.3");
        return wc.debugger.sendCommand(method, params);
      },
    };
    const browserId = "11111111-1111-4111-8111-111111111111";
    const registry: BrowserRegistry = {
      getTabContents: (id) => (id === browserId ? tab : null),
      getBrowserScope: () => ({ serverId: "policy-server", workspaceId: "policy-fixture" }),
      listRegisteredBrowserIdsForWorkspace: () => [browserId],
      getWorkspaceActiveBrowserId: () => browserId,
    };
    const snapshotEngine = new BrowserSnapshotEngine();
    const run = (command: BrowserAutomationCommand) =>
      executeAutomationCommand(
        {
          type: "browser.automation.execute.request",
          requestId: command.command,
          workspaceId: "policy-fixture",
          command,
        },
        registry,
        { serverId: "policy-server", uploadRoot: null },
        { snapshotEngine },
      );
    await wc.loadURL(`http://127.0.0.1:${address.port}`);

    const evaluated = await run({
      command: "evaluate",
      args: {
        browserId,
        function: "async () => ({ title: document.title, answer: await Promise.resolve(42) })",
      },
    });
    assert(evaluated.ok && evaluated.result.command === "evaluate", JSON.stringify(evaluated));
    assert.deepEqual(JSON.parse(evaluated.result.resultJson), {
      title: "Browser automation policy fixture",
      answer: 42,
    });
    console.log("PASS: async browser_evaluate works under Trusted Types");

    const snapshot = await run({ command: "snapshot", args: { browserId } });
    assert(snapshot.ok && snapshot.result.command === "snapshot");
    const ref = snapshot.result.snapshot.match(/button "Diagnostic button" \[ref=(@e\d+)\]/)?.[1];
    assert(ref);
    const elementRead = await run({
      command: "evaluate",
      args: { browserId, ref, function: "element => element.textContent" },
    });
    assert(elementRead.ok && elementRead.result.command === "evaluate");
    assert.equal(JSON.parse(elementRead.result.resultJson), "Diagnostic button");
    console.log("PASS: browser_evaluate resolves a snapshot ref under Trusted Types");

    for (const source of [
      "() => (0, eval)('42')",
      "() => { document.body.innerHTML = '<p>replacement</p>'; }",
    ]) {
      const denied = await run({ command: "evaluate", args: { browserId, function: source } });
      assert(!denied.ok && denied.error.code === "browser_unknown_error", JSON.stringify(denied));
    }
    assert.equal(
      await wc.executeJavaScript("document.querySelector('button').textContent"),
      "Diagnostic button",
    );
    console.log("PASS: page eval and HTML assignment policies remain enforced");

    const invalid = await run({ command: "evaluate", args: { browserId, function: "42" } });
    assert(!invalid.ok && invalid.error.code === "browser_unknown_error");
    console.log("PASS: non-function input remains rejected");

    await wc.executeJavaScript(
      "document.querySelector('button').addEventListener('click', event => { document.querySelector('button').textContent = event.isTrusted ? 'Trusted click received' : 'Untrusted click'; })",
    );
    const clicked = await run({ command: "click", args: { browserId, ref } });
    assert(clicked.ok && clicked.result.command === "click", JSON.stringify(clicked));
    assert.equal(
      await wc.executeJavaScript("document.querySelector('button').textContent"),
      "Trusted click received",
    );
    console.log("PASS: trusted click dispatch works on the policy fixture");
    await wc.executeJavaScript(`(() => {
      const form = document.createElement('form');
      const input = document.querySelector('input');
      input.replaceWith(form);
      form.append(input);
      form.addEventListener('submit', event => {
        event.preventDefault();
        document.title = event.isTrusted ? 'Trusted Enter submitted' : 'Untrusted submission';
      });
    })()`);
    const keyboardSnapshot = await run({ command: "snapshot", args: { browserId } });
    assert(keyboardSnapshot.ok && keyboardSnapshot.result.command === "snapshot");
    const inputRef = keyboardSnapshot.result.snapshot.match(
      /textbox "Diagnostic input" \[ref=(@e\d+)\]/,
    )?.[1];
    assert(inputRef);
    const entered = await run({
      command: "keypress",
      args: { browserId, ref: inputRef, key: "Enter" },
    });
    assert(entered.ok, JSON.stringify(entered));
    assert.equal(await wc.executeJavaScript("document.title"), "Trusted Enter submitted");
    console.log("PASS: Enter activates the guest form with trusted input");
    exitCode = 0;
  } catch (error) {
    console.error(error);
    exitCode = 1;
  } finally {
    win.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    app.exit(exitCode);
  }
}

void main().catch((error) => {
  console.error(error);
  return app.exit(1);
});
