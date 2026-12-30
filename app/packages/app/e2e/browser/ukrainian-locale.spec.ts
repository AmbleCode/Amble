import { expect, test, type Page } from "../support/fixtures";
import { getE2EDaemonPort } from "../support/helpers/daemon-port";
import { loadSessionMessageReaders } from "../support/helpers/new-workspace";

test.use({
  e2eDaemonEnvironment: {
    NODE_OPTIONS: [process.env.NODE_OPTIONS, "--conditions=source"].filter(Boolean).join(" "),
  },
});

// Restrict both transports before navigation; answer usage RPCs before daemon dispatch.
async function isolateLocaleFixture(page: Page) {
  const frames = await loadSessionMessageReaders();
  const daemonPort = getE2EDaemonPort();
  const metroPort = process.env.E2E_METRO_PORT;
  if (!metroPort || !/^\d+$/.test(metroPort) || !/^\d+$/.test(daemonPort)) {
    throw new Error("Ukrainian acceptance requires explicit isolated fixture ports");
  }
  const allowed = (url: URL) =>
    ["localhost", "127.0.0.1"].includes(url.hostname) &&
    [daemonPort, metroPort].includes(url.port) &&
    ["http:", "https:", "ws:", "wss:"].includes(url.protocol);
  await page.route(
    (url) => !allowed(url),
    (route) => route.abort(),
  );
  await page.routeWebSocket(
    (url) => !allowed(url),
    (socket) => socket.close(),
  );
  await page.routeWebSocket(
    (url) => allowed(url) && url.port === daemonPort,
    (socket) => {
      const server = socket.connectToServer();
      socket.onMessage((message) => {
        const request = frames.client(message);
        let response: object | undefined;
        if (request?.type === "usage.list_reports.request") {
          response = {
            type: "usage.list_reports.response",
            payload: { requestId: request.requestId, reports: [] },
          };
        } else if (request?.type === "provider.usage.list.request") {
          response = {
            type: "provider.usage.list.response",
            payload: {
              requestId: request.requestId,
              providers: [],
              fetchedAt: "2026-10-16T00:00:00.000Z",
            },
          };
        } else if (request?.type === "agent.resolve_usage_report.request") {
          response = {
            type: "rpc_error",
            payload: {
              requestId: request.requestId,
              requestType: request.type,
              error: "Usage is unavailable in the Ukrainian fixture",
              code: "agent_resolve_usage_report_failed",
            },
          };
        }
        if (response) socket.send(JSON.stringify({ type: "session", message: response }));
        else server.send(message);
      });
      server.onMessage((message) => socket.send(message));
    },
  );
}

async function seedLocaleFixture(
  page: Page,
  initialTheme: "dark" | "light",
  initialSystemLocale: string,
) {
  await isolateLocaleFixture(page);
  await page.addInitScript(
    ({ theme, systemLocale }) => {
      Object.defineProperty(navigator, "languages", { get: () => [systemLocale] });
      Object.defineProperty(navigator, "language", { get: () => systemLocale });
      // Preserve the real settings save on reload rather than reseeding over it.
      if (!sessionStorage.getItem("amble-uk-locale-seeded")) {
        localStorage.setItem(
          "@amble:app-settings",
          JSON.stringify({ theme, language: "system", sendBehavior: "queue" }),
        );
        sessionStorage.setItem("amble-uk-locale-seeded", "1");
      }
    },
    { theme: initialTheme, systemLocale: initialSystemLocale },
  );
}

