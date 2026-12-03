const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../../..");
const source = fs.readFileSync(path.join(root, "src/view/index.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const exported = {};
const orchestration = {};
new Function(
  "exports",
  ts.transpileModule(fs.readFileSync(path.join(root, "src/orchestration/index.ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
)(orchestration);
new Function("exports", "require", compiled)(exported, (name) => {
  if (name === "../orchestration") return orchestration;
  throw new Error(`Unexpected view runtime dependency: ${name}`);
});
const { createViewHtml, parseViewMessage } = exported;

test("allowlisted bounded messages reject forged permissions, commands and extra secret fields", () => {
  for (const value of [
    null,
    [],
    { type: "__proto__" },
    { type: "execute", command: "rm" },
    { type: "ready", password: "secret" },
    { type: "send", agentId: "a", requestId: "r", text: " " },
    { type: "send", agentId: "a", requestId: "r", text: "x".repeat(32001) },
    { type: "stop", agentId: "a\n" },
    { type: "permission", agentId: "a", requestId: "r", decision: "allow" },
    { type: "loadModelCatalog", providerId: "claude", host: "other" },
    { type: "saveOrchestration", patch: { enabled: true, arbitrary: true } },
    { type: "saveOrchestration", patch: { subAgents: [null] } },
    { type: "setAgentSetting", agentId: "a", setting: "unknown", value: "x" },
    { type: "setAgentSetting", agentId: "a", setting: "mode", value: null },
    { type: "setAgentSetting", agentId: "a", setting: "model", value: "x".repeat(257) },
    { type: "setAgentSetting", agentId: "a", setting: "thinking", value: "high", host: "forged" },
  ])
    assert.equal(parseViewMessage(value), undefined);
  assert.deepEqual(
    parseViewMessage({
      type: "permission",
      agentId: "a",
      requestId: "r",
      actionId: "approve-once",
    }),
    { type: "permission", agentId: "a", requestId: "r", actionId: "approve-once" },
  );
  assert.equal(
    parseViewMessage({ type: "send", agentId: "a", requestId: "r", text: "x".repeat(32000) }).text
      .length,
    32000,
  );
  assert.ok(parseViewMessage({ type: "loadOlderHistory", agentId: "a" }));
  assert.deepEqual(parseViewMessage({ type: "saveOrchestration", patch: { orchestrator: null } }), {
    type: "saveOrchestration",
    patch: { orchestrator: null },
  });
  assert.ok(parseViewMessage({ type: "loadModelCatalog", providerId: "claude" }));
  for (const change of [
    { setting: "model", value: "m" },
    { setting: "mode", value: "plan" },
    { setting: "thinking", value: null },
  ]) {
    const action = { type: "setAgentSetting", agentId: "a", ...change };
    assert.deepEqual(parseViewMessage(action), action);
  }
  const maximumId = "i".repeat(2048);
  for (const action of [
    { type: "selectWorkspace", workspaceId: maximumId },
    { type: "selectAgent", agentId: maximumId },
    { type: "selectProvider", providerId: maximumId },
    { type: "permission", agentId: maximumId, requestId: maximumId, actionId: maximumId },
  ]) {
    assert.deepEqual(parseViewMessage(action), action);
    for (const field of Object.keys(action).filter((name) => name !== "type")) {
      assert.equal(parseViewMessage({ ...action, [field]: "i".repeat(2049) }), undefined);
    }
  }
  assert.ok(
    parseViewMessage({
      type: "start",
      workspaceId: maximumId,
      providerId: maximumId,
      model: "m".repeat(256),
    }),
  );
  assert.equal(
    parseViewMessage({
      type: "start",
      workspaceId: maximumId,
      providerId: maximumId,
      model: "m".repeat(257),
    }),
    undefined,
  );
  for (const control of [0, 1, 31, 127]) {
    assert.equal(
      parseViewMessage({ type: "stop", agentId: `a${String.fromCharCode(control)}` }),
      undefined,
    );
  }
});
test("HTML uses nonce and denies remote connections and inline markup injection", () => {
  const html = createViewHtml({
    nonce: "0123456789abcdef",
    cspSource: "vscode-webview:",
    scriptUri: "local/view.js",
    styleUri: "local/view.css",
  });
  assert.match(html, /connect-src &#39;none&#39;/);
  assert.match(html, /script-src &#39;nonce-0123456789abcdef&#39;/);
  assert.throws(() =>
    createViewHtml({ nonce: "bad", cspSource: "x", scriptUri: "x", styleUri: "x" }),
  );
  assert.ok(
    !createViewHtml({
      nonce: "0123456789abcdef",
      cspSource: "x",
      scriptUri: '"><img src=x>',
      styleUri: "x",
    }).includes("<img"),
  );
});

const base = () => ({
  connection: "online",
  workspaces: [
    {
      id: "w",
      projectId: "p",
      name: "Workspace with a very long name ".repeat(8),
      status: "ready",
    },
  ],
  providers: [{ id: "codex", available: true }],
  agents: [
    {
      id: "a",
      workspaceId: "w",
      name: "First agent",
      provider: "codex",
      status: "running",
      permissions: [
        {
          id: "permission-1",
          name: "Shell",
          kind: "tool",
          title: "Run the requested check?",
          actions: [
            { id: "allow-once-real", label: "Allow this check once", behavior: "allow" },
            { id: "reject-real", label: "Reject this check", behavior: "deny" },
          ],
        },
      ],
    },
    {
      id: "b",
      workspaceId: "w",
      name: "Second agent",
      provider: "codex",
      status: "idle",
      permissions: [],
    },
  ],
  selectedWorkspaceId: "w",
  selectedProviderId: "codex",
  selectedAgentId: "a",
  timeline: {
    agentId: "a",
    epoch: "one",
    hasOlder: true,
    rows: [
      {
        seq: 1,
        kind: "assistant",
        text: "<img src=x onerror=alert(1)>\n" + "LongContent".repeat(300),
      },
    ],
  },
});

test("mock bridge exercises real DOM actions, per-agent drafts, failures, older history and layouts", async () => {
  const playwrightPackage = require.resolve("playwright/package.json");
  assert.equal(
    fs.realpathSync(playwrightPackage),
    fs.realpathSync(require.resolve("playwright/package.json", { paths: [root] })),
  );
  assert.equal(require(playwrightPackage).version, "1.58.2");
  console.log(
    `Browser dependency: playwright ${require(playwrightPackage).version} (${playwrightPackage})`,
  );
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 280, height: 900 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const html = createViewHtml({
      nonce: "0123456789abcdef",
      cspSource: "https://view.test",
      scriptUri: "https://view.test/view.js",
      styleUri: "https://view.test/view.css",
    });
    let themeName = "dark";
    const themes = {
      dark: ":root{--vscode-foreground:#cccccc;--vscode-sideBar-background:#181818;--vscode-font-family:Arial,sans-serif;--vscode-font-size:13px;--vscode-descriptionForeground:#ababab;--vscode-input-background:#313131;--vscode-input-foreground:#ffffff;--vscode-input-border:#555555;--vscode-panel-border:#444444;--vscode-button-background:#0078d4;--vscode-button-foreground:white;--vscode-button-secondaryBackground:#383838;--vscode-button-secondaryForeground:white;--vscode-focusBorder:#0078d4;}",
      light:
        ":root{color-scheme:light;--vscode-foreground:#3b3b3b;--vscode-sideBar-background:#f8f8f8;--vscode-font-family:Arial,sans-serif;--vscode-font-size:13px;--vscode-descriptionForeground:#616161;--vscode-input-background:#ffffff;--vscode-input-foreground:#3b3b3b;--vscode-input-border:#cecece;--vscode-panel-border:#cecece;--vscode-button-background:#0078d4;--vscode-button-foreground:white;--vscode-button-secondaryBackground:#e5e5e5;--vscode-button-secondaryForeground:#3b3b3b;--vscode-focusBorder:#005fb8;}",
    };
    await page.route("https://view.test/**", (route) => {
      const name = new URL(route.request().url()).pathname;
      const theme = themes[themeName];
      let contentType = "text/html";
      if (name.endsWith(".js")) contentType = "text/javascript";
      else if (name.endsWith(".css")) contentType = "text/css";
      route.fulfill({
        contentType,
        body:
          name === "/"
            ? html
            : (name.endsWith(".css") ? theme : "") +
              fs.readFileSync(path.join(root, "media", name.slice(1)), "utf8"),
      });
    });
    await page.addInitScript(() => {
      window.sent = [];
      window.saved = [];
      window.acquireVsCodeApi = () => ({
        postMessage: (m) => window.sent.push(m),
        setState: (s) => window.saved.push(s),
        getState: () => undefined,
      });
    });
    await page.goto("https://view.test/");
    const update = async (state) => {
      await page.evaluate(
        (s) =>
          window.dispatchEvent(new MessageEvent("message", { data: { type: "state", state: s } })),
        state,
      );
    };
    const last = () => page.evaluate(() => window.sent.at(-1));
    assert.equal((await last()).type, "ready");
    let state = base();
    await update(state);
    assert.equal(await page.locator("#messages img").count(), 0);
    await page.getByRole("button", { name: "Allow this check once" }).click();
    assert.deepEqual(await last(), {
      type: "permission",
      agentId: "a",
      requestId: "permission-1",
      actionId: "allow-once-real",
    });
    await page.getByRole("button", { name: "Reject this check" }).click();
    assert.equal((await last()).actionId, "reject-real");
    await page.locator("#older").click();
    assert.deepEqual(await last(), { type: "loadOlderHistory", agentId: "a" });
    await page.locator("#draft").fill("first draft");
    await page.locator("#send").click();
    const send = await last();
    assert.equal(await page.locator("#send").isDisabled(), true);
    state = { ...state, selectedAgentId: "b" };
    await update(state);
    assert.equal(await page.locator("#messages article").count(), 0);
    await page.locator("#draft").fill("second draft");
    await page.evaluate(
      (m) =>
        window.dispatchEvent(
          new MessageEvent("message", {
            data: { type: "sendResult", requestId: m.requestId, agentId: m.agentId, ok: false },
          }),
        ),
      send,
    );
    assert.equal(await page.locator("#draft").inputValue(), "second draft");
    state = { ...state, selectedAgentId: "a" };
    await update(state);
    assert.equal(await page.locator("#draft").inputValue(), "first draft");
    await page.locator("#send").click();
    const retry = await last();
    await page.locator("#draft").fill("new edit while sending");
    await page.evaluate(
      (m) =>
        window.dispatchEvent(
          new MessageEvent("message", {
            data: { type: "sendResult", requestId: m.requestId, agentId: m.agentId, ok: true },
          }),
        ),
      retry,
    );
    assert.equal(await page.locator("#draft").inputValue(), "new edit while sending");
    await page.locator("#model").fill("model-id");
    await page.locator("#start").click();
    assert.deepEqual(await last(), {
      type: "start",
      workspaceId: "w",
      providerId: "codex",
      model: "model-id",
    });
    await page.locator("#stop").click();
    assert.deepEqual(await last(), { type: "stop", agentId: "a" });
    await page.locator("#refresh").click();
    assert.equal((await last()).type, "refresh");
    await update({ ...state, selectedAgentId: undefined });
    await page.locator("#draft").fill("new conversation draft");
    await update({ ...state, selectedAgentId: undefined, selectedProviderId: "other" });
    assert.equal(await page.locator("#draft").inputValue(), "");
    await page.locator("#draft").fill("other provider draft");
    await update({ ...state, selectedAgentId: undefined });
    assert.equal(await page.locator("#draft").inputValue(), "new conversation draft");
    await update(state);
    assert.equal(await page.locator("#draft").inputValue(), "new edit while sending");
    const results =
      (process.env.AMBLE_VSCODE_SCREENSHOTS ?? process.env.LYRE_VSCODE_SCREENSHOTS) ||
      path.join(__dirname, "results");
    fs.mkdirSync(results, { recursive: true });
    await page.screenshot({ path: path.join(results, "sidebar-280.png"), fullPage: true });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    await page.setViewportSize({ width: 1000, height: 900 });
    await page.screenshot({ path: path.join(results, "pane-1000.png"), fullPage: true });
    for (const connection of ["connecting", "offline", "denied", "error"]) {
      await update({
        ...state,
        connection,
        detail: "AMBLE_TEST: Refresh failed. Reconnect to try again.",
      });
      assert.equal(await page.locator("#send").isDisabled(), true);
      assert.equal(await page.locator("#draft").inputValue(), "new edit while sending");
      assert.match(await page.locator("#detail").textContent(), /Refresh failed/);
    }
    await page.screenshot({ path: path.join(results, "error.png"), fullPage: true });
    await update({
      ...base(),
      agents: [],
      workspaces: [],
      providers: [],
      selectedAgentId: undefined,
      timeline: undefined,
    });
    assert.match(await page.locator("#workspace").textContent(), /No workspaces/);
    assert.equal(await page.locator("#workspace").inputValue(), "");
    assert.equal(await page.locator("#start").isDisabled(), true);
    await page.screenshot({ path: path.join(results, "empty.png"), fullPage: true });
    assert.equal(
      await page.evaluate(() => window.saved.some((s) => JSON.stringify(s).includes("draft"))),
      false,
    );
    // The same CSP document, real media and bridge exercise native light variables.
    themeName = "light";
    await page.setViewportSize({ width: 280, height: 900 });
    await page.reload();
    await update(base());
    await page.locator("#draft").fill("Light theme draft");
    assert.equal(
      await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
      "rgb(248, 248, 248)",
    );
    assert.equal(await page.locator("#messages img").count(), 0);
    assert.equal(await page.locator("#send").isEnabled(), true);
    await page.getByRole("button", { name: "Reject this check" }).click();
    assert.equal((await last()).actionId, "reject-real");
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    await page.screenshot({ path: path.join(results, "sidebar-280-light.png"), fullPage: true });
    await page.setViewportSize({ width: 1000, height: 900 });
    await page.screenshot({ path: path.join(results, "pane-1000-light.png"), fullPage: true });
    await update({
      ...base(),
      connection: "error",
      detail: "AMBLE_TEST: Refresh failed. Reconnect to try again.",
    });
    assert.equal(await page.locator("#send").isDisabled(), true);
    assert.equal(await page.locator("#draft").inputValue(), "Light theme draft");
    assert.match(await page.locator("#detail").textContent(), /Refresh failed/);
    await page.screenshot({ path: path.join(results, "error-light.png"), fullPage: true });
    await update({
      ...base(),
      agents: [],
      workspaces: [],
      providers: [],
      selectedAgentId: undefined,
      timeline: undefined,
    });
    assert.equal(await page.locator("#workspace").inputValue(), "");
    assert.equal(await page.locator("#start").isDisabled(), true);
    await page.screenshot({ path: path.join(results, "empty-light.png"), fullPage: true });
    state = base();
    state.hostScope = "host-a";
    Object.assign(state.agents[0], {
      model: "model-a",
      modelUpdateSupported: true,
      currentModeId: "default",
      availableModes: [
        { id: "default", label: "Default" },
        { id: "plan", label: "Plan" },
      ],
      thinkingUpdateSupported: true,
    });
    state.agentModels = [
      { id: "model-a", label: "Model A", thinkingOptions: [{ id: "high", label: "High" }] },
    ];
    await update(state);
    await page.locator("#agent-settings summary").click();
    await page.locator("#draft").fill("Host A draft");
    await page.locator("#agent-model").fill("model-b");
    await page.locator("#set-model").click();
    assert.deepEqual(await last(), {
      type: "setAgentSetting",
      agentId: "a",
      setting: "model",
      value: "model-b",
    });
    await page.locator("#agent-mode").selectOption("plan");
    await page.locator("#agent-thinking").selectOption("high");
    await update(state);
    assert.equal(await page.locator("#agent-mode").inputValue(), "plan");
    assert.equal(await page.locator("#agent-thinking").inputValue(), "high");
    await page.locator("#set-mode").click();
    assert.deepEqual(await last(), {
      type: "setAgentSetting",
      agentId: "a",
      setting: "mode",
      value: "plan",
    });
    await page.locator("#set-thinking").click();
    assert.deepEqual(await last(), {
      type: "setAgentSetting",
      agentId: "a",
      setting: "thinking",
      value: "high",
    });
    await update({ ...state, agentModels: [] });
    assert.equal(await page.locator("#agent-thinking").inputValue(), "high");
    assert.equal(await page.locator("#set-thinking").isDisabled(), true);
    await update(state);
    await update({ ...state, hostScope: "host-b" });
    assert.equal(await page.locator("#draft").inputValue(), "");
    assert.equal(await page.locator("#agent-model").inputValue(), "model-a");
    await page.locator("#draft").fill("Host B draft");
    await update(state);
    assert.equal(await page.locator("#draft").inputValue(), "Host A draft");
    assert.equal(await page.locator("#agent-model").inputValue(), "model-b");
    await update({ ...state, busy: true });
    assert.equal(await page.locator("#set-model").isDisabled(), true);
    assert.equal(await page.locator("#set-mode").isDisabled(), true);
    assert.equal(await page.locator("#set-thinking").isDisabled(), true);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
