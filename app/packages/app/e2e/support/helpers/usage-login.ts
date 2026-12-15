// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { UsageReport } from "@getpaseo/protocol/messages";
import { expect, type Page } from "@playwright/test";
import { expectPinnedUsage, pinRow, usageItem } from "./usage-sidebar-item";
import { connectNewWorkspaceDaemonClient } from "./new-workspace";
import { pluginRequirements } from "./plugin-fixture";

/** A real store-backed plugin on the worker's isolated daemon. */
type LoginReports = Array<{ harness: string; report: UsageReport }>;

/** Set `e2eUsageClockFile` to this in a spec that calls `advanceDaemonUsageClock`. */
export const usageClockFile = path.join(tmpdir(), `amble-e2e-usage-clock-${process.pid}`);

// The daemon answers a refresh from a good report for a minute, and leaves a rate-limited
// account alone for five. Past both without sleeping.
const PAST_REFRESH_FLOOR_MS = 61_000;
const PAST_RATE_LIMIT_WAIT_MS = 301_000;
let daemonClockAheadMs = 0;

async function setDaemonUsageClock(aheadMs: number) {
  daemonClockAheadMs = aheadMs;
  await writeFile(usageClockFile, String(aheadMs));
}

export async function passUsageRefreshFloor() {
  await setDaemonUsageClock(daemonClockAheadMs + PAST_REFRESH_FLOOR_MS);
}

export async function passUsageRateLimitWait() {
  await setDaemonUsageClock(daemonClockAheadMs + PAST_RATE_LIMIT_WAIT_MS);
}

/** How far ahead of the real time the daemon stamps a usage report fetched now. */
export function usageClockAheadMs() {
  return daemonClockAheadMs;
}

