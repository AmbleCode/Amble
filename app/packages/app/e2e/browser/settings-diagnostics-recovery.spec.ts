import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { buildSettingsSectionRoute } from "@/utils/host-routes";
import path from "node:path";

/**
 * Isolated acceptance for the Settings Help & diagnostics recovery surfaces. It seeds
 * disposable local error-history data through the real persisted schema, drives the real
 * app with the real theme, and proves the quick filter, technical details, local guidance
 * and redacted copy. It never uses real errors, providers or a real daemon.
 */

const ERROR_HISTORY_KEY = "amble-error-history-v1";
const AT = "2026-09-20T10:24:03.000Z";
const SHOTS = path.resolve(__dirname, "../../../../../output/library-feedback-worker/screenshots");

interface SeededEntry {
  id: string;
  code: string;
  severity: "info" | "warning" | "error" | "fatal";
  resolutionState: "open" | "retrying" | "resolved" | "dismissed" | "superseded";
  userMessage: string;
}

function entry(seed: SeededEntry) {
  return {
    id: seed.id,
    at: AT,
    deviceKind: "app",
    deviceId: "client:studio-mac",
    deviceLabel: "Studio Mac",
    code: seed.code,
    severity: seed.severity,
    projectId: null,
    sessionId: null,
    workspaceId: null,
    transport: "direct",
    resolutionState: seed.resolutionState,
    userMessage: seed.userMessage,
    context: {},
  };
}

const SEEDED_ENTRIES = [
  entry({
    id: "issue-open",
    code: "PREVIEW_DISCONNECTED",
    severity: "warning",
    resolutionState: "open",
    userMessage: "Could not reach https://secret.example/path. Check the computer and try again.",
  }),
  entry({
    id: "issue-resolved",
    code: "PREVIEW_ACCESS_REVOKED",
    severity: "error",
    resolutionState: "resolved",
    userMessage: "Access to this computer was revoked. Ask the owner to grant access again.",
  }),
];

const SEED_PAYLOAD = JSON.stringify({ state: { entries: SEEDED_ENTRIES }, version: 0 });

async function openDiagnostics(page: import("@playwright/test").Page) {
  await gotoAppShell(page);
  await page.goto(buildSettingsSectionRoute("about"));
  await expect(page.getByText("Recent issues").first()).toBeVisible({ timeout: 30_000 });
}

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(
    ({ key, payload }) => {
      localStorage.setItem(key, payload);
    },
    { key: ERROR_HISTORY_KEY, payload: SEED_PAYLOAD },
  );
});

test("drives the real Settings recovery cards at desktop", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await openDiagnostics(page);
  // The quick filter defaults to Unresolved, so only the open issue is shown on open.
  await expect(page.getByTestId("error-history-issue-issue-open")).toBeVisible();
  await expect(page.getByTestId("error-history-issue-issue-resolved")).toHaveCount(0);

  // Quick filter: All issues restores the resolved issue; Unresolved hides it again.
  await page.getByTestId("error-history-quick-all").click();
  await expect(page.getByTestId("error-history-issue-issue-resolved")).toBeVisible();
  await page.getByTestId("error-history-quick-unresolved").click();
  await expect(page.getByTestId("error-history-issue-issue-resolved")).toHaveCount(0);
  await expect(page.getByTestId("error-history-issue-issue-open")).toBeVisible();

  // Expand and read the technical details.
  await page.getByTestId("error-history-issue-toggle-issue-open").click();
  await page.getByTestId("error-history-tech-toggle-issue-open").click();
  await expect(page.getByTestId("error-history-tech-issue-open")).toContainText("PREVIEW_");

  // Settled real-theme capture without the copy toast (captured before the copy action).
  await page.screenshot({
    path: path.resolve(
      __dirname,
      "../../../../../output/ui-main-20260921/evidence/validation-screenshots/recovery-real-desktop.png",
    ),
  });

  // The guidance action surfaces the existing next-step toast.
  await page.getByTestId("error-history-guidance-issue-open").click();
  await expect(page.getByText("Retry the action that failed.").first()).toBeVisible();

  // Redacted copy: the URL in the message is stripped before it reaches the clipboard.
  await page.getByTestId("error-history-copy-issue-open").click();
  await expect(page.getByText("Error details copied").first()).toBeVisible();
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  expect(clipboard).toContain("[redacted-url]");
  expect(clipboard).not.toContain("secret.example");

  // The real theme resolves onto the card (no CSS-variable crash / transparent surface).
  const background = await page
    .getByTestId("error-history-issue-issue-open")
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(background).not.toBe("rgba(0, 0, 0, 0)");
  expect(pageErrors).toEqual([]);

  await page.screenshot({
    path: path.join(SHOTS, "acceptance-error-history-desktop-real-theme.png"),
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("keeps the recovery cards readable on a phone with enlarged text", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await openDiagnostics(page);
    await page.getByTestId("error-history-issue-toggle-issue-open").click();
    await page.getByTestId("error-history-tech-toggle-issue-open").click();
    await expect(page.getByTestId("error-history-tech-issue-open")).toContainText("PREVIEW_");

    // Enlarged text stands in for the Largest accessibility size on this real theme.
    await page.evaluate(() => {
      document.body.style.zoom = "1.3";
    });
    await expect(page.getByText("What to do next").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      (await page.evaluate(() => window.innerWidth)) + 1,
    );
    expect(pageErrors).toEqual([]);

    await page.screenshot({
      path: path.join(SHOTS, "acceptance-error-history-phone-largest-real-theme.png"),
    });
  });
});
