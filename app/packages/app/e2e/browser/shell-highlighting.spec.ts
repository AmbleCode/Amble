import { expect, test } from "../support/fixtures";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import { getE2EDaemonPort } from "../support/helpers/daemon-port";
import { holdAssistantStream } from "../support/helpers/agent-timeline-gate";

const shellCode = 'if true; then\n  echo "hello" # greeting\nfi';
const consoleCode = '$ echo "hello"\nhello\n$HOME is output';

for (const [width, colorScheme] of [
  [1100, "dark"],
  [390, "light"],
] as const) {
  test(`shell and console fences preserve source and copy at ${width}px`, async ({
    page,
    context,
  }, testInfo) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await page.addInitScript((theme) => {
      localStorage.setItem("@paseo:app-settings", JSON.stringify({ theme }));
    }, colorScheme);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const daemonPort = getE2EDaemonPort();
    await page.routeWebSocket(/ws:\/\/(?:localhost|127\.0\.0\.1):\d+\/ws/, async (socket) => {
      if (new URL(socket.url()).port === String(daemonPort)) socket.connectToServer();
      else await socket.close({ code: 1008, reason: "Only the isolated test host is allowed." });
    });
    const agent = await seedMockAgentWorkspace({
      repoPrefix: "shell-highlighting-",
      title: "Shell highlighting",
      featureValues: {
        mockStreamingAssistantResponse:
          `Shell commands:\n\n\`\`\`bash\n${shellCode}\n\`\`\`\n\n` +
          `Console transcript:\n\n\`\`\`console\n${consoleCode}\n\`\`\``,
        mockStreamingAssistantIntervalMs: 1,
      },
    });
    const stream = await holdAssistantStream(page, agent.agentId);
    try {
      // Register the fixture through the same project owner as Library's Add project action.
      expect((await agent.client.addProject(agent.cwd)).error).toBeNull();
      expect((await agent.client.fetchWorkspaces()).entries.map((entry) => entry.id)).toContain(
        agent.workspaceId,
      );
      await openAgentRoute(page, agent);
      await stream.waitForInitialTimeline();
      await agent.client.sendAgentMessage(agent.agentId, "Show shell commands and their output.");
      await agent.client.waitForFinish(agent.agentId, 30_000);
      stream.release();
      // The conversation virtualizes Markdown blocks as separate message surfaces.
      const message = page.getByTestId("assistant-message");
      const shell = message.locator('[data-paseo-markdown-language="bash"]');
      const console = message.locator('[data-paseo-markdown-language="console"]');
      const shellText = shell.locator('[data-paseo-markdown-tag="code"]').first();
      const consoleText = console.locator('[data-paseo-markdown-tag="code"]').first();
      await expect(shellText).toHaveText(shellCode);
      await expect(consoleText).toHaveText(consoleCode);
      const keyword = shell.getByText("if", { exact: true });
      const output = console.getByText("hello", { exact: true });
      await expect(keyword).toBeVisible();
      await expect(output).toBeVisible();
      expect(await keyword.evaluate((element) => getComputedStyle(element).color)).not.toBe(
        await output.evaluate((element) => getComputedStyle(element).color),
      );
      await shell.hover();
      await shell.getByRole("button", { name: "Copy code", exact: true }).click();
      // Windows' system clipboard exposes line breaks as CRLF.
      await expect
        .poll(async () =>
          (await page.evaluate(() => navigator.clipboard.readText())).replaceAll("\r\n", "\n"),
        )
        .toBe(shellCode);
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(shellText).toHaveText(shellCode);
      await expect(consoleText).toHaveText(consoleCode);
      await expect(keyword).toBeVisible();
      await expect(output).toBeVisible();
      // The compact composer folds the model label away; the selector itself proves this
      // agent's controls survived the reload there.
      await expect(
        page.getByTestId("combined-model-selector").filter({ visible: true }).first(),
      ).toBeVisible();
      if (width >= 900)
        await expect(
          page.getByTestId("combined-model-selector").filter({ visible: true }).first(),
        ).toContainText("e2e-fast-stream");
      await expect(page.getByText("Reconnecting to host", { exact: true })).toBeHidden();
      await expect(page.getByText("Updating messages", { exact: true })).toBeHidden();
      await page.screenshot({ path: testInfo.outputPath(`shell-${colorScheme}-${width}.png`) });
    } catch (error) {
      await testInfo.attach("rendered-message-before-cleanup", {
        body: await page
          .getByTestId("assistant-message")
          .evaluateAll((elements) => elements.map((element) => element.outerHTML).join("\n")),
        contentType: "text/html",
      });
      await page.screenshot({ path: testInfo.outputPath("before-cleanup.png") });
      throw error;
    } finally {
      stream.release();
      await agent.cleanup();
    }
  });
}
