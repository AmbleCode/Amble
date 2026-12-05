const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const root = path.resolve(__dirname, "..");
const screenshots = process.env.AMBLE_AGENTS_SCREENSHOTS ?? process.env.LYRE_AGENTS_SCREENSHOTS;
if (screenshots) fs.mkdirSync(screenshots, { recursive: true });
async function capture(page, name) {
  if (screenshots) {
    fs.mkdirSync(screenshots, { recursive: true });
    await page.screenshot({ path: path.join(screenshots, `${name}.png`) });
  }
}
async function enlargeText(page) {
  return page.evaluate(() => {
    const elements = [...document.querySelectorAll("body *")].filter(
      (el) =>
        el.children.length === 0 ||
        ["BUTTON", "INPUT", "SELECT", "TEXTAREA", "SUMMARY", "LABEL"].includes(el.tagName),
    );
    const sizes = elements.map((el) => ({ el, before: parseFloat(getComputedStyle(el).fontSize) }));
    for (const { el, before } of sizes) el.style.fontSize = `${before * 1.5}px`;
    return sizes.map(({ el, before }) => ({
      id: el.id,
      before,
      after: parseFloat(getComputedStyle(el).fontSize),
    }));
  });
}
// Reuse the exact standalone tooling without installing or changing a dependency graph.
const tooling = createRequire(path.resolve(root, "../vscode/package.json"));
const ts = tooling("typescript");
const { chromium } = tooling("playwright");
const exportsObject = {};
new Function(
  "exports",
  ts.transpileModule(fs.readFileSync(path.join(root, "src/html.ts"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
)(exportsObject);
const makeState = () => ({
  connection: "online",
  allAgents: true,
  workspaces: [
    { id: "w", name: "Workspace", projectId: "p", status: "ready" },
    { id: "w2", name: "Second workspace", projectId: "p", status: "ready" },
  ],
  providers: [
    { id: "claude", available: true },
    { id: "codex", available: true },
  ],
  agents: [
    {
      id: "a",
      name: "Review the app",
      provider: "claude",
      model: "claude-opus-exact",
      workspaceId: "w",
      status: "idle",
      permissions: [],
    },
    {
      id: "unscoped",
      name: "No workspace agent",
      provider: "codex",
      model: null,
      workspaceId: null,
      status: "idle",
      permissions: [],
    },
  ],
  selectedAgentId: "a",
  selectedWorkspaceId: "w",
  timeline: {
    agentId: "a",
    epoch: "e",
    rows: [
      {
        seq: 1,
        kind: "assistant_message",
        text: "Hello <script>unsafe()</script>\nActual history",
      },
    ],
    hasOlder: true,
  },
});
async function setup(browser, width = 800) {
  const page = await browser.newPage({ viewport: { width, height: 850 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const html = exportsObject.createAgentsHtml({
    nonce: "abcdefghijklmnop",
    cspSource: "https://agents.test",
    scriptUri: "https://agents.test/view.js",
    styleUri: "https://agents.test/view.css",
  });
  await page.route("https://agents.test/**", (route) => {
    const name = new URL(route.request().url()).pathname;
    return route.fulfill({
      contentType:
        { ".js": "text/javascript", ".css": "text/css" }[path.extname(name)] || "text/html",
      body: name === "/" ? html : fs.readFileSync(path.join(root, "media", name.slice(1)), "utf8"),
    });
  });
  await page.addInitScript(() => {
    window.sent = [];
    window.acquireVsCodeApi = () => ({
      postMessage: (value) => window.sent.push(value),
      getState: () => window.savedState,
      setState: (value) => {
        window.savedState = value;
      },
    });
  });
  await page.goto("https://agents.test/");
  const publish = async (update) =>
    page.evaluate(
      (value) =>
        new Promise((resolve) => {
          const delivered = (event) => {
            if (event.data?.type === value.type) {
              window.removeEventListener("message", delivered);
              setTimeout(resolve, 0);
            }
          };
          window.addEventListener("message", delivered);
          window.postMessage(value, "*");
        }),
      update,
    );
  await publish({
    type: "host",
    host: { selected: true, scopeKey: "host-a", label: "Studio PC" },
    runtimeSettingsAvailable: true,
  });
  await publish({ type: "state", scopeKey: "host-a", state: makeState() });
  return { page, errors, publish };
}
test("real Agents DOM preserves host and edit-scoped drafts, model identity, permissions and responsive states", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const { page, errors, publish } = await setup(browser);
    await page.locator("#agents button").first().click();
    assert.match(await page.locator("#model-details").textContent(), /claude-opus-exact/);
    await page.locator("#model-details").click();
    assert.equal(await page.locator("#model-info-id").textContent(), "claude-opus-exact");
    await capture(page, "800-model-readonly");
    await page.locator("#model-info-close").click();
    for (const theme of ["vscode-dark", "vscode-light"]) {
      await page.evaluate((value) => (document.body.className = value), theme);
      await capture(page, `800-chat-${theme}`);
    }
    await page.locator("#draft").fill("  exact draft\n");
    await page.locator("#send").click();
    const sent = await page.evaluate(() => window.sent.find((row) => row.type === "send"));
    assert.equal(sent.text, "  exact draft\n");
    await page.locator("#draft").fill("changed");
    await page.locator("#draft").fill("  exact draft\n");
    await publish({
      type: "sendResult",
      scopeKey: "host-a",
      agentId: "a",
      requestId: sent.requestId,
      ok: true,
    });
    assert.equal(await page.locator("#draft").inputValue(), "  exact draft\n");
    await publish({
      type: "host",
      host: { selected: true, scopeKey: "host-b", label: "Second PC" },
    });
    await publish({ type: "state", scopeKey: "host-b", state: makeState() });
    assert.equal(await page.locator("#draft").inputValue(), "");
    await publish({
      type: "host",
      host: { selected: true, scopeKey: "host-a", label: "Studio PC" },
    });
    await publish({ type: "state", scopeKey: "host-a", state: makeState() });
    assert.equal(await page.locator("#draft").inputValue(), "  exact draft\n");
    const archived = makeState();
    archived.agents[0].archivedAt = "2026-10-07";
    await publish({ type: "state", scopeKey: "host-a", state: archived });
    assert.equal(await page.locator("#send").isDisabled(), true);
    assert.equal(await page.locator("#stop").isDisabled(), true);
    await publish({ type: "state", scopeKey: "host-a", state: makeState() });
    await page.locator("#new").click();
    await page.locator("#new-workspace").selectOption("w2");
    await page.locator("#new-provider").selectOption("claude");
    await page.locator("#new-model").click();
    assert.match(await page.locator("#catalog-status").textContent(), /Loading/);
    const catalog = makeState();
    catalog.catalogs = {
      claude: {
        status: "ready",
        stale: false,
        models: [
          { id: "claude-opus-exact", label: "Claude Opus Actual" },
          { id: "other", label: "Other model" },
        ],
      },
    };
    await publish({ type: "state", scopeKey: "host-a", state: catalog });
    await capture(page, "800-model-picker");
    await page.locator("#model-search").fill("no such model");
    assert.match(await page.locator("#catalog-status").textContent(), /No models match/);
    await page.locator("#model-search").fill("opus");
    await page.locator("#model-options button").click();
    assert.match(await page.locator("#new-model").textContent(), /Claude Opus Actual/);
    await page.locator("#new-provider").selectOption("codex");
    assert.equal(await page.locator("#start").isDisabled(), true);
    assert.equal(await page.locator("#manual-model").inputValue(), "");
    await page.locator("#new-provider").selectOption("claude");
    await page.locator("#start").click();
    const start = await page.evaluate(() => window.sent.find((row) => row.type === "start"));
    assert.deepEqual(start, {
      type: "start",
      scopeKey: "host-a",
      workspaceId: "w2",
      providerId: "claude",
      model: "claude-opus-exact",
    });
    for (const width of [280, 360, 800]) {
      await page.setViewportSize({ width, height: 850 });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      await capture(page, `${width}-new-agent`);
    }
    assert.deepEqual(errors, []);
    await page.close();
  } finally {
    await browser.close();
  }
});
test("orchestration only patches edited fields and preserves draft on unknown save", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const { page, publish, errors } = await setup(browser);
    await page.locator("#orchestration").click();
    const state = makeState();
    state.orchestration = {
      enabled: false,
      orchestrator: { provider: "claude", model: "saved-unlisted" },
      subAgents: [],
      maxWorkers: 4,
    };
    state.orchestrationStatus = "ready";
    await publish({ type: "state", scopeKey: "host-a", state });
    assert.equal(await page.locator("#workers").isDisabled(), true);
    assert.equal(await page.locator("#workers").inputValue(), "4");
    await page.locator("#enabled").check();
    await page.locator("#save-orchestration").click();
    const save = await page.evaluate(() =>
      window.sent.find((row) => row.type === "saveOrchestration"),
    );
    assert.deepEqual(save.patch, { enabled: true });
    for (const selector of [
      "#enabled",
      "#orchestration-models select",
      "#orchestration-models input",
      "#orchestration-models button",
      "#add-helper",
      "#revert-orchestration",
      "#reload-orchestration",
    ])
      for (const control of await page.locator(selector).all())
        assert.equal(await control.isDisabled(), true);
    await publish({
      type: "state",
      scopeKey: "host-a",
      state: { ...state, orchestrationStatus: "unknown" },
    });
    assert.equal(await page.locator("#enabled").isChecked(), true);
    assert.equal(await page.locator("#save-orchestration").isDisabled(), true);
    assert.match(await page.locator("#orchestration-feedback").textContent(), /unknown/);
    await capture(page, "800-orchestration-unknown");
    await page.locator("#reload-orchestration").click();
    await publish({
      type: "state",
      scopeKey: "host-a",
      state: { ...state, orchestrationStatus: "loading" },
    });
    const reloaded = {
      ...state,
      orchestration: {
        ...state.orchestration,
        subAgents: [
          { provider: "claude", model: "new-first" },
          { provider: "claude", model: "new-second" },
        ],
      },
    };
    await publish({ type: "state", scopeKey: "host-a", state: reloaded });
    assert.equal(await page.locator("#enabled").isChecked(), true);
    await page.locator("#revert-orchestration").click();
    for (const [index, id] of [
      [1, "new-first"],
      [2, "new-second"],
    ]) {
      const row = page.locator(".model-row").nth(index);
      await row.locator("select").selectOption("codex");
      await row.locator("select").selectOption("claude");
      assert.equal(await row.locator("input").inputValue(), id);
    }
    assert.deepEqual(errors, []);
    await page.close();
  } finally {
    await browser.close();
  }
});

test("short enlarged chat and picker keep essential actions reachable; keyboard send respects IME", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const { page, publish, errors } = await setup(browser, 360);
    await page.setViewportSize({ width: 360, height: 280 });
    const state = makeState();
    state.agents[0].permissions = [
      {
        id: "permission",
        name: "Run check",
        kind: "tool",
        actions: [{ id: "exact-denial", label: "Deny this check", behavior: "deny" }],
      },
    ];
    await publish({ type: "state", scopeKey: "host-a", state });
    await page.locator("#agents button").first().click();
    const sizes = await enlargeText(page);
    assert.ok(
      sizes.find((row) => row.id === "send").after > sizes.find((row) => row.id === "send").before,
    );
    if (screenshots)
      fs.writeFileSync(
        path.join(screenshots, "enlarged-text.json"),
        JSON.stringify(sizes, null, 2),
      );
    for (const selector of ["#permissions button", "#stop", "#send"]) {
      await page.locator(selector).evaluate((el) => el.scrollIntoView({ block: "nearest" }));
      const bounds = await page.locator(selector).boundingBox();
      assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= 281);
    }
    await capture(page, "360x280-enlarged-chat");
    await page.locator("#draft").fill("keyboard");
    await page.locator("#draft").dispatchEvent("compositionstart");
    await page.locator("#draft").press("Control+Enter");
    assert.equal(
      await page.evaluate(() => window.sent.filter((row) => row.type === "send").length),
      0,
    );
    await page.locator("#draft").dispatchEvent("compositionend");
    await page.locator("#draft").press("Control+Enter");
    await page.locator("#draft").press("Control+Enter");
    assert.equal(
      await page.evaluate(() => window.sent.filter((row) => row.type === "send").length),
      1,
    );
    await page.locator("#back").click();
    assert.equal(await page.locator("#chat").isVisible(), false);
    await capture(page, "360x280-enlarged-list");
    await page.locator("#new").click();
    assert.equal(await page.locator("#chat").isVisible(), false);
    await capture(page, "360x280-enlarged-new");
    await page.locator("#new-provider").selectOption("claude");
    await page.locator("#new-pane summary").click();
    await page.locator("#manual-model").fill("custom-exact");
    await page.locator("#new-model").click();
    assert.match(await page.locator(".saved-model").textContent(), /custom-exact/);
    await page.locator("#model-search").fill("remembered query");
    await page.locator("#picker-close").click();
    await page.locator("#new-model").click();
    assert.equal(await page.locator("#model-search").inputValue(), "remembered query");
    await page.locator("#picker-close").scrollIntoViewIfNeeded();
    const bounds = await page.locator("#picker-close").boundingBox();
    assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= 280);
    await capture(page, "360x280-enlarged-picker");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.getElementById("picker").open, { timeout: 2000 });
    assert.equal(await page.evaluate(() => document.activeElement.id), "new-model");
    await page.locator("#new-back").click();
    await page.locator("#orchestration").click();
    state.orchestration = { enabled: false, orchestrator: null, subAgents: [] };
    state.orchestrationStatus = "ready";
    await publish({ type: "state", scopeKey: "host-a", state });
    assert.equal(await page.locator("#chat").isVisible(), false);
    await capture(page, "360x280-enlarged-orchestration");
    assert.deepEqual(errors, []);
    await page.close();
  } finally {
    await browser.close();
  }
});

