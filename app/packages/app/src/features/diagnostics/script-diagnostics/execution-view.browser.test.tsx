import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, expect, test } from "vitest";
import { page } from "vitest/browser";
import { ScriptExecutionView, type ScriptExecutionViewData } from "./execution-view";
import { i18n as testI18n } from "@/i18n/i18next";

void testI18n;

const container = document.createElement("div");
container.style.cssText = "height:100vh; background:#fafafa";
document.body.append(container);
const root = createRoot(container);

const execution: ScriptExecutionViewData = {
  executionId: "run-1",
  scriptName: "backend",
  startedAt: Date.parse("2026-09-22T12:00:00Z"),
  endedAt: Date.parse("2026-09-22T12:00:02Z"),
  exitCode: 1,
  events: [
    { at: Date.parse("2026-09-22T12:00:00Z"), label: "Started" },
    { at: Date.parse("2026-09-22T12:00:02Z"), label: "Stopped", detail: "Exit code 1" },
  ],
  transcript: "npm install\nerror: missing dependency",
  transcriptTruncated: true,
};
const unavailableExecution: ScriptExecutionViewData = {
  ...execution,
  executionId: "run-2",
  transcript: null,
  transcriptTruncated: false,
};

afterEach(() => flushSync(() => root.render(null)));
afterAll(() => {
  root.unmount();
  container.remove();
});

test("a compact workspace panel keeps exact-run timeline and read-only terminal output visible", async () => {
  await page.viewport(390, 844);
  flushSync(() => root.render(<ScriptExecutionView execution={execution} />));
  await expect.element(page.getByTestId("script-execution-title")).toHaveTextContent("backend");
  await expect
    .element(page.getByTestId("script-execution-timeline"))
    .toHaveTextContent("Exit code 1");
  await expect
    .element(page.getByTestId("script-execution-transcript"))
    .toHaveTextContent("missing dependency");
  await expect.element(page.getByTestId("script-execution-truncated")).toBeVisible();
  const panel = document.querySelector('[data-testid="script-execution-terminal"]');
  expect(panel?.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
  await page.screenshot({ path: ".vitest-screenshots/script-execution-panel-390.png" });
});

test("missing transcript is explicit and never substituted by another execution", async () => {
  flushSync(() => root.render(<ScriptExecutionView execution={unavailableExecution} />));
  await expect.element(page.getByTestId("script-execution-transcript")).not.toBeInTheDocument();
  await expect
    .element(page.getByTestId("script-execution-terminal"))
    .toHaveTextContent("unavailable");
});
