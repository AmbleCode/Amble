/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { i18n } from "@/i18n/i18next";

vi.mock("@/components/ui/button", () => ({
  Button: ({
    onPress,
    testID,
    children,
  }: {
    onPress?: () => void;
    testID?: string;
    children?: React.ReactNode;
  }) => (
    <button type="button" data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/text-input", () => ({
  EditingTextInput: ({
    onChangeText,
    testID,
    initialValue,
  }: {
    onChangeText?: (text: string) => void;
    testID?: string;
    initialValue?: string;
  }) => (
    <input
      data-testid={testID}
      defaultValue={initialValue}
      onChange={(event) => onChangeText?.(event.target.value)}
    />
  ),
}));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ children, testID }: { children?: React.ReactNode; testID?: string }) => (
    <section data-testid={testID}>{children}</section>
  ),
}));

import { ScriptCatalog, type ScriptDiscovery } from "./script-catalog";

const discovery: ScriptDiscovery = {
  scripts: {
    build: { command: "npm run build" },
    lint: { command: "npm run lint" },
    dev: { command: "npm run dev" },
  },
  suggestedNames: ["dev"],
};

beforeEach(async () => {
  await i18n.changeLanguage("en");
});
afterEach(cleanup);

test("renders nothing for an older host or an empty catalog", () => {
  const none = render(
    <ScriptCatalog discovery={undefined} selectedNames={[]} onSelect={vi.fn()} />,
  );
  expect(none.queryByTestId("script-catalog")).toBeNull();
  const empty = render(
    <ScriptCatalog
      discovery={{ scripts: {}, suggestedNames: [] }}
      selectedNames={[]}
      onSelect={vi.fn()}
    />,
  );
  expect(empty.queryByTestId("script-catalog")).toBeNull();
});

test("omits host-suggested defaults and names already in the draft, and selects an entry", () => {
  const onSelect = vi.fn();
  const view = render(
    <ScriptCatalog discovery={discovery} selectedNames={["lint "]} onSelect={onSelect} />,
  );
  expect(view.queryByText("dev")).toBeNull();
  expect(view.queryByText("lint")).toBeNull();
  expect(view.getByText("build")).toBeTruthy();
  fireEvent.click(view.getByTestId("script-catalog-add-build"));
  expect(onSelect).toHaveBeenCalledExactlyOnceWith("build", { command: "npm run build" });
});

test("search narrows the available list", () => {
  const view = render(
    <ScriptCatalog discovery={discovery} selectedNames={[]} onSelect={vi.fn()} />,
  );
  fireEvent.change(view.getByTestId("script-catalog-search"), { target: { value: "lin" } });
  expect(view.queryByText("build")).toBeNull();
  expect(view.getByText("lint")).toBeTruthy();
});
