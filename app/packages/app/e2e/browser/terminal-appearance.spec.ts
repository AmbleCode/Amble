import path from "node:path";
import { getServerId } from "../support/helpers/server-id";
import { expect, test as base, type Page } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { getE2EDaemonPort } from "../support/helpers/daemon-port";
import { loadSessionMessageReaders } from "../support/helpers/new-workspace";
import { connectNewWorkspaceDaemonClient } from "../support/helpers/new-workspace";

type AppearanceClient = Awaited<ReturnType<typeof connectNewWorkspaceDaemonClient>>;
import { approveClientPluginsInUi } from "../support/helpers/plugin-execution-approval";

const test = base.extend<{ appearancePluginClient: AppearanceClient }>({
  appearancePluginClient: [
    async ({ e2eWorker }, provide) => {
      void e2eWorker;
      const client = await connectNewWorkspaceDaemonClient({ ownProjects: false });
      try {
        await client.installDirectoryPlugin(
          path.resolve(__dirname, "../../../../extensions/terminal-appearance"),
        );
        await provide(client);
      } finally {
        await client.removePlugin("terminal-appearance").catch(() => undefined);
        await client.close();
      }
    },
    { auto: true },
  ],
});

test.use({
  e2eDaemonConfig: { version: 1, pluginsEnabled: true },
  e2eDaemonEnvironment: {
    NODE_OPTIONS: [process.env.NODE_OPTIONS, "--conditions=source"].filter(Boolean).join(" "),
  },
});

async function isolateTerminalFixture(page: Page) {
  const daemonPort = getE2EDaemonPort(),
    metroPort = process.env.E2E_METRO_PORT;
  if (!metroPort || !/^\d+$/.test(metroPort) || metroPort === "6767" || metroPort === "6777")
    throw new Error("TERMINAL_E2E_REQUIRES_ISOLATED_METRO_PORT");
  const loopback = (url: URL) => ["localhost", "127.0.0.1"].includes(url.hostname);
  const fixturePort = (url: URL) => [daemonPort, metroPort].includes(url.port);
  await page.route(
    (url) => !loopback(url) || !fixturePort(url) || url.protocol !== "http:",
    (route) => route.abort(),
  );
  await page.routeWebSocket(
    (url) => !loopback(url) || !fixturePort(url) || url.protocol !== "ws:",
    (socket) => socket.close(),
  );
  const frames = await loadSessionMessageReaders();
  await page.routeWebSocket(
    (url) => loopback(url) && url.port === daemonPort && url.protocol === "ws:",
    (socket) => {
      const server = socket.connectToServer();
      socket.onMessage((message) => {
        const request = frames.client(message);
        let response: unknown;
        // Answer unrelated account usage before dispatch to the isolated daemon.
        if (request?.type === "usage.list_reports.request")
          response = {
            type: "usage.list_reports.response",
            payload: { requestId: request.requestId, reports: [] },
          };
        else if (request?.type === "provider.usage.list.request")
          response = {
            type: "provider.usage.list.response",
            payload: {
              requestId: request.requestId,
              providers: [],
              fetchedAt: "2026-10-16T00:00:00.000Z",
            },
          };
        else if (request?.type === "agent.resolve_usage_report.request")
          response = {
            type: "rpc_error",
            payload: {
              requestId: request.requestId,
              requestType: request.type,
              error: "Usage is unavailable in the terminal appearance fixture",
              code: "agent_resolve_usage_report_failed",
            },
          };
        if (response) socket.send(JSON.stringify({ type: "session", message: response }));
        else server.send(message);
      });
      server.onMessage((message) => socket.send(message));
    },
  );
}

