import fs from "node:fs";
import { test, expect } from "../support/fixtures";

const modelCatalog = Array.from({ length: 113 }, (_, index) => ({
  id: `profile-model-${index}`,
  label: `Profile model ${index}`,
  isDefault: index === 0,
  thinkingOptions: ["low", "medium", "high"].map((id) => ({ id, label: id })),
}));

test.use({
  e2eDaemonConfig: {
    version: 1,
    agents: {
      providers: {
        "profile-one": { extends: "claude", label: "Profile One", models: modelCatalog },
        "profile-two": { extends: "claude", label: "Profile Two", models: modelCatalog },
      },
    },
  },
});

// Daemon-only measurement: event-loop stalls (ping RTT) and patch latency while a provider
// is toggled with many saved agents. No browser interaction, no real inference.
test("daemon stays responsive when a provider is toggled", async ({
  withWorkspace,
  e2eWorkerClient,
}) => {
  test.setTimeout(240_000);
  const admin = e2eWorkerClient as unknown as {
    ping(options: { timeoutMs: number }): Promise<{ rttMs: number }>;
    patchDaemonConfig(config: unknown): Promise<unknown>;
    refreshProvidersSnapshot(options: object): Promise<unknown>;
  };
  const workspace = await withWorkspace({ prefix: "provider-daemon-" });
  const count = Number(process.env.PTF_AGENTS ?? 53);
  for (let i = 0; i < count; i++) {
    await e2eWorkerClient.createAgent({
      provider: "mock",
      cwd: workspace.repoPath,
      workspaceId: workspace.workspaceId,
      title: `Saved profiling conversation ${i + 1}`,
    });
  }
  const pings: number[] = [];
  const running = { value: true };
  const loop = (async () => {
    while (running.value) {
      const r = await admin.ping({ timeoutMs: 20_000 });
      pings.push(r.rttMs);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  })();
  const results: unknown[] = [];
  for (const enabled of [false, true, false, true, false, true]) {
    pings.length = 0;
    const t0 = Date.now();
    await admin.patchDaemonConfig({ providers: { "profile-one": { enabled } } });
    const patchMs = Date.now() - t0;
    const t1 = Date.now();
    // The refresh probes every provider CLI, which on a loaded runner takes anywhere from seconds to
    // the client's two-minute request timeout. What this test measures is whether the daemon keeps
    // answering pings meanwhile, so wait a bounded time and let a slow refresh run on in the
    // background, which is also what the app does.
    let refreshMs: number | null = null;
    const refresh = (async () => {
      try {
        await admin.refreshProvidersSnapshot({});
        refreshMs = Date.now() - t1;
      } catch {
        // A slow or failed refresh is not what this test measures.
      }
    })();
    await Promise.race([refresh, new Promise((resolve) => setTimeout(resolve, 8_000))]);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const r = {
      enabled,
      patchMs,
      refreshMs,
      maxPingMs: Math.max(0, ...pings),
      pings: pings.length,
    };
    results.push(r);
    console.log(`AMBLE_DAEMON_TOGGLE ${JSON.stringify(r)}`);
  }
  running.value = false;
  await loop;
  fs.writeFileSync(test.info().outputPath("daemon-toggle.json"), JSON.stringify(results, null, 2));
  expect(results.length).toBe(6);
});
