import type { BrowserContext, Locator, TestInfo } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { expect, test, type Page } from "../support/fixtures";
import { getE2EDaemonPort } from "../support/helpers/daemon-port";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import { loadSessionMessageReaders } from "../support/helpers/new-workspace";

test.use({
  e2eDaemonEnvironment: {
    NODE_OPTIONS: [process.env.NODE_OPTIONS, "--conditions=source"].filter(Boolean).join(" "),
  },
});

function isFixtureUrl(url: URL) {
  return (
    ["localhost", "127.0.0.1"].includes(url.hostname) &&
    [getE2EDaemonPort(), process.env.E2E_METRO_PORT].includes(url.port)
  );
}

// Local version of the existing stream gate, with unrelated quota RPCs answered
// before daemon dispatch so the fixture cannot consult installed provider accounts.
async function holdValidationStream(page: Page, agentId: string) {
  const frames = await loadSessionMessageReaders();
  const pending: Array<{ forward(): void; text: string }> = [];
  let holding = false;
  let released = false;
  let forwarded = "";
  let notifyFrame: (() => void) | undefined;
  let notifyInitial!: () => void;
  const initial = new Promise<void>((resolve) => {
    notifyInitial = resolve;
  });
  await page.routeWebSocket(
    (url) => isFixtureUrl(url) && url.port === getE2EDaemonPort(),
    (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((message) => {
        const request = frames.client(message);
        if (request?.type === "usage.list_reports.request") {
          ws.send(
            JSON.stringify({
              type: "session",
              message: {
                type: "usage.list_reports.response",
                payload: { requestId: request.requestId, reports: [] },
              },
            }),
          );
        } else if (request?.type === "provider.usage.list.request") {
          ws.send(
            JSON.stringify({
              type: "session",
              message: {
                type: "provider.usage.list.response",
                payload: {
                  requestId: request.requestId,
                  providers: [],
                  fetchedAt: "2026-10-16T00:00:00.000Z",
                },
              },
            }),
          );
        } else if (request?.type === "agent.resolve_usage_report.request") {
          ws.send(
            JSON.stringify({
              type: "session",
              message: {
                type: "rpc_error",
                payload: {
                  requestId: request.requestId,
                  requestType: request.type,
                  error: "Usage is unavailable in the math fixture",
                  code: "agent_resolve_usage_report_failed",
                },
              },
            }),
          );
        } else server.send(message);
      });
      server.onMessage((message) => {
        const session = frames.server(message);
        if (
          session?.type === "fetch_agent_timeline_response" &&
          session.payload.agentId === agentId
        )
          notifyInitial();
        const event =
          session?.type === "agent_stream" && session.payload.agentId === agentId
            ? session.payload.event
            : null;
        const text =
          event?.type === "timeline" && event.item.type === "assistant_message"
            ? event.item.text
            : "";
        if (text) holding = true;
        if (holding && !released) {
          pending.push({ forward: () => ws.send(message), text });
          notifyFrame?.();
        } else ws.send(message);
      });
    },
  );
  return {
    waitForInitialTimeline: () => initial,
    async showThrough(prefix: string) {
      while (forwarded.length < prefix.length) {
        const frame = pending.shift();
        if (!frame) {
          await new Promise<void>((resolve) => {
            notifyFrame = resolve;
          });
          continue;
        }
        forwarded += frame.text;
        frame.forward();
      }
      expect(forwarded).toBe(prefix);
    },
    release() {
      released = true;
      for (const frame of pending.splice(0)) frame.forward();
    },
  };
}

const SOURCE_ATTRIBUTE = "data-paseo-markdown-math-source";
const INLINE = String.raw`\(x_1\)`;
const WIDE_INLINE = String.raw`\(${Array.from({ length: 30 }, (_, index) => `a_{${index}}`).join("+")}\)`;
const WIDE_DISPLAY = String.raw`\[\begin{matrix}${Array.from({ length: 35 }, (_, index) => `a_{${index}}`).join("&")}&\text{END}\end{matrix}\]`;
const INVALID = String.raw`\(\unknownAmbleMathCommand{a}\)`;
const LARGE_RESPONSE = [
  `Before ${INLINE} after.`,
  "",
  String.raw`**Readable math** \(\frac{a_b}{c^2}\) follows enlarged prose.`,
  "",
  `Long inline: ${WIDE_INLINE} end.`,
  "",
  WIDE_DISPLAY,
  "",
  `Invalid formula: ${INVALID} remains readable.`,
].join("\n");

async function capture(page: Page, info: TestInfo, label: string) {
  await expect(page.getByRole("alert").filter({ hasText: "Reconnecting to host" })).toHaveCount(0);
  await info.attach(label, {
    body: await page.screenshot({ path: info.outputPath(`${label}.png`) }),
    contentType: "image/png",
  });
}