export async function installLoginUsage(initialReport: UsageReport | LoginReports) {
  const directory = await mkdtemp(path.join(tmpdir(), "usage-login-journey-"));
  const client = await connectNewWorkspaceDaemonClient({ ownProjects: false });
  const previous = await client.getDaemonConfig();
  const store = path.join(directory, "report.json");
  const setReport = (report: UsageReport | LoginReports) =>
    writeFile(store, JSON.stringify(report));
  const cleanup = async () => {
    try {
      // Removing the plugin drops its cached reports, so the next test starts on real time.
      await setDaemonUsageClock(0);
      await client.removePlugin("login-journey");
      await client.patchDaemonConfig({ pluginsEnabled: previous.config.pluginsEnabled ?? false });
    } finally {
      await client.close();
      await rm(directory, { recursive: true, force: true });
    }
  };
  try {
    await setReport(initialReport);
    await writeFile(
      path.join(directory, "paseo-plugin.json"),
      JSON.stringify({ id: "login-journey", requirements: pluginRequirements }),
    );
    await writeFile(
      path.join(directory, "index.server.ts"),
      `
import {readFile} from "node:fs/promises";
import {z} from "zod";
export default function contribute(server) {
  const read = async () => {
    const value = JSON.parse(await readFile(${JSON.stringify(store)}, "utf8"));
    return Array.isArray(value) ? value : [{harness: "Claude", report: value}];
  };
  server.registerUsageSource({id: "login-journey", label: "Claude", input: z.object({index: z.number()}),
    discover: async () => (await read()).map((login, index) => ({key: "account", harness: login.harness, input: {index}})),
    fetch: async ({index}) => (await read())[index].report,
  });
  return () => {};
}`,
    );
    await client.patchDaemonConfig({ pluginsEnabled: true });
    await client.installPluginSource({ source: directory });
    return { setReport, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

export async function refreshLoginUsage(page: Page) {
  await page.getByRole("button", { name: "Refresh Claude", exact: true }).click();
}

export async function hoverUsageWindow(page: Page, window: string) {
  await page
    .getByRole("checkbox", { name: new RegExp(`^Pin Claude ${window}, `) })
    .getByTestId(/usage-pin-glyph-/)
    .hover();
}

/** Exercises the built-in Codex adapter through the real plugin loader and daemon transport. */
export async function installCodexWindowUsage(payload: unknown) {
  const directory = await mkdtemp(path.join(tmpdir(), "usage-codex-windows-"));
  const client = await connectNewWorkspaceDaemonClient({ ownProjects: false });
  const previous = await client.getDaemonConfig();
  const cleanup = async () => {
    try {
      await client.removePlugin("codex-window-qa");
      await client.patchDaemonConfig({ pluginsEnabled: previous.config.pluginsEnabled ?? false });
    } finally {
      await client.close();
      await rm(directory, { recursive: true, force: true });
    }
  };
  try {
    const source = path.resolve(__dirname, "../../../../../plugins/codex-usage-source");
    await cp(path.join(source, "server"), path.join(directory, "server"), { recursive: true });
    await cp(path.join(source, "shared"), path.join(directory, "shared"), { recursive: true });
    await writeFile(
      path.join(directory, "auth.json"),
      JSON.stringify({ tokens: { access_token: "fixture-codex" } }),
    );
    await writeFile(path.join(directory, "payload.json"), JSON.stringify(payload));
    await writeFile(
      path.join(directory, "paseo-plugin.json"),
      JSON.stringify({ id: "codex-window-qa", requirements: pluginRequirements }),
    );
    await writeFile(
      path.join(directory, "index.server.ts"),
      `
import {readFile} from "node:fs/promises";
import {fetchUsage, discover} from "./server/usage.js";
import {inputSchema} from "./shared/input.js";
export default function contribute(server) {
  server.registerUsageSource({id: "codex-window-qa", label: "Codex", input: inputSchema,
    // Without the provider hint the card starts on, whether or not this machine has a Codex CLI.
    discover: async (scope) => (await discover(scope, {home: ${JSON.stringify(directory)}, env: {CODEX_HOME: ${JSON.stringify(directory)}}})).map(({provider, ...login}) => login),
    fetch: (input) => fetchUsage(input, async () => Response.json(JSON.parse(await readFile(${JSON.stringify(path.join(directory, "payload.json"))}, "utf8")))),
  });
  return () => {};
}`,
    );
    await client.patchDaemonConfig({ pluginsEnabled: true });
    await client.installPluginSource({ source: directory });
    return { cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

export async function expectCodexReportedWindows(page: Page, shape: "seven-day-only" | "Spark") {
  await expectPinnedUsage(page, ["11% wk"]);
  await expect(pinRow(page.locator("body"), "Codex", "Weekly")).toBeChecked();
  await expect(page.getByText("Session", { exact: true })).toHaveCount(0);
  if (shape === "Spark") {
    const fiveHour = pinRow(page.locator("body"), "Codex", "GPT-5.3-Codex-Spark · 5-hour");
    const weekly = pinRow(page.locator("body"), "Codex", "GPT-5.3-Codex-Spark · Weekly");
    await expect(fiveHour).not.toBeChecked();
    await expect(weekly).not.toBeChecked();
    await fiveHour.click();
    await expect(fiveHour).toBeChecked();
    await expect(usageItem(page)).toHaveAccessibleName(
      /Codex Weekly 11% used, Codex GPT-5.3-Codex-Spark · 5-hour 0% used/,
    );
  }
}

export async function expectLoginUsageFreshness(page: Page, text: string, compact: boolean) {
  const card = page.getByTestId("usage-report-login-journey:account");
  if (compact) {
    await expect(card.getByTestId("usage-freshness")).toHaveText(text);
    return;
  }
  // A tooltip opens when the pointer arrives, and a refresh click leaves it on the button.
  await page.mouse.move(0, 0);
  await card.getByRole("button", { name: "Refresh Claude", exact: true }).hover();
  await expect(page.getByTestId("usage-freshness-tooltip")).toHaveText(text);
  await page.mouse.move(0, 0);
}