test("runtime settings send exact selected-host actions and preserve message and setting drafts", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const { page, publish, errors } = await setup(browser);
    const state = makeState();
    Object.assign(state.agents[0], {
      modelUpdateSupported: true,
      thinkingUpdateSupported: true,
      currentModeId: "default",
      availableModes: [
        { id: "default", label: "Default" },
        { id: "plan", label: "Plan" },
      ],
    });
    state.agentModels = [
      { id: "claude-opus-exact", label: "Opus", thinkingOptions: [{ id: "high", label: "High" }] },
    ];
    await publish({ type: "state", scopeKey: "host-a", state });
    await page.locator("#agents button").first().click();
    await page.locator("#draft").fill("Keep this agent draft");
    await page.locator("#model-details").click();
    await page.locator("#agent-mode").selectOption("plan");
    await page.locator("#agent-thinking").selectOption("high");
    await publish({
      type: "state",
      scopeKey: "host-a",
      state: {
        ...state,
        agents: [{ ...state.agents[0], model: "host-confirmed-model" }, ...state.agents.slice(1)],
      },
    });
    assert.equal(await page.locator("#model-info-id").textContent(), "host-confirmed-model");
    await publish({ type: "state", scopeKey: "host-a", state });
    assert.equal(await page.locator("#agent-mode").inputValue(), "plan");
    assert.equal(await page.locator("#agent-thinking").inputValue(), "high");
    await page.locator("#apply-agent-mode").click();
    assert.deepEqual(await page.evaluate(() => window.sent.at(-1)), {
      type: "setAgentSetting",
      scopeKey: "host-a",
      agentId: "a",
      setting: "mode",
      value: "plan",
    });
    await page.locator("#apply-agent-thinking").click();
    assert.deepEqual(await page.evaluate(() => window.sent.at(-1)), {
      type: "setAgentSetting",
      scopeKey: "host-a",
      agentId: "a",
      setting: "thinking",
      value: "high",
    });
    await publish({ type: "state", scopeKey: "host-a", state: { ...state, agentModels: [] } });
    assert.equal(await page.locator("#agent-thinking").inputValue(), "high");
    assert.equal(await page.locator("#apply-agent-thinking").isDisabled(), true);
    await publish({ type: "state", scopeKey: "host-a", state });
    await capture(page, "800-agent-settings");
    await page.locator("#change-agent-model").click();
    state.catalogs = {
      claude: {
        status: "ready",
        stale: false,
        models: [{ id: "next-model", label: "Next model" }],
      },
    };
    await publish({ type: "state", scopeKey: "host-a", state });
    await page.getByRole("option", { name: "Next model" }).click();
    assert.deepEqual(await page.evaluate(() => window.sent.at(-1)), {
      type: "setAgentSetting",
      scopeKey: "host-a",
      agentId: "a",
      setting: "model",
      value: "next-model",
    });
    assert.equal(await page.locator("#draft").inputValue(), "Keep this agent draft");
    await publish({
      type: "host",
      host: { selected: true, scopeKey: "host-b", label: "Other host" },
      runtimeSettingsAvailable: true,
    });
    await publish({ type: "state", scopeKey: "host-b", state });
    assert.equal(await page.locator("#draft").inputValue(), "");
    await publish({
      type: "host",
      host: { selected: true, scopeKey: "host-a", label: "Studio PC" },
      runtimeSettingsAvailable: true,
    });
    await publish({ type: "state", scopeKey: "host-a", state });
    assert.equal(await page.locator("#draft").inputValue(), "Keep this agent draft");
    await page.locator("#model-details").click();
    assert.equal(await page.locator("#agent-mode").inputValue(), "plan");
    await publish({ type: "state", scopeKey: "host-a", state: { ...state, busy: true } });
    assert.equal(await page.locator("#apply-agent-mode").isDisabled(), true);
    assert.equal(await page.locator("#apply-agent-thinking").isDisabled(), true);
    await publish({
      type: "host",
      host: { selected: true, scopeKey: "host-a", label: "Older Studio" },
      runtimeSettingsAvailable: false,
    });
    await publish({ type: "state", scopeKey: "host-a", state });
    await page.locator("#model-details").click();
    assert.equal(await page.locator("#change-agent-model").isDisabled(), true);
    assert.equal(await page.locator("#apply-agent-mode").isDisabled(), true);
    assert.equal(await page.locator("#apply-agent-thinking").isDisabled(), true);
    assert.match(await page.locator("#agent-setting-notice").textContent(), /Update Amble/);
    await page.locator("#model-info-close").click();
    assert.equal(await page.locator("#draft").inputValue(), "Keep this agent draft");
    await page.locator("#stop").click();
    assert.equal((await page.evaluate(() => window.sent.at(-1))).type, "stop");
    assert.deepEqual(errors, []);
    await page.close();
  } finally {
    await browser.close();
  }
});

