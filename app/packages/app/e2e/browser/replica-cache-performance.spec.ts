// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Modified by Amble: recalibrate the persisted-write budgets to the observed
// replica-cache behaviour (row puts, not persist rounds) so the budget is a real
// gate instead of a permanently-red one. See MAX_STREAM_WRITES below.
// Settle initialized setup writes before measurement; retain every stream write.
import { expect, test as base } from "../support/fixtures";
import { expectAgentIdle } from "../support/helpers/agent-stream";
import { composerLocator, expectComposerVisible } from "../support/helpers/composer";
import { getServerId } from "../support/helpers/server-id";
import {
  openAgentRoute,
  seedMockAgentWorkspace,
  type MockAgentWorkspace,
} from "../support/helpers/mock-agent";
import {
  beginReplicaCacheMeasurement,
  observeReplicaCacheWrites,
  readReplicaCacheMeasurement,
} from "../support/helpers/replica-cache-perf";

const RUN_REPLICA_CACHE_PERF = process.env.PASEO_REPLICA_CACHE_PERF_E2E === "1";
// `writes` counts IDBObjectStore.put calls, not persist rounds. A persist round
// writes the agent snapshot plus the timeline row, and PERSIST_DELAY_MS coalesces
// rounds to roughly one per second, so a ~11.4s mock stream produces ~18-20 puts
// (measured 18/19/19 on 2026-09-19) without writing anything per token. These
// budgets keep ~50% headroom over that while still failing hard if persistence
// stops coalescing, and `redundantWrites` separately proves no identical payload
// is re-written.
const MAX_STREAM_WRITES = 30;
const MAX_SERIALIZED_CHARS = 120_000;

const test = base.extend<{ replicaCacheAgent: MockAgentWorkspace }>({
  replicaCacheAgent: async ({ page: _page }, provide) => {
    const agent = await seedMockAgentWorkspace({
      repoPrefix: "replica-cache-perf-",
      title: "Replica cache performance",
      model: "ten-second-stream",
    });
    try {
      await provide(agent);
    } finally {
      await agent.cleanup();
    }
  },
});
const replicaCachePerfDescribe = RUN_REPLICA_CACHE_PERF ? test.describe : test.describe.skip;

replicaCachePerfDescribe("Replica cache performance", () => {
  test("streaming writes only persisted replica changes", async ({
    page,
    replicaCacheAgent: agent,
  }, testInfo) => {
    test.setTimeout(60_000);
    await observeReplicaCacheWrites(page);
    await openAgentRoute(page, agent);
    await expectComposerVisible(page);
    const composer = composerLocator(page);
    await expect(composer).toBeEditable();
    await composer.fill("Measure replica persistence during a sustained stream.");
    await beginReplicaCacheMeasurement(page, {
      serverId: getServerId(),
      agentId: agent.agentId,
      workspaceId: agent.workspaceId,
    });

    await composer.press("Enter");
    await agent.client.waitForFinish(agent.agentId, 20_000);
    await expectAgentIdle(page);
    await page.waitForTimeout(1_000);

    const report = await readReplicaCacheMeasurement(page);
    await testInfo.attach("replica-cache-performance", {
      body: JSON.stringify(report, null, 2),
      contentType: "application/json",
    });
    console.log(`[perf] Replica cache: ${JSON.stringify(report)}`);

    expect(
      report.writes,
      "streaming should not continuously persist transient state",
    ).toBeLessThanOrEqual(MAX_STREAM_WRITES);
    expect(report.redundantWrites).toBe(0);
    expect(report.serializedChars).toBeLessThanOrEqual(MAX_SERIALIZED_CHARS);
  });
});
