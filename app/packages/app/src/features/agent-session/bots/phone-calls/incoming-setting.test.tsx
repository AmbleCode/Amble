/** @vitest-environment jsdom */
/* eslint-disable react-perf/jsx-no-new-function-as-prop -- Stand-in controls for a test. */
import React, { type ReactNode } from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const memory = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => memory.get(key) ?? null,
    setItem: async (key: string, value: string) => void memory.set(key, value),
    removeItem: async (key: string) => void memory.delete(key),
  },
}));
vi.mock("react-native", () => ({
  View: ({ children, testID }: { children?: ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/ui/select-field", () => ({
  SelectField: (props: {
    label: string;
    value: string;
    hint: string;
    selectedDisplay: { label: string };
    options: Array<{ value: string; label: string; testID: string }>;
    onChange(value: string): void;
  }) => (
    <div>
      <span>{props.label}</span>
      <span data-testid="selected">{props.selectedDisplay.label}</span>
      <span>{props.hint}</span>
      {props.options.map((option) => (
        <button
          key={option.value}
          type="button"
          data-testid={option.testID}
          onClick={() => props.onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  ),
}));

import { IncomingCallSettingField } from "./incoming-setting";
import { useIncomingCallPrefsStore } from "./incoming-store";

beforeEach(() => {
  memory.clear();
  useIncomingCallPrefsStore.setState({ settings: {} });
});
afterEach(cleanup);

describe("When this Bot calls", () => {
  it("is Don't ring until the person chooses, and offers Don't ring and Ring", () => {
    const view = render(<IncomingCallSettingField botId="writer" />);
    expect(view.getByText("When this Bot calls")).toBeTruthy();
    expect(view.getByTestId("selected").textContent).toBe("Don't ring");
    expect(view.getByTestId("bot-settings-incoming-call-off").textContent).toBe("Don't ring");
    expect(view.getByTestId("bot-settings-incoming-call-ring").textContent).toBe("Ring");
    expect(view.getByText(/Amble must be open/)).toBeTruthy();
  });

  it("rings for this Bot only, and Don't ring is saved as a choice", () => {
    const view = render(<IncomingCallSettingField botId="writer" />);
    act(() => void fireEvent.click(view.getByTestId("bot-settings-incoming-call-ring")));
    expect(useIncomingCallPrefsStore.getState().settings).toEqual({ writer: "ring" });
    expect(view.getByTestId("selected").textContent).toBe("Ring");

    const other = render(<IncomingCallSettingField botId="editor" />);
    expect(other.getAllByTestId("selected")[1]!.textContent).toBe("Don't ring");

    act(() => void fireEvent.click(view.getAllByTestId("bot-settings-incoming-call-off")[0]!));
    expect(useIncomingCallPrefsStore.getState().settings).toEqual({ writer: "off" });
  });

  it("rings a Bot with call rules until the person chooses Don't ring", () => {
    const view = render(
      <IncomingCallSettingField botId="writer" callRules={["the build fails"]} />,
    );
    expect(view.getByTestId("selected").textContent).toBe("Ring");
    act(() => void fireEvent.click(view.getByTestId("bot-settings-incoming-call-off")));
    expect(view.getByTestId("selected").textContent).toBe("Don't ring");
  });

  it("is saved on this device and ignores unknown saved values", async () => {
    useIncomingCallPrefsStore.getState().setSetting("writer", "ring");
    await vi.waitFor(() => expect(memory.has("bot-incoming-calls")).toBe(true));
    expect(JSON.parse(memory.get("bot-incoming-calls")!).state.settings).toEqual({
      writer: "ring",
    });

    memory.set(
      "bot-incoming-calls",
      JSON.stringify({ state: { settings: { writer: "ring", editor: "always" } }, version: 1 }),
    );
    await useIncomingCallPrefsStore.persist.rehydrate();
    expect(useIncomingCallPrefsStore.getState().settings).toEqual({ writer: "ring" });
  });
});
