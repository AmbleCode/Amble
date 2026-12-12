import fs from "node:fs";
import path from "node:path";
import { test, expect } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { getServerId } from "../support/helpers/server-id";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";

const thinking = ["none", "low", "medium", "high", "xhigh"].map((id) => ({
  id,
  label: id,
  description: `Reasoning effort ${id}`,
  isDefault: id === "medium",
}));
const models = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `${prefix}-model-${i}`,
    label: `${prefix} model ${i}`,
    description: `Description of ${prefix} model ${i} with some pricing and context hints`,
    isDefault: i === 0,
    thinkingOptions: thinking,
  }));

test.use({
  e2eDaemonConfig: {
    version: 1,
    agents: {
      providers: {
        "claude-secondary": { extends: "claude", label: "Secondary Key", models: models("sec", 8) },
        "codex-geminitwins": { extends: "codex", label: "Secondaccount", enabled: false },
        "codex-plus": { extends: "codex", label: "Robinson - Plus", models: models("plus", 16) },
        "codex-full-a": {
          extends: "codex",
          label: "Full - Exampleaccount1",
          models: models("fulla", 113),
        },
        "codex-full-b": {
          extends: "codex",
          label: "Full - Secondaccount",
          models: models("fullb", 113),
        },
      },
    },
  },
});

interface ProfileNode {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
}
interface CpuProfile {
  nodes: ProfileNode[];
  samples?: number[];
  timeDeltas?: number[];
}

function summarize(profile: CpuProfile) {
  const byId = new Map<number, ProfileNode>();
  for (const node of profile.nodes) byId.set(node.id, node);
  const self = new Map<string, number>();
  let busy = 0;
  let idle = 0;
  let run = 0;
  let longest = 0;
  const samples = profile.samples ?? [];
  for (let i = 0; i < samples.length; i++) {
    const fn = byId.get(samples[i]!)!.callFrame;
    const dt = (profile.timeDeltas?.[i] ?? 0) / 1000;
    if (fn.functionName === "(idle)") {
      idle += dt;
      longest = Math.max(longest, run);
      run = 0;
      continue;
    }
    run += dt;
    busy += dt;
    const key = `${fn.functionName || "(anonymous)"} ${String(fn.url).split("/").slice(-2).join("/").slice(0, 80)}:${fn.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + dt);
  }
  longest = Math.max(longest, run);
  const top = [...self.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 25)
    .map(([fn, ms]) => ({ fn, selfMs: Math.round(ms * 10) / 10 }));
  return {
    busyMs: Math.round(busy),
    idleMs: Math.round(idle),
    longestBusyMs: Math.round(longest),
    top,
  };
}

test("profile: provider toggle in the real app shell", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoAppShell(page);
  await page.goto(buildSettingsHostSectionRoute(getServerId(), "ai"));
  await page.getByTestId("ai-agents-tab-agentSoftware").click();
  await expect(page.getByText("Your agents")).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(4000);

  const labels = await page
    .getByRole("switch")
    .filter({ visible: true })
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("aria-label") ?? ""));
  console.log(`PTF switches: ${JSON.stringify(labels)}`);
  console.log(
    `PTF rows text: ${JSON.stringify(
      (
        await page
          .getByTestId("host-page-providers-card")
          .innerText()
          .catch(() => "")
      ).slice(0, 1500),
    )}`,
  );

  await page.evaluate(() => {
    const w = window as unknown as { __long: number[]; __gap: number; __last: number };
    w.__long = [];
    w.__gap = 0;
    w.__last = performance.now();
    setInterval(() => {
      const now = performance.now();
      w.__gap = Math.max(w.__gap, now - w.__last - 50);
      w.__last = now;
    }, 50);
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) w.__long.push(Math.round(entry.duration));
    }).observe({ entryTypes: ["longtask"] });
  });

  let frames = 0;
  let bytes = 0;
  page.on("websocket", (socket) => {
    socket.on("framereceived", (f) => {
      frames += 1;
      bytes += typeof f.payload === "string" ? f.payload.length : f.payload.length;
    });
  });

  const cdp = await page.context().newCDPSession(page);
  const variant = process.env.PTF_LABEL ?? "final8";
  const out = "C:/work/provider-toggle-freeze/output/v019-release/perf-ptf";
  fs.mkdirSync(out, { recursive: true });
  const targets = labels.filter((l) =>
    /Full - Exampleaccount1|Full - Secondaccount|Robinson - Plus|Secondary/.test(l),
  );
  for (const round of ["off", "on", "off-b", "on-b"]) {
    const label = targets[round.endsWith("-b") ? 1 : 0] ?? labels[0];
    await page.evaluate(() => {
      const w = window as unknown as { __long: number[]; __gap: number };
      w.__long = [];
      w.__gap = 0;
    });
    frames = 0;
    bytes = 0;
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 100 });
    await cdp.send("Profiler.start");
    const t0 = Date.now();
    await page.getByRole("switch", { name: label }).first().click({ timeout: 20_000 });
    await page.waitForFunction(
      () => new Promise<boolean>((resolve) => requestAnimationFrame(() => resolve(true))),
      undefined,
      { timeout: 60_000 },
    );
    await page.waitForTimeout(3500);
    const { profile } = await cdp.send("Profiler.stop");
    await cdp.send("Profiler.disable");
    const stats = await page.evaluate(() => {
      const w = window as unknown as { __long: number[]; __gap: number };
      return { long: w.__long, gap: Math.round(w.__gap) };
    });
    const summary = {
      round,
      label,
      settleMs: Date.now() - t0,
      frames,
      bytes,
      ...stats,
      ...summarize(profile),
    };
    fs.writeFileSync(
      path.join(out, `e2e-${variant}-${round}.json`),
      JSON.stringify(summary, null, 2),
    );
    console.log(`PTF-E2E ${JSON.stringify({ ...summary, top: summary.top.slice(0, 10) })}`);
    // Turning on a provider that still needs setup offers it, over the list. Close it as a
    // person would before the next round.
    const setup = page.getByRole("dialog", { name: /^Set up / });
    if (await setup.isVisible()) {
      await setup.getByRole("button", { name: "Close", exact: true }).click();
      await expect(setup).toHaveCount(0);
    }
  }
});
