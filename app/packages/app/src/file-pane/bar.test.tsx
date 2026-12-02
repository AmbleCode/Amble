/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FilePanelBar } from "./bar";

Object.assign(globalThis, { React });

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
vi.mock("@/components/ui/pane-content-toolbar", () => ({
  PaneContentToolbar: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/ui/segmented-control", () => ({
  SegmentedControl: () => null,
}));
vi.mock("@/components/ui/loading-spinner", () => ({
  LoadingSpinner: () => <span data-testid="spinner" />,
}));

afterEach(cleanup);

describe("FilePanelBar editor status", () => {
  test("clean shows an honest saved state with no fabricated timestamp", () => {
    const { getByText, queryByText } = render(<FilePanelBar size={120} editorStatus="clean" />);
    expect(getByText("panels.file.editor.saved")).toBeTruthy();
    expect(queryByText(/just now|saved to/i)).toBeNull();
  });

  test("dirty shows unsaved-changes text next to the dot", () => {
    const { getByText } = render(<FilePanelBar size={120} editorStatus="dirty" />);
    expect(getByText("panels.file.editor.unsavedChanges")).toBeTruthy();
  });

  test("saving shows a spinner and saving text", () => {
    const { getByText, getByTestId } = render(<FilePanelBar size={120} editorStatus="saving" />);
    expect(getByTestId("spinner")).toBeTruthy();
    expect(getByText("panels.file.editor.saving")).toBeTruthy();
  });

  test("error shows the save-failed state", () => {
    const { getByText } = render(<FilePanelBar size={120} editorStatus="error" />);
    expect(getByText("panels.file.editor.saveFailed")).toBeTruthy();
  });

  test("no editor status leaves the bar without a save claim", () => {
    const { queryByText } = render(<FilePanelBar size={120} />);
    expect(queryByText("panels.file.editor.saved")).toBeNull();
    expect(queryByText("panels.file.editor.unsavedChanges")).toBeNull();
  });
});