test("orchestration Revert restores separate helper identities and provider selections; canonical save unlocks edits", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const { page, publish, errors } = await setup(browser);
    await page.locator("#orchestration").click();
    const state = makeState();
    state.orchestration = {
      enabled: false,
      orchestrator: null,
      subAgents: [
        { provider: "claude", model: "first-saved" },
        { provider: "claude", model: "second-saved" },
      ],
    };
    state.orchestrationStatus = "ready";
    await publish({ type: "state", scopeKey: "host-a", state });
    await page.getByRole("button", { name: "Remove helper" }).first().click();
    await page.locator("#revert-orchestration").click();
    for (const [index, id] of [
      [1, "first-saved"],
      [2, "second-saved"],
    ]) {
      const row = page.locator(".model-row").nth(index);
      await row.locator("select").selectOption("codex");
      assert.equal(await row.locator("input").inputValue(), "");
      await row.locator("select").selectOption("claude");
      assert.equal(await row.locator("input").inputValue(), id);
    }
    await page.locator("#enabled").check();
    await page.locator("#save-orchestration").click();
    await publish({
      type: "state",
      scopeKey: "host-a",
      state: { ...state, orchestrationStatus: "saving" },
    });
    await publish({
      type: "state",
      scopeKey: "host-a",
      state: { ...state, orchestration: { ...state.orchestration, enabled: true } },
    });
    assert.equal(await page.locator("#enabled").isDisabled(), false);
    assert.equal(await page.locator("#enabled").isChecked(), true);
    assert.equal(await page.locator("#save-orchestration").isDisabled(), true);
    assert.deepEqual(errors, []);
    await page.close();
  } finally {
    await browser.close();
  }
});

