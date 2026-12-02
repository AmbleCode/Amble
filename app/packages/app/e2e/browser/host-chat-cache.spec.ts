import { expect, test } from "../support/fixtures";
import { daemonWsRoutePattern } from "../support/helpers/daemon-port";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import { composerLocator, expectComposerVisible } from "../support/helpers/composer";

// The actual themed app and authenticated mock host run normally. This gate controls
// snapshot age and holds freshness independently of provider timing.
for (const width of [1280, 390]) {
  test(`host snapshot remains readable while fresh history is held at ${width}px`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 900 });
    const agent = await seedMockAgentWorkspace({
      repoPrefix: "host-chat-cache-",
      title: "Host chat cache",
    });
    const oldText = "Previously saved chat text: emit 1 coalesced agent stream updates";
    const newestText = "Newest authoritative message: emit 1 coalesced agent stream updates";
    let releaseFresh = () => {};
    const requests: Array<boolean | undefined> = [];
    let freshHeld = false;
    try {
      await agent.client.sendAgentMessage(agent.agentId, oldText);
      await agent.client.waitForFinish(agent.agentId, 15_000);
      const old = await agent.client.fetchAgentTimeline(agent.agentId, {
        direction: "tail",
        limit: 40,
        projection: "projected",
      });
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
        server.onMessage((raw) => {
          if (typeof raw !== "string") {
            browser.send(raw);
            return;
          }
          const envelope = JSON.parse(raw);
          const message = envelope.message ?? envelope;
          if (
            message.type !== "fetch_agent_timeline_response" ||
            message.payload?.agentId !== agent.agentId
          ) {
            browser.send(raw);
            return;
          }
          if (requests.length === 1) {
            Object.assign(message.payload, {
              entries: old.entries,
              epoch: old.epoch,
              window: old.window,
              startCursor: old.startCursor,
              endCursor: old.endCursor,
              hasOlder: old.hasOlder,
              hasNewer: false,
              cached: true,
              cachedAt: new Date().toISOString(),
            });
            browser.send(JSON.stringify(envelope));
          } else {
            freshHeld = true;
            releaseFresh = () => {
              browser.send(raw);
              releaseFresh = () => {};
            };
          }
        });
      });
      await openAgentRoute(page, agent);
      await expect.poll(() => freshHeld).toBe(true);
      await expect(page.getByText(oldText, { exact: true })).toBeVisible();
      await expect(page.getByText("Updating messages", { exact: true })).toBeVisible();
      await expect(page.getByText(newestText, { exact: true })).toHaveCount(0);
      await expectComposerVisible(page);
      const composer = composerLocator(page);
      await composer.fill("Preserve this draft through refresh");
      expect(requests).toEqual([true, false]);
      await page.screenshot({ path: testInfo.outputPath(`cached-${width}.png`), fullPage: true });
      releaseFresh();
      await expect(page.getByText(newestText, { exact: true })).toBeVisible();
      await expect(page.getByText("Updating messages", { exact: true })).toHaveCount(0);
      await expect(composer).toHaveValue("Preserve this draft through refresh");
      await expect(page.getByText(oldText, { exact: true })).toHaveCount(1);
      expect(requests).toEqual([true, false]);
      await page.screenshot({ path: testInfo.outputPath(`fresh-${width}.png`), fullPage: true });
    } finally {
      releaseFresh();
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
