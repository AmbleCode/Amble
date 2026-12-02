// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DiffBodyContent } from "./diff-body-content";

afterEach(cleanup);

const baseProps = {
  isStatusLoading: false,
  statusErrorMessage: null,
  notGit: false,
  isDiffLoading: false,
  diffErrorMessage: null,
  diffTooLarge: false,
  hasChanges: true,
  emptyMessage: "No changes",
  emptyAction: null,
  checkingRepositoryLabel: "Checking repository...",
  notRepositoryLabel: "Not a git repository",
  retryLabel: "Retry",
  onRetry: null,
};

describe("DiffBodyContent", () => {
  it("shows a spinner while the diff subscription is loading", () => {
    render(
      <DiffBodyContent {...baseProps} isDiffLoading hasChanges={false}>
        <div data-testid="diff-list" />
      </DiffBodyContent>,
    );

    expect(screen.getByTestId("changes-diff-loading")).toBeTruthy();
    expect(screen.queryByTestId("diff-list")).toBeNull();
  });

  it("renders the changed files list once the snapshot is loaded", () => {
    render(
      <DiffBodyContent {...baseProps}>
        <div data-testid="diff-list" />
      </DiffBodyContent>,
    );

    expect(screen.queryByTestId("changes-diff-loading")).toBeNull();
    expect(screen.getByTestId("diff-list")).toBeTruthy();
  });

  it("offers an actionable retry when the diff call fails instead of spinning", () => {
    const onRetry = vi.fn();
    render(
      <DiffBodyContent
        {...baseProps}
        hasChanges={false}
        diffErrorMessage="Git command timed out after 60000ms"
        onRetry={onRetry}
      >
        <div data-testid="diff-list" />
      </DiffBodyContent>,
    );

    expect(screen.getByTestId("changes-diff-error").textContent).toContain("Git command timed out");
    expect(screen.queryByTestId("changes-diff-loading")).toBeNull();

    fireEvent.click(screen.getByTestId("changes-retry-diff"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("offers an actionable retry when the status fetch fails", () => {
    const onRetry = vi.fn();
    render(
      <DiffBodyContent
        {...baseProps}
        statusErrorMessage="Unable to reach the host"
        onRetry={onRetry}
      >
        <div data-testid="diff-list" />
      </DiffBodyContent>,
    );

    expect(screen.getByTestId("changes-status-error").textContent).toContain(
      "Unable to reach the host",
    );
    fireEvent.click(screen.getByTestId("changes-retry-status"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