async function withMathFixture(
  page: Page,
  info: TestInfo,
  options: { width: number; theme: string; response: string; streaming?: boolean },
  run: (
    session: Awaited<ReturnType<typeof seedMockAgentWorkspace>>,
    stream: Awaited<ReturnType<typeof holdValidationStream>>,
  ) => Promise<void>,
) {
  info.setTimeout(180_000);
  for (const protocol of ["http", "ws"]) {
    for (const port of [getE2EDaemonPort(), process.env.E2E_METRO_PORT]) {
      expect(isFixtureUrl(new URL(`${protocol}://example.invalid:${port}/`))).toBe(false);
      expect(isFixtureUrl(new URL(`${protocol}://127.0.0.1:${port}/`))).toBe(true);
    }
    expect(isFixtureUrl(new URL(`${protocol}://localhost:6767/`))).toBe(false);
  }
  await page.setViewportSize({ width: options.width, height: 1000 });
  await page.addInitScript((chosenTheme) => {
    localStorage.setItem(
      "@paseo:app-settings",
      JSON.stringify({ theme: chosenTheme, uiBaseFontSize: 14, contentFontSize: 21 }),
    );
  }, options.theme);
  await page.routeWebSocket(
    (url) => !isFixtureUrl(url),
    (ws) => ws.close(),
  );
  await page.route(
    (url) => !isFixtureUrl(url),
    (route) => route.abort(),
  );
  const agent = await seedMockAgentWorkspace({
    repoPrefix: "math-accessibility-",
    title: "Math visual validation",
    featureValues: options.streaming
      ? { mockStreamingAssistantResponse: options.response, mockStreamingAssistantIntervalMs: 400 }
      : { mockAssistantResponse: options.response },
  });
  const stream = await holdValidationStream(page, agent.agentId);
  try {
    await openAgentRoute(page, agent);
    await stream.waitForInitialTimeline();
    await agent.client.sendAgentMessage(agent.agentId, "Show the local math validation fixture.");
    await run(agent, stream);
  } catch (error) {
    await info.attach("failure-before-cleanup", {
      body: await page.screenshot(),
      contentType: "image/png",
    });
    throw error;
  } finally {
    stream.release();
    await agent.cleanup();
  }
}

async function readClipboardHtml(page: Page) {
  return page.evaluate(async () => {
    for (const item of await navigator.clipboard.read()) {
      if (!item.types.includes("text/html")) continue;
      const html = await (await item.getType("text/html")).text();
      return {
        html,
        text: new DOMParser().parseFromString(html, "text/html").body.textContent?.trim(),
      };
    }
    throw new Error("Expected text/html in the actual ClipboardItem");
  });
}

async function copySelected(
  page: Page,
  context: BrowserContext,
  expected: string,
  verifyHtml = false,
) {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.keyboard.press("ControlOrMeta+c");
  await expect
    .poll(async () =>
      (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n"),
    )
    .toBe(expected);
  if (verifyHtml) expect((await readClipboardHtml(page)).text).toBe(expected);
  await page.evaluate(() => window.getSelection()?.removeAllRanges());
}

async function selectSourcePart(source: Locator, start: number, end: number, mixed = false) {
  await source.evaluate(
    (element, selected) => {
      const range = document.createRange();
      if (selected.mixed) range.setStart(element.parentElement!, 0);
      else range.setStart(element.firstChild!, selected.start);
      range.setEnd(element.firstChild!, selected.end);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
    },
    { start, end, mixed },
  );
}

async function selectContents(locator: Locator) {
  await locator.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  });
}

async function expectSourceSelectionBoundaries(
  page: Page,
  context: BrowserContext,
  formula: Locator,
) {
  const expected = {
    before: "Before",
    after: "after.",
    beforeSvg: "Before",
    afterSvg: "after.",
    whole: INLINE,
    partial: INLINE,
  };
  for (const edge of ["before", "after", "beforeSvg", "afterSvg", "whole", "partial"] as const) {
    await formula.evaluate((element, selectionEdge) => {
      const range = document.createRange();
      const group = element.parentElement!;
      if (selectionEdge === "before") {
        range.setStart(group, 0);
        range.setEnd(element, 0);
      }
      if (selectionEdge === "after") {
        range.setStart(element, element.childNodes.length);
        range.setEnd(group, group.childNodes.length);
      }
      if (selectionEdge === "whole") range.selectNodeContents(element);
      if (selectionEdge === "partial") range.selectNode(element.querySelector("path")!);
      if (selectionEdge === "beforeSvg") {
        range.setStart(group, 0);
        range.setEnd(element.querySelector("svg")!, 0);
      }
      if (selectionEdge === "afterSvg") {
        const svg = element.querySelector("svg")!;
        range.setStart(svg, svg.childNodes.length);
        range.setEnd(group, group.childNodes.length);
      }
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
    }, edge);
    await copySelected(page, context, expected[edge]);
  }
}

