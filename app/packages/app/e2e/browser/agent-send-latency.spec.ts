import { expect, test as base, type Page } from "../support/fixtures";
import { expectComposerVisible, submitMessage } from "../support/helpers/composer";
import { expectAgentIdle } from "../support/helpers/agent-stream";
import {
  openAgentRoute,
  seedMockAgentWorkspace,
  type MockAgentWorkspace,
} from "../support/helpers/mock-agent";

// Measures the app's own overhead between pressing Enter and the first visible agent
// activity. The provider is the built-in mock, so this deliberately excludes model
// time-to-first-token: it is the floor Amble adds on top of whatever the model does.
const RUN_AGENT_SEND_PERF = process.env.PASEO_AGENT_SEND_PERF_E2E === "1";
const FIRST_ACTIVITY_BUDGET_MS = 2_500;
const SAMPLE_COUNT = 3;

const test = base.extend<{ sendLatencyAgent: MockAgentWorkspace }>({
  sendLatencyAgent: async ({ page: _page }, provide) => {
    const agent = await seedMockAgentWorkspace({
      repoPrefix: "agent-send-latency-",
      title: "Agent send latency",
      model: "e2e-fast-stream",
    });
    try {
      await provide(agent);
    } finally {
      await agent.cleanup();
    }
  },
});

const sendLatencyDescribe = RUN_AGENT_SEND_PERF ? test.describe : test.describe.skip;

interface SendLatencyState {
  start: number | null;
  firstActivity: number | null;
}

declare global {
  interface Window {
    __agentSendLatency?: SendLatencyState;
  }
}

/** Wraps Enter and the first new agent node so both timestamps share the page clock. */
async function measureSendToFirstActivity(page: Page, prompt: string): Promise<number> {
  await page.evaluate(() => {
    const state: SendLatencyState = { start: null, firstActivity: null };
    window.__agentSendLatency = state;
    const activitySelector =
      '[data-testid="turn-working-indicator"], [data-testid="assistant-message"]';
    const baseline = document.querySelectorAll(activitySelector).length;

    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Enter" && state.start === null) {
          state.start = performance.now();
        }
      },
      true,
    );

    const observer = new MutationObserver(() => {
      if (state.start === null || state.firstActivity !== null) return;
      if (document.querySelectorAll(activitySelector).length > baseline) {
        state.firstActivity = performance.now();
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });

  await submitMessage(page, prompt);

  const deadline = Date.now() + 30_000;
  let latency: number | null = null;
  while (Date.now() < deadline) {
    latency = await page.evaluate(() => {
      const state = window.__agentSendLatency;
      if (!state || state.start === null || state.firstActivity === null) return null;
      return state.firstActivity - state.start;
    });
    if (latency !== null) break;
    await page.waitForTimeout(20);
  }
  if (latency === null) throw new Error("No agent activity appeared after send");
  return Math.round(latency);
}

sendLatencyDescribe("Agent send latency", () => {
  test("first agent activity appears promptly after send", async ({
    page,
    sendLatencyAgent: agent,
  }, testInfo) => {
    test.setTimeout(120_000);
    await openAgentRoute(page, agent);
    await expectComposerVisible(page);

    const samples: number[] = [];
    for (let index = 0; index < SAMPLE_COUNT; index += 1) {
      samples.push(await measureSendToFirstActivity(page, `Latency probe ${index + 1}`));
      if (index < SAMPLE_COUNT - 1) {
        await expectAgentIdle(page, 60_000);
      }
    }

    const report = {
      provider: "mock",
      sampleCount: samples.length,
      firstActivityMs: samples,
      maxMs: Math.max(...samples),
    };
    await testInfo.attach("agent-send-latency", {
      body: JSON.stringify(report, null, 2),
      contentType: "application/json",
    });
    console.log(`[perf] Agent send latency: ${JSON.stringify(report)}`);

    expect(
      Math.max(...samples),
      "first agent activity should appear within the Amble-side budget",
    ).toBeLessThanOrEqual(FIRST_ACTIVITY_BUDGET_MS);
  });
});
