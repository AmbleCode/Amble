import { expect, test, type Page } from "../support/fixtures";
import { getE2EDaemonPort } from "../support/helpers/daemon-port";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import { loadSessionMessageReaders } from "../support/helpers/new-workspace";

test.use({
  e2eDaemonEnvironment: {
    NODE_OPTIONS: [process.env.NODE_OPTIONS, "--conditions=source"].filter(Boolean).join(" "),
  },
});

const INLINE = String.raw`$\frac{a_b}{c^2}$`;

async function renderedMathSources(page: Page) {
  return page
    .getByTestId("assistant-message")
    .locator("[data-paseo-markdown-math-source]:has(svg)")
    .evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("data-paseo-markdown-math-source")),
    );
}

function isFixtureUrl(url: URL) {
  return (
    ["localhost", "127.0.0.1"].includes(url.hostname) &&
    [getE2EDaemonPort(), process.env.E2E_METRO_PORT].includes(url.port)
  );
}

// Local version of the existing stream gate, with unrelated quota RPCs answered
// before daemon dispatch so the fixture cannot consult installed provider accounts.
async function holdMathStream(page: Page, agentId: string) {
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
const SCREENSHOT_RESPONSE = String.raw`Inline math: $E = mc^2$ and $e^{i\pi} + 1 = 0$.

The quadratic formula:

$$
x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
$$

An integral:

$$
\int_0^\pi \sin(x)\,dx = 2
$$

A matrix:

$$
\begin{pmatrix}
1 & 2 \\
3 & 4
\end{pmatrix}
\begin{pmatrix}
x \\
y
\end{pmatrix}
=
\begin{pmatrix}
x + 2y \\
3x + 4y
\end{pmatrix}
$$`;
const SCREENSHOT_FORMULAS = [
  "$E = mc^2$",
  String.raw`$e^{i\pi} + 1 = 0$`,
  ...SCREENSHOT_RESPONSE.match(/\$\$[\s\S]*?\$\$/g)!,
];
const RESPONSE = [
  `Math **mixed prose** ${INLINE} after. Cost $5 and $10. echo $HOME:$PATH`,
  "",
  String.raw`\[\begin{aligned}f(x)&=\int_0^1 x^2\,dx\\&=\frac13\end{aligned}\]`,
  "",
  String.raw`Code stays literal: \(x\)`,
  "",
  "```tex",
  String.raw`\(not math\)`,
  "```",
  "",
  String.raw`Invalid \(\unknownAmbleCommand{a}\) stays readable.`,
  "",
  String.raw`\[\begin{matrix}${Array.from({ length: 35 }, (_, i) => `a_{${i}}`).join("&")}\end{matrix}\]`,
  "",
  SCREENSHOT_RESPONSE,
]
  .join("\n")
  .replace("Code stays literal: \\(x\\)", "Code stays literal: `\\(x\\)`");

for (const width of [1100, 390])
  for (const theme of ["light", "dark"]) {
    test(`math retains streaming, selection and theme at ${width}px in ${theme}`, async ({
      page,
      context,
    }, testInfo) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width, height: 950 });
      await page.addInitScript((chosenTheme) => {
        localStorage.setItem("@paseo:app-settings", JSON.stringify({ theme: chosenTheme }));
      }, theme);
      await page.routeWebSocket(
        (url) => !isFixtureUrl(url),
        (ws) => ws.close(),
      );
      await page.route(
        (url) => !isFixtureUrl(url),
        (route) => route.abort(),
      );
      const streaming = width === 1100 && theme === "light";
      const agent = await seedMockAgentWorkspace({
        repoPrefix: "math-markdown-",
        title: "Math Markdown",
        featureValues: streaming
          ? { mockStreamingAssistantResponse: RESPONSE, mockStreamingAssistantIntervalMs: 100 }
          : { mockAssistantResponse: RESPONSE },
      });
      const stream = await holdMathStream(page, agent.agentId);
      const external: string[] = [];
      page.on("request", (request) => {
        const url = new URL(request.url());
        if (
          !["localhost", "127.0.0.1"].includes(url.hostname) &&
          request.resourceType() === "image"
        )
          external.push(url.href);
      });
      try {
        await openAgentRoute(page, agent);
        await stream.waitForInitialTimeline();
        await agent.client.sendAgentMessage(agent.agentId, "Show math examples.");
        if (streaming) {
          await stream.showThrough(RESPONSE.slice(0, RESPONSE.indexOf(INLINE) + 4));
          await expect(page.getByTestId("assistant-message").first()).toContainText("mixed prose");
          await expect(page.locator("[data-paseo-markdown-math-source]")).toHaveCount(0);
        }
        stream.release();
        await agent.client.waitForFinish(agent.agentId, 90_000);
        const messages = page.getByTestId("assistant-message");
        const inline = messages.locator("[data-paseo-markdown-math-source]").first();
        await expect(inline).toBeVisible({ timeout: 30_000 });
        await expect(inline).toHaveAttribute("data-paseo-markdown-math-source", INLINE);
        await expect(messages.filter({ hasText: "Cost" })).toContainText("Cost $5 and $10.");
        await expect(messages.filter({ hasText: "Invalid" })).toContainText(
          String.raw`\(\unknownAmbleCommand{a}\)`,
        );
        await expect(messages.filter({ hasText: "Code stays literal" })).toContainText(
          String.raw`\(x\)`,
        );
        await expect(messages.locator('[data-paseo-markdown-tag="pre"]')).toContainText(
          String.raw`\(not math\)`,
        );
        const svg = inline.locator("svg");
        await expect(svg.locator("path").first()).toBeAttached();
        const prose = messages.locator("strong").first();
        expect(await svg.evaluate((el) => getComputedStyle(el).color)).toBe(
          await prose.evaluate((el) => {
            // A non-leaf formatting wrapper has no inherited text style; the
            // library supplies body color to its actual text leaves.
            const node = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
            if (!node?.parentElement) throw new Error("Expected rendered prose text");
            return getComputedStyle(node.parentElement).color;
          }),
        );
        const paragraph = messages.locator("p").filter({ hasText: "Cost" }).first();
        await paragraph.scrollIntoViewIfNeeded();
        expect(await paragraph.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        await paragraph.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const selection = window.getSelection()!;
          selection.removeAllRanges();
          selection.addRange(range);
        });
        await page.keyboard.press("ControlOrMeta+c");
        await expect
          .poll(async () =>
            (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n"),
          )
          .toBe(`Math **mixed prose** ${INLINE} after. Cost $5 and $10. echo $HOME:$PATH`);
        await page.evaluate(() => window.getSelection()?.removeAllRanges());
        for (const source of SCREENSHOT_FORMULAS) {
          await expect.poll(() => renderedMathSources(page)).toContain(source);
        }
        await expect(messages.locator("h1")).toHaveCount(0);
        const matrixSource = SCREENSHOT_FORMULAS.at(-1)!;
        const matrix = messages
          .locator("[data-paseo-markdown-math-source]")
          .filter({ has: page.locator("svg") })
          .last();
        await expect(matrix).toHaveAttribute("data-paseo-markdown-math-source", matrixSource);
        await matrix.scrollIntoViewIfNeeded();
        expect(
          await matrix.evaluate((el) => el.getBoundingClientRect().width <= window.innerWidth),
        ).toBe(true);
        await testInfo.attach(`matrix-${width}-${theme}`, {
          body: await page.screenshot({
            path: testInfo.outputPath(`matrix-${width}-${theme}.png`),
          }),
          contentType: "image/png",
        });
        await matrix.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const selection = window.getSelection()!;
          selection.removeAllRanges();
          selection.addRange(range);
        });
        console.log("PROBE", JSON.stringify(await matrix.evaluate((el) => {
          const sel = window.getSelection()!;
          const w = window as unknown as { probe: unknown[] };
          w.probe = [];
          document.addEventListener("copy", (e) => w.probe.push({ target: (e.target as Element).outerHTML?.slice(0, 200) ?? e.target?.toString(), prevented: e.defaultPrevented }), { once: true });
          return { collapsed: sel.isCollapsed, type: sel.type, text: sel.toString(), ranges: sel.rangeCount, anchor: (sel.anchorNode as Element)?.outerHTML?.slice(0, 200), us: getComputedStyle(el).userSelect, html: el.innerHTML.slice(0, 600), parents: el.parentElement?.parentElement?.outerHTML.slice(0, 300) };
        })));
        await page.keyboard.press("ControlOrMeta+c");
        console.log("PROBE2", JSON.stringify(await page.evaluate(() => (window as unknown as { probe: unknown[] }).probe)));
        await expect
          .poll(async () =>
            (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n"),
          )
          .toBe(matrixSource);
        await page.evaluate(() => window.getSelection()?.removeAllRanges());
        const examples = messages.filter({ hasText: "Inline math:" }).first();
        await examples.scrollIntoViewIfNeeded();
        await expect(page.getByText(/Reconnecting/, { exact: true })).toHaveCount(0);
        await testInfo.attach(`math-${width}-${theme}`, {
          body: await page.screenshot({ path: testInfo.outputPath(`math-${width}-${theme}.png`) }),
          contentType: "image/png",
        });
        expect(external).toEqual([]);
      } catch (error) {
        await testInfo.attach("failure-before-cleanup", {
          body: await page.screenshot(),
          contentType: "image/png",
        });
        throw error;
      } finally {
        stream.release();
        await agent.cleanup();
      }
    });
  }