async function proveDisplayEndReachable(formula: Locator) {
  const metrics = await formula.evaluate((element) => {
    const host = element as HTMLElement;
    const start = { width: host.clientWidth, scrollWidth: host.scrollWidth, left: host.scrollLeft };
    host.scrollLeft = host.scrollWidth;
    const svg = host.querySelector("svg")!;
    const hostBounds = host.getBoundingClientRect();
    const svgBounds = svg.getBoundingClientRect();
    return {
      ...start,
      end: host.scrollLeft,
      max: host.scrollWidth - host.clientWidth,
      endVisible: svgBounds.right <= hostBounds.right + 2 && svgBounds.right > hostBounds.left,
      ownerWidth: host.closest('[data-paseo-markdown-tag="p"]')?.clientWidth ?? host.clientWidth,
    };
  });
  expect(metrics.scrollWidth).toBeGreaterThan(metrics.width);
  expect(metrics.end).toBeGreaterThan(0);
  expect(Math.abs(metrics.end - metrics.max)).toBeLessThanOrEqual(2);
  expect(metrics.endVisible).toBe(true);
  expect(metrics.width).toBeLessThanOrEqual(metrics.ownerWidth);
  return metrics;
}

async function proveKeyboardScroll(page: Page, formula: Locator) {
  await formula.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => formula.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
}

async function proveResize(page: Page, formula: Locator) {
  await page.setViewportSize({ width: 420, height: 1000 });
  await expect.poll(() => formula.evaluate((element) => element.clientWidth)).toBeGreaterThan(300);
  await page.setViewportSize({ width: 320, height: 1000 });
  await expect
    .poll(() => formula.evaluate((element) => element.clientWidth))
    .toBeLessThanOrEqual(288);
  return proveDisplayEndReachable(formula);
}

for (const scenario of [
  { width: 320, theme: "light" },
  { width: 320, theme: "dark" },
  { width: 1100, theme: "dark" },
]) {
  test(`21px math content wraps and scrolls at ${scenario.width}px ${scenario.theme}`, async ({
    page,
    context,
  }, info) => {
    await withMathFixture(
      page,
      info,
      { ...scenario, response: LARGE_RESPONSE },
      async (agent, stream) => {
        stream.release();
        await agent.client.waitForFinish(agent.agentId, 30_000);
        const messages = page.getByTestId("assistant-message");
        await expect(messages.filter({ hasText: "Invalid formula" })).toContainText(INVALID);
        const first = messages.filter({ hasText: "Before" });
        const formula = first.locator(`[${SOURCE_ATTRIBUTE}]`).first();
        await expect(formula.locator("path").first()).toBeAttached();
        const font = await first.evaluate((element) => {
          const node = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode();
          return getComputedStyle(node!.parentElement!).fontSize;
        });
        expect(font).toBe("21px");
        const inlineParagraph = messages.filter({ hasText: "Long inline:" });
        const bounds = await inlineParagraph.evaluate((element) => ({
          width: element.clientWidth,
          content: element.scrollWidth,
        }));
        await capture(page, info, `large-${scenario.width}-${scenario.theme}-overview`);
        expect
          .soft(bounds.content, "Long inline math must stay within the conversation")
          .toBeLessThanOrEqual(bounds.width + 1);
        const longInline = inlineParagraph.locator(`[${SOURCE_ATTRIBUTE}]`).first();
        await expect(longInline.locator("path").first()).toBeAttached();
        await longInline.scrollIntoViewIfNeeded();
        await proveKeyboardScroll(page, longInline);
        const inlineMetrics = await proveDisplayEndReachable(longInline);
        await capture(page, info, `large-${scenario.width}-${scenario.theme}-inline-end`);
        await selectContents(longInline);
        await copySelected(page, context, WIDE_INLINE);
        const display = messages.locator(`[${SOURCE_ATTRIBUTE}]`).nth(3);
        await expect(display).toHaveAttribute(SOURCE_ATTRIBUTE, WIDE_DISPLAY);
        await display.scrollIntoViewIfNeeded();
        const metrics = await proveDisplayEndReachable(display);
        await info.attach("display-scroll-metrics", {
          body: JSON.stringify({ scenario, font, bounds, inlineMetrics, metrics }),
          contentType: "application/json",
        });
        await capture(page, info, `large-${scenario.width}-${scenario.theme}-scroll-end`);
        if (scenario.width === 320 && scenario.theme === "dark") {
          await first.scrollIntoViewIfNeeded();
          await expectSourceSelectionBoundaries(page, context, formula);
          await proveResize(page, longInline);
          await capture(page, info, "large-320-dark-after-resize");
        }
      },
    );
  });
}

