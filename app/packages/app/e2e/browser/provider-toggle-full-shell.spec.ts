import fs from "node:fs";
import path from "node:path";
import { test, expect } from "../support/fixtures";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { getServerId } from "../support/helpers/server-id";

const out = "C:/work/provider-toggle-freeze/output/v019-release/perf-ptf/full-shell-20261027";
const modelCatalog = Array.from({ length: 113 }, (_, index) => ({
  id: `profile-model-${index}`,
  label: `Profile model ${index}`,
  isDefault: index === 0,
  thinkingOptions: ["low", "medium", "high"].map((id) => ({ id, label: id })),
}));

// Synthetic model catalogs use only the development mock adapter. No real account,
// installed user profile, provider inference, or forked credentials are used.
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

test("provider toggle stays interactive in the full shell with 53 saved mock agents", async ({
  page,
  withWorkspace,
  e2eWorkerClient,
}) => {
  test.setTimeout(240_000);
  fs.mkdirSync(out, { recursive: true });
  const workspace = await withWorkspace({ prefix: "provider-profile-" });
  const ids: string[] = [];
  for (let index = 0; index < Number(process.env.PTF_AGENTS ?? 53); index++) {
    const agent = await e2eWorkerClient.createAgent({
      provider: "mock",
      cwd: workspace.repoPath,
      workspaceId: workspace.workspaceId,
      title: `Saved profiling conversation ${index + 1}`,
    });
    ids.push(agent.id);
  }
  expect((await e2eWorkerClient.fetchAgents()).entries.length).toBeGreaterThanOrEqual(
    Number(process.env.PTF_AGENTS ?? 53),
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await workspace.navigateTo();
  await page.goto(buildSettingsHostSectionRoute(getServerId(), "ai"));
  await page.getByTestId("ai-agents-tab-agentSoftware").click();
  const toggle = page.getByRole("switch", { name: "Enable Profile One", exact: true });
  await expect(toggle).toBeVisible({ timeout: 30_000 });
  const cdp = await page.context().newCDPSession(page);
  const samples: unknown[] = [];
  try {
    await cdp.send("Performance.enable");
    await page.evaluate(() => {
      const state = { gaps: [] as number[], longTasks: [] as number[], last: performance.now() };
      const timer = window.setInterval(() => {
        const now = performance.now();
        state.gaps.push(Math.max(0, now - state.last - 50));
        state.last = now;
      }, 50);
      const observer = new PerformanceObserver((list) => {
        state.longTasks.push(...list.getEntries().map((entry) => entry.duration));
      });
      observer.observe({ entryTypes: ["longtask"] });
      Object.assign(window, { __ambleToggleProfile: { state, timer, observer } });
    });
    for (const round of ["off", "on"]) {
      await page.evaluate(() => {
        const { state } = (
          window as unknown as {
            __ambleToggleProfile: { state: { gaps: number[]; longTasks: number[]; last: number } };
          }
        ).__ambleToggleProfile;
        state.gaps.length = 0;
        state.longTasks.length = 0;
        state.last = performance.now();
      });
      const before = await cdp.send("Performance.getMetrics");
      const start = performance.now();
      await toggle.click();
      const clickMs = performance.now() - start;
      await expect(toggle).toHaveAttribute("aria-checked", String(round === "on"));
      await page.waitForTimeout(1500);
      const stats = await page.evaluate(() => {
        const { state } = (
          window as unknown as {
            __ambleToggleProfile: { state: { gaps: number[]; longTasks: number[] } };
          }
        ).__ambleToggleProfile;
        return { maxTimerGapMs: Math.max(0, ...state.gaps), longTasksMs: [...state.longTasks] };
      });
      const after = await cdp.send("Performance.getMetrics");
      const values = (metrics: typeof before) =>
        Object.fromEntries(metrics.metrics.map(({ name, value }) => [name, value]));
      const previous = values(before);
      const current = values(after);
      const sample = {
        round,
        agentCount: ids.length,
        clickMs,
        ...stats,
        taskDurationMs: (current.TaskDuration - previous.TaskDuration) * 1000,
        heapUsedBytes: current.JSHeapUsedSize,
        nodes: current.Nodes,
      };
      samples.push(sample);
      fs.writeFileSync(path.join(out, "measurements.json"), JSON.stringify(samples, null, 2));
      console.log(`AMBLE_PROVIDER_TOGGLE ${JSON.stringify(sample)}`);
      await page.screenshot({ path: path.join(out, `${round}.png`) });
      expect(stats.maxTimerGapMs).toBeLessThan(2000);
      expect(Math.max(0, ...stats.longTasksMs)).toBeLessThan(2000);
    }
  } finally {
    await page
      .evaluate(() => {
        const profile = (
          window as unknown as {
            __ambleToggleProfile?: { timer: number; observer: PerformanceObserver };
          }
        ).__ambleToggleProfile;
        if (profile) {
          clearInterval(profile.timer);
          profile.observer.disconnect();
        }
        delete (window as unknown as { __ambleToggleProfile?: unknown }).__ambleToggleProfile;
      })
      .catch(() => undefined);
    await cdp.send("Performance.disable").catch(() => undefined);
    await cdp.detach();
  }
});
