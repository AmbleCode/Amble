/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SEND_BEHAVIOR_OPTIONS, SendBehaviorSelector } from "./index";

const layout = vi.hoisted(() => ({ compact: false }));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => layout.compact,
}));

vi.mock("react-i18next", () => {
  const labels: Record<string, string> = {
    "settings.general.defaultSend.label": "Default send behavior",
    "settings.general.defaultSend.options.interrupt": "Interrupt",
    "settings.general.defaultSend.options.steer": "Steer",
    "settings.general.defaultSend.options.queue": "Queue",
    "settings.general.defaultSend.descriptions.interrupt": "Interrupt while running",
    "settings.general.defaultSend.descriptions.steer": "Steer the active turn",
    "settings.general.defaultSend.descriptions.queue": "Queue behind the active turn",
  };
  return { useTranslation: () => ({ t: (key: string) => labels[key] ?? key }) };
});

afterEach(() => {
  cleanup();
  layout.compact = false;
});

it("orders the three send behaviors for the indicator", () => {
  expect(SEND_BEHAVIOR_OPTIONS.map((option) => option.value)).toEqual([
    "interrupt",
    "steer",
    "queue",
  ]);
});

it("shows every inline radio without expansion and applies the same controlled callback", () => {
  const onChange = vi.fn();
  const view = render(
    <SendBehaviorSelector value="steer" onChange={onChange} presentation="inline" />,
  );
  expect(view.getAllByRole("radio")).toHaveLength(3);
  expect(view.queryByTestId("composer-send-behavior-overflow")).toBeNull();
  expect(view.getByRole("radio", { name: "Steer" }).getAttribute("aria-checked")).toBe("true");
  fireEvent.click(view.getByRole("radio", { name: "Queue" }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith("queue");
});

it.each([false, true])("expands all modes inline (compact: %s)", (compact) => {
  layout.compact = compact;
  const onChange = vi.fn();
  const view = render(<SendBehaviorSelector value="steer" onChange={onChange} />);
  const trigger = view.getByRole("button", { name: "Mode: Steer" });
  expect(view.getAllByRole("button")).toHaveLength(1);
  expect(view.queryByRole("button", { name: "Queue" })).toBeNull();
  fireEvent.click(trigger);
  expect(onChange).not.toHaveBeenCalled();
  expect(view.getAllByRole("button")).toHaveLength(3);
  expect(view.queryByRole("dialog")).toBeNull();
  for (const option of SEND_BEHAVIOR_OPTIONS) {
    expect(
      view.getByTestId("composer-send-behavior").contains(view.getByTestId(option.testID)),
    ).toBe(true);
  }
  expect(view.getByRole("button", { name: "Steer" }).getAttribute("aria-selected")).toBe("true");
  fireEvent.click(view.getByRole("button", { name: "Queue" }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith("queue");
  expect(view.queryByRole("button", { name: "Queue" })).toBeNull();
  view.rerender(<SendBehaviorSelector value="queue" onChange={onChange} />);
  expect(view.getByRole("button", { name: "Mode: Queue" })).toBeTruthy();
});

it("collapses the options without changing the current mode", () => {
  const onChange = vi.fn();
  const view = render(<SendBehaviorSelector value="steer" onChange={onChange} />);
  fireEvent.click(view.getByRole("button", { name: "Mode: Steer" }));
  fireEvent.click(view.getByRole("button", { name: "Steer" }));
  expect(onChange).not.toHaveBeenCalled();
  expect(view.getByRole("button", { name: "Mode: Steer" }).getAttribute("aria-expanded")).toBe(
    "false",
  );
});

it("does not expand when disabled", () => {
  const view = render(<SendBehaviorSelector value="interrupt" onChange={vi.fn()} disabled />);
  fireEvent.click(view.getByRole("button", { name: "Mode: Interrupt" }));
  expect(view.queryByRole("button", { name: "Queue" })).toBeNull();
});

it("disables all expanded options when the control becomes disabled", () => {
  const onChange = vi.fn();
  const view = render(<SendBehaviorSelector value="interrupt" onChange={onChange} />);
  fireEvent.click(view.getByRole("button", { name: "Mode: Interrupt" }));
  view.rerender(<SendBehaviorSelector value="interrupt" onChange={onChange} disabled />);
  fireEvent.click(view.getByRole("button", { name: "Queue" }));
  expect(onChange).not.toHaveBeenCalled();
  expect(
    view.getAllByRole("button").every((button) => button.getAttribute("aria-disabled") === "true"),
  ).toBe(true);
});