for (const { width, theme } of [
  { width: 1100, theme: "dark" },
  { width: 390, theme: "light" },
] as const) {
  test(`terminal Appearance reviews and persists sparse edits at ${width}px in ${theme}`, async ({
    page,
    appearancePluginClient,
  }, info) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 1000 });
    await isolateTerminalFixture(page);
    if (width === 1100) {
      // Read-only witness for the reviewer's font-syntax hypothesis. Reuses this
      // already assigned browser page; no extra browser or product mutation.
      const syntaxWitness = await page.evaluate(() =>
        ["123", "1 Mono", ".", "-", "inherit", "Menlo", '"123"'].map((value) => {
          const family = `${value}, monospace`;
          const element = document.createElement("span");
          element.style.fontFamily = family;
          document.body.append(element);
          const assigned = element.style.fontFamily;
          const computed = getComputedStyle(element).fontFamily;
          element.remove();
          const context = document.createElement("canvas").getContext("2d")!;
          context.font = "12px monospace";
          context.font = `12px ${family}`;
          return {
            value,
            family,
            supports: CSS.supports("font-family", family),
            assigned,
            computed,
            canvasFont: context.font,
          };
        }),
      );
      await info.attach("terminal-font-syntax-witness", {
        body: JSON.stringify(syntaxWitness, null, 2),
        contentType: "application/json",
      });
    }
    await page.addInitScript((chosenTheme) => {
      const seedKey = "amble-e2e-terminal-appearance-seeded";
      if (localStorage.getItem(seedKey)) return;
      localStorage.setItem(
        "@amble:app-settings",
        JSON.stringify({
          theme: chosenTheme,
          language: "en",
          experienceMode: "developer",
          monoFontFamily: "monospace",
          codeFontSize: 12,
          terminalAppearance: { fontSize: 16, colors: { cursor: "#abcdef", red: "#aa0000" } },
        }),
      );
      localStorage.setItem(seedKey, "1");
    }, theme);
    await gotoAppShell(page);
    await approveClientPluginsInUi(page, ["terminal-appearance"]);
    await page.goto("/settings/appearance");
    await expect(page.getByTestId("settings-appearance-terminal")).toHaveCount(0);
    const extensionRoute = `/settings/hosts/${encodeURIComponent(getServerId())}/plugins/terminal-appearance/appearance`;
    await page.goto(extensionRoute);
    const section = page.getByTestId("settings-appearance-terminal");
    await expect(section).toBeVisible({ timeout: 30_000 });
    const family = section.getByTestId("terminal-appearance-fontFamily");
    async function setFont(field: "fontFamily" | "fontSize", value: string) {
      await section.getByTestId(`terminal-appearance-${field}`).click();
      if (!value) {
        await page
          .getByText(field === "fontFamily" ? "Follow code font" : "Follow code size", {
            exact: true,
          })
          .last()
          .click();
      } else {
        await page
          .getByPlaceholder(field === "fontFamily" ? "Search fonts" : "Search sizes")
          .fill(value);
        // A whole size in range is a listed option; anything else is offered as typed.
        const listed = field === "fontSize" && /^\d+$/.test(value);
        await page.getByText(listed ? `${value} px` : `Use "${value}"`, { exact: true }).click();
      }
    }
    const saveAppearance = section.getByRole("button", {
      name: "Save terminal appearance",
      exact: true,
    });
    const preview = section.getByTestId("terminal-appearance-preview");
    const storedAppearance = () =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem("@amble:app-settings") ?? "{}").terminalAppearance,
      );
    const previewFont = () =>
      preview
        .getByText("~/amble", { exact: false })
        .evaluate((element) => getComputedStyle(element).fontFamily);
    const beforeInvalidFamily = await storedAppearance();
    const inheritedFont = await previewFont();
    expect(inheritedFont).toMatch(/^monospace(?:,\s*monospace)*$/);
    expect(await page.evaluate((font) => CSS.supports("font-family", font), inheritedFont)).toBe(
      true,
    );
    for (const invalid of ["123", "1 Mono", ".", "-", "inherit"]) {
      await setFont("fontFamily", invalid);
      await saveAppearance.click();
      await expect(section.getByRole("alert").first()).toBeVisible();
      await expect(family).toContainText(invalid);
      expect(await storedAppearance()).toEqual(beforeInvalidFamily);
      expect(await previewFont()).toBe(inheritedFont);
    }
    for (const valid of ['"123"', "Шрифт Моно", "monospace"]) {
      await setFont("fontFamily", valid);
      await saveAppearance.click();
      await expect.poll(async () => (await storedAppearance()).fontFamily).toBe(valid);
      const computed = await previewFont();
      expect(computed).toContain(valid.replaceAll('"', ""));
      expect(computed).toContain("monospace");
      expect(await page.evaluate((font) => CSS.supports("font-family", font), computed)).toBe(true);
    }
    await setFont("fontFamily", "");
    await saveAppearance.click();
    await expect.poll(async () => (await storedAppearance()).fontFamily).toBeUndefined();
    await setFont("fontFamily", "Uncommitted Mono");
    await expect(family).toContainText("Uncommitted Mono");
    await setFont("fontFamily", "");
    const size = section.getByTestId("terminal-appearance-fontSize");
    await setFont("fontSize", "15px");
    await section.getByRole("button", { name: "Save terminal appearance", exact: true }).click();
    await expect(section.getByRole("alert").first()).toBeVisible();
    await setFont("fontSize", "15");
    await section.getByRole("button", { name: "Save terminal appearance", exact: true }).click();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            JSON.parse(localStorage.getItem("@amble:app-settings") ?? "{}").terminalAppearance
              ?.fontSize,
        ),
      )
      .toBe(15);
    await section.getByTestId("terminal-appearance-import-toggle").click();
    await section.locator('input[type="file"]').setInputFiles({
      name: "config",
      mimeType: "text/plain",
      buffer: Buffer.from("font-size=14\npalette=2=#0a6\ncommand=DO_NOT_DISPLAY"),
    });
    const config = section.getByTestId("terminal-appearance-config");
    await expect(config).toHaveValue("font-size=14\npalette=2=#0a6\ncommand=DO_NOT_DISPLAY");
    await section.getByRole("button", { name: "Review import", exact: true }).click();
    const review = section.getByTestId("terminal-appearance-review");
    await expect(review).toContainText("command is unsupported");
    await expect(review).not.toContainText("DO_NOT_DISPLAY");
    await config.fill("font-size=99");
    await expect(
      section.getByRole("button", { name: "Apply reviewed appearance", exact: true }),
    ).toHaveCount(0);
    await section.getByRole("button", { name: "Review import", exact: true }).click();
    await expect(
      section.getByRole("button", { name: "Apply reviewed appearance", exact: true }),
    ).toHaveCount(0);
    await config.fill("font-family=123\nfont-size=14");
    await section.getByRole("button", { name: "Review import", exact: true }).click();
    await expect(review).toContainText("invalid");
    await expect(
      section.getByRole("button", { name: "Apply reviewed appearance", exact: true }),
    ).toHaveCount(0);
    expect((await storedAppearance()).fontSize).toBe(15);
    await config.fill("font-size=14\npalette=2=#0a6");
    await section.getByRole("button", { name: "Review import", exact: true }).click();
    await section.getByRole("button", { name: "Apply reviewed appearance", exact: true }).click();
    await expect
      .poll(() =>
        page.evaluate(
          () => JSON.parse(localStorage.getItem("@amble:app-settings") ?? "{}").terminalAppearance,
        ),
      )
      .toEqual({
        fontSize: 14,
        colors: { cursor: "#abcdef", red: "#aa0000", green: "#00aa66" },
      });
    await page.reload();
    await expect(size).toContainText("14");
    await expect(page.getByTestId("terminal-appearance-preview")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await section.scrollIntoViewIfNeeded();
    await section.screenshot({
      path: info.outputPath(`terminal-appearance-${width}-${theme}.png`),
    });
    const beforeRemove = await storedAppearance();
    await appearancePluginClient.removePlugin("terminal-appearance");
    await expect(section).toHaveCount(0);
    expect(await storedAppearance()).toEqual(beforeRemove);
  });
}
