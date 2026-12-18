import { expect, test } from "../support/fixtures";
import { daemonWsRoutePattern } from "../support/helpers/daemon-port";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import { expectComposerVisible } from "../support/helpers/composer";

// The app never asks for a cached snapshot (0.2.5 did not either): history comes from one
// ordinary request.
for (const width of [1280, 390]) {
  test(`chat history loads from one uncached request at ${width}px`, async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 900 });
    const agent = await seedMockAgentWorkspace({
      repoPrefix: "host-chat-cache-",
      title: "Host chat cache",
    });
    const oldText = "Previously saved chat text: emit 1 coalesced agent stream updates";
    const newestText = "Newest authoritative message: emit 1 coalesced agent stream updates";
    const requests: Array<boolean | undefined> = [];
    try {
      await agent.client.sendAgentMessage(agent.agentId, oldText);
      await agent.client.waitForFinish(agent.agentId, 15_000);
      await agent.client.sendAgentMessage(agent.agentId, newestText);
      await agent.client.waitForFinish(agent.agentId, 15_000);
      await page.routeWebSocket(daemonWsRoutePattern(), (browser) => {
        const server = browser.connectToServer();
        browser.onMessage((raw) => {
          const envelope = JSON.parse(String(raw));
          const message = envelope.message ?? envelope;
          if (message.type === "fetch_agent_timeline_request" && message.agentId === agent.agentId)
            requests.push(message.preferCached);
          server.send(raw);
        });
        server.onMessage((raw) => browser.send(raw));
      });
      await openAgentRoute(page, agent);
      await expect(page.getByText(oldText, { exact: true })).toBeVisible();
      await expect(page.getByText(newestText, { exact: true })).toBeVisible();
      await expectComposerVisible(page);
      await expect(page.getByText("Updating messages", { exact: true })).toHaveCount(0);
      // This device holds nothing for the chat, so the one request accepts the host's saved copy.
      expect(requests).toEqual([true]);
      await page.screenshot({ path: testInfo.outputPath(`history-${width}.png`), fullPage: true });
    } finally {
      await agent.cleanup();
    }
  });
}

test("an older peer returns its ordinary authoritative tail with one request", async ({ page }) => {
  const agent = await seedMockAgentWorkspace({
    repoPrefix: "host-chat-old-peer-",
    title: "Older host",
  });
  let requests = 0;
  try {
    await page.routeWebSocket(daemonWsRoutePattern(), (browser) => {
      const server = browser.connectToServer();
      browser.onMessage((raw) => {
        const envelope = JSON.parse(String(raw));
        const message = envelope.message ?? envelope;
        if (message.type === "fetch_agent_timeline_request" && message.agentId === agent.agentId) {
          requests += 1;
          delete message.preferCached;
        }
        server.send(JSON.stringify(envelope));
      });
      server.onMessage((raw) => {
        if (typeof raw !== "string") {
          browser.send(raw);
          return;
        }
        const envelope = JSON.parse(raw);
        const message = envelope.message ?? envelope;
        if (message.type === "fetch_agent_timeline_response") {
          delete message.payload.cached;
          delete message.payload.cachedAt;
        }
        browser.send(JSON.stringify(envelope));
      });
    });
    await openAgentRoute(page, agent);
    await expectComposerVisible(page);
    await expect(page.getByText("Updating messages", { exact: true })).toHaveCount(0);
    expect(requests).toBe(1);
  } finally {
    await agent.cleanup();
  }
});