for (const { width, theme } of [
  { width: 1100, theme: "dark" },
  { width: 390, theme: "light" },
] as const) {
  test(`Ukrainian selection survives reload at ${width}px in ${theme}`, async ({ page }, info) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 950 });
    await seedLocaleFixture(page, theme, "en-US");
    // Default send is on Chat; the language menu is on General.
    await page.goto("/settings/chat");
    await expect(page.getByText("Default send", { exact: true }).first()).toBeVisible({
      timeout: 45_000,
    });
    await page.goto("/settings/general");
    await page.getByRole("button", { name: "System", exact: true }).click();
    const ukrainian = page.getByRole("menuitem", {
      name: "Українська - Ukrainian",
      exact: true,
    });
    await ukrainian.scrollIntoViewIfNeeded();
    await ukrainian.click();
    await expect(page.getByText("Мова застосунку", { exact: true })).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () => JSON.parse(localStorage.getItem("@amble:app-settings") ?? "{}").language,
        ),
      )
      .toBe("uk");
    await page.reload();
    await expect(page.getByRole("button", { name: "Українська", exact: true })).toBeVisible({
      timeout: 45_000,
    });
    await expect(page.getByText("Мова застосунку", { exact: true })).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
      ),
    ).toBe(true);
    await page.goto("/settings/chat");
    await expect(
      page.getByText("Надсилання за замовчуванням", { exact: true }).first(),
    ).toBeVisible({ timeout: 45_000 });
    await page.goto("/settings/general");
    await expect(page.getByRole("button", { name: "Українська", exact: true })).toBeVisible();
    await info.attach(`ukrainian-general-${width}-${theme}`, {
      body: await page.screenshot({
        path: info.outputPath(`ukrainian-general-${width}-${theme}.png`),
      }),
      contentType: "image/png",
    });
    // "/" opens New workspace; the Projects page has its own address.
    await page.goto("/open-project");
    if (width === 1100) {
      await expect(page.getByText("Ваші проєкти", { exact: true }).first()).toBeVisible({
        timeout: 45_000,
      });
      await expect(
        page.getByText("Продовжте попередню роботу або почніть нову.", { exact: true }),
      ).toBeVisible();
    } else {
      const library = page.getByTestId("library-screen");
      await expect(library).toBeVisible({ timeout: 45_000 });
      await expect(library.getByText("Проєктів ще немає", { exact: true })).toBeVisible();
      await expect(
        library.getByText("Додайте проєкт або відкрийте папку, щоб почати.", { exact: true }),
      ).toBeVisible();
      await expect(
        library.getByRole("button", { name: "Додати проєкт", exact: true }),
      ).toBeVisible();
      await expect(
        library.getByRole("button", { name: "Вибрати комп’ютер", exact: true }),
      ).toBeVisible();
    }
    await info.attach(`ukrainian-library-${width}-${theme}`, {
      body: await page.screenshot({
        path: info.outputPath(`ukrainian-library-${width}-${theme}.png`),
      }),
      contentType: "image/png",
    });
    await page.goto("/settings/general");
    await page.getByRole("button", { name: "Українська", exact: true }).click();
    await page.getByRole("menuitem", { name: "English - Англійська", exact: true }).click();
    await page.goto("/settings/chat");
    await expect(page.getByText("Default send", { exact: true }).first()).toBeVisible();
  });
}

test("system uk-UA selects Ukrainian while explicit English remains authoritative", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await seedLocaleFixture(page, "light", "uk-UA");
  // Default send is a chat setting; the language picker stays on General.
  await page.goto("/settings/chat");
  await expect(page.getByText("Надсилання за замовчуванням", { exact: true }).first()).toBeVisible({
    timeout: 45_000,
  });
  await page.goto("/settings/general");
  const system = page.getByRole("button", { name: "Системна", exact: true });
  await expect(system).toBeVisible({ timeout: 45_000 });
  await system.click();
  await page.getByRole("menuitem", { name: "English - Англійська", exact: true }).click();
  // The choice is saved asynchronously; navigating before it lands reloads in Ukrainian.
  await expect(page.getByRole("button", { name: "English", exact: true })).toBeVisible();
  await page.goto("/settings/chat");
  await expect(page.getByText("Default send", { exact: true }).first()).toBeVisible();
  await page.goto("/settings/general");
  await page.reload();
  await expect(page.getByRole("button", { name: "English", exact: true })).toBeVisible({
    timeout: 45_000,
  });
});
