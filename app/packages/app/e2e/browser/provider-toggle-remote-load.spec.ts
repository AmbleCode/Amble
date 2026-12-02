// Reproduction harness for the remote provider-toggle freeze. The browser talks to the
// isolated e2e daemon through a proxy that delays every frame in each direction (a slow
// relay) and inflates provider snapshots to a large catalog. It toggles providers rapidly
// and records main-thread stalls and heap. Gated: PASEO_PROVIDER_TOGGLE_PERF_E2E=1.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "../support/fixtures";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import { daemonWsRoutePattern } from "../support/helpers/daemon-port";
import { getServerId } from "../support/helpers/server-id";
import { loadSessionMessageReaders } from "../support/helpers/new-workspace";
import { expectHostProvidersCard, openSettingsHost } from "../support/helpers/settings";

const enabled = process.env.PASEO_PROVIDER_TOGGLE_PERF_E2E === "1";
const ONE_WAY_MS = Number(process.env.TOGGLE_ONE_WAY_MS ?? 750);
const TARGET_MODELS = Number(process.env.TOGGLE_MODELS ?? 300);
const TOGGLES = Number(process.env.TOGGLE_COUNT ?? 20);
const OUT = process.env.TOGGLE_OUT ?? "C:/work/output/provider-crash/e2e-repro.json";

test.skip(!enabled, "set PASEO_PROVIDER_TOGGLE_PERF_E2E=1 to run the toggle load reproduction");
test.setTimeout(Number(process.env.TOGGLE_TEST_TIMEOUT_MS ?? 4 * 60_000));

test("rapid provider toggles over a slow relay with a large catalog", async ({ page }) => {
  const frames = await loadSessionMessageReaders();
  const codec = (await import("@getpaseo/protocol/provider-snapshot-codec")) as {
    compactProviderSnapshot(entries: unknown[]): unknown;
    expandProviderSnapshot(snapshot: unknown): Array<{
      models?: Array<Record<string, unknown>>;
    }>;
  };
  const counts = { fromServer: 0, toServer: 0, inflated: 0, rewriteErrors: 0 };
  const errors: string[] = [];
  const byType: Record<string, number> = {};
  const inflate = (entries: Array<{ models?: Array<Record<string, unknown>> }>) => {
    const withModels = entries.filter((entry) => entry.models?.length);
    const have = withModels.reduce((n, entry) => n + (entry.models?.length ?? 0), 0);
    if (!withModels.length || have >= TARGET_MODELS) return entries;
    const per = Math.ceil((TARGET_MODELS - have) / withModels.length);
    for (const entry of withModels) {
      const base = entry.models!;
      const extra = Array.from({ length: per }, (_, i) => ({
        ...base[i % base.length],
        id: `${String(base[i % base.length]!.id)}-x${i}`,
        label: `${String(base[i % base.length]!.label ?? "Model")} variant ${i}`,
        description: "A representative model description for the catalog. ".repeat(3),
      }));
      entry.models = [...base, ...extra];
    }
    counts.inflated += 1;
    return entries;
  };
  if (!process.env.TOGGLE_PASSTHROUGH)
    await page.routeWebSocket(daemonWsRoutePattern(), (browser) => {
      const server = browser.connectToServer();
      browser.onMessage((message) => {
        counts.toServer += 1;
        // The page knows the inflated hash; the daemon only knows its own.
        const text = typeof message === "string" ? message.replaceAll('~big"', '"') : message;
        setTimeout(() => server.send(text), ONE_WAY_MS);
      });
      server.onMessage((message) => {
        counts.fromServer += 1;
        let out = message;
        try {
          const parsed = frames.server(message);
          if (parsed) byType[parsed.type] = (byType[parsed.type] ?? 0) + 1;
          if (
            parsed &&
            (parsed.type === "get_providers_snapshot_response" ||
              parsed.type === "providers_snapshot_update")
          ) {
            const payload = (parsed as { payload: Record<string, unknown> }).payload;
            if (typeof payload.snapshotHash === "string") payload.snapshotHash += "~big";
            if (payload.compactSnapshot) {
              const entries = inflate(codec.expandProviderSnapshot(payload.compactSnapshot));
              payload.compactSnapshot = codec.compactProviderSnapshot(entries);
            }
            out = JSON.stringify({ type: "session", message: parsed });
          }
        } catch (error) {
          counts.rewriteErrors += 1;
          if (errors.length < 3) errors.push(String(error).slice(0, 300));
          out = message;
        }
        setTimeout(() => browser.send(out), ONE_WAY_MS);
      });
    });
  await page.addInitScript(() => {
    const perf = { longTasks: 0, longTaskMs: 0, longTaskMaxMs: 0, heapMaxMb: 0, frameGapMaxMs: 0 };
    (window as unknown as { __perf: typeof perf }).__perf = perf;
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          perf.longTasks += 1;
          perf.longTaskMs += entry.duration;
          perf.longTaskMaxMs = Math.max(perf.longTaskMaxMs, entry.duration);
        }
      }).observe({ entryTypes: ["longtask"] });
    } catch {}
    let last = performance.now();
    const frame = (now: number) => {
      perf.frameGapMaxMs = Math.max(perf.frameGapMaxMs, now - last);
      last = now;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    setInterval(() => {
      const memory = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      if (memory) perf.heapMaxMb = Math.max(perf.heapMaxMb, memory.usedJSHeapSize / 1048576);
    }, 1000);
  });

  const serverId = getServerId();
  await gotoAppShell(page);
  await openSettings(page);
  await openSettingsHost(page, serverId);
  await expectHostProvidersCard(page, serverId);
  const switches = page.getByRole("switch");
  await expect(switches.first()).toBeVisible({ timeout: 60_000 });
  const switchCount = await switches.count();
  const readPerf = () =>
    page.evaluate(() => (window as unknown as { __perf: Record<string, number> }).__perf);
  const baseline = await readPerf();

  const started = Date.now();
  let stalled = false;
  for (let i = 0; i < TOGGLES; i += 1) {
    const target = switches.nth(i % Math.min(switchCount, 4));
    await target.click({ timeout: 30_000 });
    await page.waitForTimeout(250);
  }
  // The renderer must still answer after the burst settles.
  // A hung renderer never rejects evaluate(); race it against a deadline.
  await Promise.race([
    page.evaluate(() => 1).then(() => undefined),
    new Promise<void>((resolve) =>
      setTimeout(() => {
        stalled = true;
        resolve();
      }, 15_000),
    ),
  ]);
  await page.waitForTimeout(ONE_WAY_MS * 6);
  const after = await readPerf().catch(() => null);
  mkdirSync(path.dirname(OUT), { recursive: true });
  writeFileSync(
    OUT,
    JSON.stringify(
      {
        variables: { ONE_WAY_MS, TARGET_MODELS, TOGGLES, switchCount },
        wallMs: Date.now() - started,
        stalled,
        baseline,
        after,
        counts,
        byType,
        errors,
      },
      null,
      1,
    ),
  );
  expect(stalled).toBe(false);
});
