import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { ScheduleCadence } from "@getpaseo/protocol/schedule/types";
import { CadenceEditor } from "./cadence-editor";
import { formatDateTime } from "@/utils/schedule-format";

vi.stubGlobal("React", React);
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  if (root) {
    act(() => root?.unmount());
  }
  container?.remove();
  root = null;
  container = null;
});

async function render(
  value: ScheduleCadence,
  onChange: (next: ScheduleCadence) => void,
  onTimeErrorChange?: (error: string | null) => void,
): Promise<void> {
  container = document.createElement("div");
  container.style.width = "420px";
  document.body.append(container);
  root = createRegistriesRoot(container);
  await act(async () => {
    root?.render(
      <CadenceEditor value={value} onChange={onChange} onTimeErrorChange={onTimeErrorChange} />,
    );
  });
}

test("a saved one-shot time is readable without recurring controls or mutation", async () => {
  const onChange = vi.fn();
  const onTimeErrorChange = vi.fn();
  await render({ type: "at", at: "2026-10-24T09:30:00-05:00" }, onChange, onTimeErrorChange);
  await expect
    .element(page.getByTestId("schedule-one-shot-time"))
    .toHaveTextContent(`Once at ${formatDateTime("2026-10-24T09:30:00-05:00")}`);
  for (const id of [
    "schedule-cadence-preset-trigger",
    "schedule-cadence-time",
    "schedule-cadence-timezone-trigger",
    "cadence-cron-expression",
    "schedule-cadence-cron-toggle",
  ]) {
    expect(page.getByTestId(id).query()).toBeNull();
  }
  expect(onChange).not.toHaveBeenCalled();
  expect(onTimeErrorChange).toHaveBeenLastCalledWith(null);
});

const DAILY: ScheduleCadence = {
  type: "cron",
  expression: "0 9 * * *",
  timezone: "Europe/Madrid",
};

test("a daily cadence leads with Repeat, Time and Time zone, raw cron hidden", async () => {
  await render(DAILY, vi.fn());
  await expect
    .element(page.getByTestId("schedule-cadence-preset-trigger"))
    .toHaveTextContent("Daily 9:00");
  await expect.element(page.getByTestId("schedule-cadence-time")).toHaveValue("09:00");
  await expect
    .element(page.getByTestId("schedule-cadence-timezone-trigger"))
    .toHaveTextContent("Europe/Madrid");
  // The raw expression is behind an explicit control for a recognized cadence.
  expect(page.getByTestId("cadence-cron-expression").query()).toBeNull();
  await page.getByTestId("schedule-cadence-cron-toggle").click();
  await expect.element(page.getByTestId("cadence-cron-expression")).toHaveValue("0 9 * * *");
});

test("editing Time rewrites the expression and keeps the stored zone", async () => {
  const onChange = vi.fn();
  await render(DAILY, onChange);
  await page.getByTestId("schedule-cadence-time").fill("18:30");
  expect(onChange).toHaveBeenLastCalledWith({
    type: "cron",
    expression: "30 18 * * *",
    timezone: "Europe/Madrid",
  });
  await page.getByTestId("schedule-cadence-cron-toggle").click();
  await expect.element(page.getByTestId("cadence-cron-expression")).toHaveValue("30 18 * * *");
});

test("an arbitrary expression is editable immediately and hides the Time control", async () => {
  await render({ type: "cron", expression: "*/5 * * * *", timezone: "Europe/Madrid" }, vi.fn());
  await expect
    .element(page.getByTestId("schedule-cadence-preset-trigger"))
    .toHaveTextContent("Custom cron");
  expect(page.getByTestId("schedule-cadence-time").query()).toBeNull();
  // Custom needs no reveal toggle; the expression is already shown.
  expect(page.getByTestId("schedule-cadence-cron-toggle").query()).toBeNull();
  await expect.element(page.getByTestId("cadence-cron-expression")).toHaveValue("*/5 * * * *");
});

test("typing a custom expression is reported verbatim, never rounded", async () => {
  const onChange = vi.fn();
  await render(DAILY, onChange);
  await page.getByTestId("schedule-cadence-cron-toggle").click();
  await page.getByTestId("cadence-cron-expression").fill("15 7 * * 2");
  expect(onChange).toHaveBeenLastCalledWith({
    type: "cron",
    expression: "15 7 * * 2",
    timezone: "Europe/Madrid",
  });
});

test("an out-of-range Time shows validation and never submits the old cron", async () => {
  const onChange = vi.fn();
  const onTimeErrorChange = vi.fn();
  await render(DAILY, onChange, onTimeErrorChange);
  await page.getByTestId("schedule-cadence-time").fill("25:99");

  await expect
    .element(page.getByTestId("schedule-cadence-time-field-error"))
    .toHaveTextContent("Enter a time like 09:00");
  // The Time edit never rewrites the cadence, so no onChange may claim it was accepted.
  expect(onChange).not.toHaveBeenCalled();
  expect(onTimeErrorChange).toHaveBeenLastCalledWith("Enter a time like 09:00");
  // The previous valid expression is untouched, not silently replaced by the rejected time.
  await page.getByTestId("schedule-cadence-cron-toggle").click();
  await expect.element(page.getByTestId("cadence-cron-expression")).toHaveValue("0 9 * * *");
});

test("a partial Time is rejected and cleared once a valid time is typed", async () => {
  const onChange = vi.fn();
  const onTimeErrorChange = vi.fn();
  await render(DAILY, onChange, onTimeErrorChange);
  await page.getByTestId("schedule-cadence-time").fill("12:");

  await expect.element(page.getByTestId("schedule-cadence-time-field-error")).toBeVisible();
  expect(onChange).not.toHaveBeenCalled();

  await page.getByTestId("schedule-cadence-time").fill("12:30");
  expect(onChange).toHaveBeenLastCalledWith({
    type: "cron",
    expression: "30 12 * * *",
    timezone: "Europe/Madrid",
  });
  expect(onTimeErrorChange).toHaveBeenLastCalledWith(null);
  expect(page.getByTestId("schedule-cadence-time-field-error").query()).toBeNull();
});

test.skip("a timezone-only edit leaves a custom expression byte-for-byte", async () => {
  const onChange = vi.fn();
  await render({ type: "cron", expression: "*/5 * * * *", timezone: "Europe/Madrid" }, onChange);
  await page.getByTestId("schedule-cadence-timezone-trigger").click();
  await expect.element(page.getByTestId("combobox-desktop-container")).toBeVisible();
  await page.getByTestId("schedule-cadence-timezone-option-UTC").click();
  expect(onChange).toHaveBeenLastCalledWith({
    type: "cron",
    expression: "*/5 * * * *",
    timezone: "UTC",
  });
  await expect.element(page.getByTestId("cadence-cron-expression")).toHaveValue("*/5 * * * *");
});
