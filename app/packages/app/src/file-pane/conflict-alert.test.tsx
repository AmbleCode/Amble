/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FileConflictAlert, type FileConflictAlertState } from "./conflict-alert";

Object.assign(globalThis, { React });

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    testID,
    accessibilityState,
  }: {
    children?: React.ReactNode;
    onPress?: () => void;
    testID?: string;
    accessibilityState?: { expanded?: boolean };
  }) => (
    <button
      type="button"
      data-testid={testID}
      data-expanded={accessibilityState?.expanded}
      onClick={onPress}
    >
      {children}
    </button>
  ),
}));

afterEach(cleanup);

const comparison = {
  base: "BASE_CONTENT",
  draft: "DRAFT_CONTENT",
  disk: "DISK_CONTENT",
};

const deletedState: FileConflictAlertState = { kind: "deleted" };

function changedState(
  overrides: Partial<Extract<FileConflictAlertState, { kind: "changed" }>> = {},
): FileConflictAlertState {
  return {
    kind: "changed",
    canOverwrite: true,
    onReload: vi.fn(),
    onOverwrite: vi.fn(),
    ...overrides,
  };
}

describe("FileConflictAlert", () => {
  test("keeps reload and overwrite available without a comparison", () => {
    const { getByText, queryByTestId } = render(<FileConflictAlert state={changedState()} />);

    expect(getByText("panels.file.editor.overwrite")).toBeTruthy();
    expect(getByText("panels.file.editor.reload")).toBeTruthy();
    expect(queryByTestId("file-conflict-compare")).toBeNull();
    expect(queryByTestId("file-conflict-comparison")).toBeNull();
  });

  test("reveals the real base, disk and draft contents and never resolves by itself", () => {
    const onReload = vi.fn();
    const onOverwrite = vi.fn();
    const { getByTestId, getByText, queryByTestId } = render(
      <FileConflictAlert state={changedState({ comparison, onReload, onOverwrite })} />,
    );

    expect(queryByTestId("file-conflict-comparison")).toBeNull();
    fireEvent.click(getByTestId("file-conflict-compare"));

    expect(getByTestId("file-conflict-version-original")).toBeTruthy();
    expect(getByText("BASE_CONTENT")).toBeTruthy();
    expect(getByText("DISK_CONTENT")).toBeTruthy();
    expect(getByText("DRAFT_CONTENT")).toBeTruthy();
    expect(onReload).not.toHaveBeenCalled();
    expect(onOverwrite).not.toHaveBeenCalled();

    fireEvent.click(getByTestId("file-conflict-compare"));
    expect(queryByTestId("file-conflict-comparison")).toBeNull();
  });

  test("a deleted file offers no actions", () => {
    const { queryByText, queryByTestId } = render(<FileConflictAlert state={deletedState} />);

    expect(queryByText("panels.file.editor.reload")).toBeNull();
    expect(queryByText("panels.file.editor.overwrite")).toBeNull();
    expect(queryByTestId("file-conflict-compare")).toBeNull();
  });
});
