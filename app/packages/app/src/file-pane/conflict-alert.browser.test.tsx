import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FileConflictAlert, type FileConflictAlertState } from "./conflict-alert";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(cleanup);

const comparison = { base: "ORIGINAL_CONTENT", draft: "DRAFT_CONTENT", disk: "DISK_CONTENT" };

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

describe("FileConflictAlert in a real browser", () => {
  test("expands the real original, disk and draft contents without resolving", () => {
    const onReload = vi.fn();
    const onOverwrite = vi.fn();
    const view = render(
      <FileConflictAlert state={changedState({ comparison, onReload, onOverwrite })} />,
    );

    expect(view.queryByTestId("file-conflict-comparison")).toBeNull();
    fireEvent.click(view.getByTestId("file-conflict-compare"));

    expect(view.getByTestId("file-conflict-version-original")).toBeTruthy();
    expect(view.getByText("ORIGINAL_CONTENT")).toBeTruthy();
    expect(view.getByText("DISK_CONTENT")).toBeTruthy();
    expect(view.getByText("DRAFT_CONTENT")).toBeTruthy();

    // Comparing never discards the draft or resolves by itself.
    expect(onReload).not.toHaveBeenCalled();
    expect(onOverwrite).not.toHaveBeenCalled();

    // Reload and overwrite guards stay available next to the comparison.
    expect(view.getByText("panels.file.editor.reload")).toBeTruthy();
    expect(view.getByText("panels.file.editor.overwrite")).toBeTruthy();

    fireEvent.click(view.getByTestId("file-conflict-compare"));
    expect(view.queryByTestId("file-conflict-comparison")).toBeNull();
  });

  test("offers no comparison when the on-disk bytes are unknown (write conflict)", () => {
    const view = render(<FileConflictAlert state={changedState({ canOverwrite: false })} />);
    expect(view.queryByTestId("file-conflict-compare")).toBeNull();
    // No overwrite without a known disk version, but reload remains.
    expect(view.queryByText("panels.file.editor.overwrite")).toBeNull();
    expect(view.getByText("panels.file.editor.reload")).toBeTruthy();
  });
});