test("first run and provider problems explain themselves and offer Open Studio; new agent preselects and remembers", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const { page, publish, errors } = await setup(browser);
    await publish({ type: "host", host: { selected: false } });
    assert.equal(await page.locator("#first-run").isVisible(), true);
    assert.equal(await page.locator("#list-body").isVisible(), false);
    await page.locator("#welcome-studio").click();
    assert.deepEqual(
      await page.evaluate(() => window.sent.filter((row) => row.type === "openStudio").length),
      1,
    );
    await page.locator("#welcome-connect").click();
    assert.equal(
      await page.evaluate(() => window.sent.some((row) => row.type === "connect")),
      true,
    );
    await publish({
      type: "host",
      host: { selected: true, scopeKey: "host-a", label: "Studio PC" },
      runtimeSettingsAvailable: true,
    });
    const none = makeState();
    none.providers = [{ id: "claude", available: false }];
    await publish({ type: "state", scopeKey: "host-a", state: none });
    assert.equal(await page.locator("#first-run").isVisible(), false);
    assert.match(
      await page.locator("#setup-notice-text").textContent(),
      /No provider is available/,
    );
    await page.locator("#new").click();
    assert.equal(await page.locator("#start").isDisabled(), true);
    assert.match(await page.locator("#new-notice-text").textContent(), /Open Studio/);
    assert.match(
      await page.locator("#new-provider option[value=claude]").textContent(),
      /unavailable/,
    );
    assert.equal(await page.locator("#new-provider option[value=claude]").isDisabled(), true);
    await page.locator("#new-notice-studio").click();
    assert.equal(
      await page.evaluate(() => window.sent.filter((row) => row.type === "openStudio").length),
      2,
    );
    const one = makeState();
    one.workspaces = [one.workspaces[0]];
    one.providers = [{ id: "codex", available: true }];
    await publish({ type: "state", scopeKey: "host-a", state: one });
    assert.equal(await page.locator("#new-workspace").inputValue(), "w");
    assert.equal(await page.locator("#new-provider").inputValue(), "codex");
    assert.match(await page.locator("#start-reason").textContent(), /model/);
    await page.locator("#new-pane summary").click();
    await page.locator("#manual-model").fill("gpt-exact");
    assert.equal(await page.locator("#start").isDisabled(), false);
    await page.locator("#start").click();
    const saved = await page.evaluate(() => window.savedState.last["host-a"]);
    assert.equal(saved.model, "gpt-exact");
    assert.equal(saved.provider, "codex");
    assert.deepEqual(errors, []);
    await page.close();
  } finally {
    await browser.close();
  }
});