test("delayed engine keeps copyable source and then renders the same formula", async ({
  page,
  context,
}, info) => {
  let release!: () => void;
  let requested!: () => void;
  const load = new Promise<void>((resolve) => {
    release = resolve;
  });
  const seen = new Promise<void>((resolve) => {
    requested = resolve;
  });
  await page.route(
    (url) => url.pathname.includes("mathjax-full"),
    async (route) => {
      requested();
      await load;
      await route.continue();
    },
  );
  const response = `Before ${INLINE} after.`;
  try {
    await withMathFixture(
      page,
      info,
      { width: 320, theme: "light", response },
      async (agent, stream) => {
        stream.release();
        await agent.client.waitForFinish(agent.agentId, 30_000);
        await seen;
        const message = page.getByTestId("assistant-message").first();
        await expect(message).toContainText(INLINE);
        await expect(message.locator("svg")).toHaveCount(0);
        await capture(page, info, "delayed-engine-readable-source");
        await selectContents(message);
        await copySelected(page, context, response, true);
        const source = message.locator(`[${SOURCE_ATTRIBUTE}]`);
        await selectSourcePart(source, 2, 5);
        await copySelected(page, context, "x_1", true);
        await selectSourcePart(source, 0, 3);
        await copySelected(page, context, String.raw`\(x`, true);
        await selectSourcePart(source, 0, 3, true);
        await copySelected(page, context, String.raw`Before \(x`, true);
        await writeFile(
          info.outputPath("delayed-clipboard-mime.json"),
          JSON.stringify(await readClipboardHtml(page), null, 2),
        );
        release();
        await expect(message.locator("path").first()).toBeAttached();
        await capture(page, info, "delayed-engine-complete");
      },
    );
  } finally {
    release();
  }
});

test("failed optional engine chunk leaves readable and copyable TeX", async ({
  page,
  context,
}, info) => {
  let aborted = 0;
  await page.route(
    (url) => url.pathname.includes("mathjax-full"),
    (route) => {
      aborted++;
      return route.abort("failed");
    },
  );
  const response = `Before ${INLINE} after.`;
  await withMathFixture(
    page,
    info,
    { width: 320, theme: "dark", response },
    async (agent, stream) => {
      stream.release();
      await agent.client.waitForFinish(agent.agentId, 30_000);
      const message = page.getByTestId("assistant-message").first();
      await expect.poll(() => aborted).toBeGreaterThan(0);
      await expect(message).toContainText(INLINE);
      await expect(message.locator("svg")).toHaveCount(0);
      await capture(page, info, "failed-engine-readable-source");
      await selectContents(message);
      await copySelected(page, context, response, true);
    },
  );
});

test("unfinished compact stream stays readable until its closing delimiter arrives", async ({
  page,
}, info) => {
  const response = `Before ${INLINE} after.`;
  await withMathFixture(
    page,
    info,
    { width: 320, theme: "dark", response, streaming: true },
    async (agent, stream) => {
      await stream.showThrough(response.slice(0, response.indexOf(INLINE) + 4));
      const message = page.getByTestId("assistant-message").first();
      await expect(message).toContainText("Before");
      await expect(message.locator("svg")).toHaveCount(0);
      await capture(page, info, "unfinished-compact-stream");
      stream.release();
      await agent.client.waitForFinish(agent.agentId, 30_000);
      await expect(message.locator("path").first()).toBeAttached();
      await capture(page, info, "finished-compact-stream");
    },
  );
});

test("oversized TeX stays bounded and copyable at enlarged compact text", async ({
  page,
  context,
}, info) => {
  const source = String.raw`\(${"x".repeat(4097)}\)`;
  const response = `Large source: ${source} end.`;
  await withMathFixture(
    page,
    info,
    { width: 320, theme: "light", response },
    async (agent, stream) => {
      stream.release();
      await agent.client.waitForFinish(agent.agentId, 30_000);
      const message = page.getByTestId("assistant-message").first();
      await expect(message).toContainText(source);
      await expect(message.locator("svg")).toHaveCount(0);
      expect
        .soft(await message.evaluate((element) => element.scrollWidth <= element.clientWidth + 1))
        .toBe(true);
      await message.scrollIntoViewIfNeeded();
      await capture(page, info, "oversized-compact-source");
      await selectContents(message);
      await copySelected(page, context, response, true);
    },
  );
});
