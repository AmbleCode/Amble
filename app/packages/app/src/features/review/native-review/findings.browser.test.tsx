import React, { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { NativeReviewReport } from "@getpaseo/protocol/provider-workbench";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { NativeReviewFindingsPanel, type NativeReviewFindingsProps } from "./findings";

let root: Root | undefined;
let container: HTMLDivElement | undefined;
beforeEach(async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 800);
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.unstubAllGlobals();
});
function mount(node: ReactNode, width = 390) {
  container = document.createElement("div");
  container.style.width = `${width}px`;
  document.body.append(container);
  root = createRoot(container);
  act(() => root!.render(node));
}
const report: NativeReviewReport = {
  version: 1,
  id: "review",
  sessionId: "root",
  provider: "codex",
  target: { type: "uncommittedChanges" },
  startedAt: "2026-10-23T12:00:00.000Z",
  state: "reported",
  source: {
    revision: "a".repeat(64),
    branch: "feature",
    files: [{ path: "src/a.ts", revision: "b".repeat(64) }],
  },
  findings: [
    {
      id: "one",
      path: "src/a.ts",
      line: 10,
      endLine: 12,
      summary: "Recheck access before delivering results",
      detail: "Revocation while a read is pending must withhold its result.",
      severity: "high",
    },
  ],
};
const isCurrent = () => true;
function fixture() {
  const client = {
    getCheckoutDiff: vi.fn(async () => ({
      cwd: "/project",
      files: [{ path: "src/a.ts", contentRevision: "b".repeat(64) }],
      reviewContext: { revision: "a".repeat(64), branch: "feature" },
      error: null,
    })),
  } as unknown as NonNullable<NativeReviewFindingsProps["client"]>;
  const onOpenFinding = vi.fn(),
    onDraftFix = vi.fn(async () => {});
  return {
    client,
    onOpenFinding,
    onDraftFix,
    props: {
      report,
      client,
      cwd: "/project",
      active: true,
      isCurrent,
      onOpenFinding,
      onDraftFix,
      size: "md" as const,
    },
  };
}
test.each([390, 1280])(
  "native findings require current revision and only prepare an unsent draft at width %s",
  async (width) => {
    await page.viewport(width, 800);
    const h = fixture();
    mount(<NativeReviewFindingsPanel {...h.props} />, width);
    await expect.element(page.getByText("Recheck access before delivering results")).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Add findings to draft" }))
      .toBeDisabled();
    expect(h.onDraftFix).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Check reviewed changes" }).click();
    await expect
      .element(
        page.getByText("The current diff matches the source snapshot captured at review start."),
      )
      .toBeVisible();
    await page.getByRole("button", { name: "Open finding" }).click();
    await expect.poll(() => h.onOpenFinding.mock.calls.length).toBe(1);
    expect(h.onOpenFinding).toHaveBeenCalledWith(report.findings[0], report);
    await page.getByRole("button", { name: "Add findings to draft" }).click();
    await expect.element(page.getByRole("button", { name: "Added to draft" })).toBeDisabled();
    expect(h.onDraftFix).toHaveBeenCalledWith(
      expect.stringContaining("Reviewed snapshot: " + report.source!.revision),
    );
    expect(h.client.getCheckoutDiff).toHaveBeenCalledTimes(3);
  },
);
test("changed reviewed source blocks opening and draft contribution", async () => {
  const h = fixture();
  vi.mocked(h.client.getCheckoutDiff!).mockResolvedValue({
    requestId: "test",
    cwd: "/project",
    files: [],
    error: null,
    reviewContext: { revision: "c".repeat(64), branch: "feature" },
  });
  mount(<NativeReviewFindingsPanel {...h.props} />);
  await page.getByRole("button", { name: "Check reviewed changes" }).click();
  await expect
    .element(
      page.getByText(
        "These findings are stale. The reviewed changes have changed; run another review.",
      ),
    )
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "Open finding" })).toBeDisabled();
  await expect.element(page.getByRole("button", { name: "Add findings to draft" })).toBeDisabled();
  expect(h.onOpenFinding).not.toHaveBeenCalled();
  expect(h.onDraftFix).not.toHaveBeenCalled();
});
test("a revision change after checking is rechecked at the explicit action", async () => {
  const h = fixture();
  mount(<NativeReviewFindingsPanel {...h.props} />);
  await page.getByRole("button", { name: "Check reviewed changes" }).click();
  await expect.element(page.getByRole("button", { name: "Add findings to draft" })).toBeEnabled();
  vi.mocked(h.client.getCheckoutDiff!).mockResolvedValue({
    requestId: "test",
    cwd: "/project",
    files: [],
    error: null,
    reviewContext: { revision: "c".repeat(64), branch: "feature" },
  });
  await page.getByRole("button", { name: "Add findings to draft" }).click();
  await expect
    .element(
      page.getByText(
        "These findings are stale. The reviewed changes have changed; run another review.",
      ),
    )
    .toBeVisible();
  expect(h.onDraftFix).not.toHaveBeenCalled();
});
test("hidden/replaced scope discards a late revision result", async () => {
  const h = fixture();
  let resolve!: (value: unknown) => void;
  vi.mocked(h.client.getCheckoutDiff!).mockImplementation(
    () =>
      new Promise((accept) => {
        resolve = accept as typeof resolve;
      }),
  );
  mount(<NativeReviewFindingsPanel {...h.props} />);
  await page.getByRole("button", { name: "Check reviewed changes" }).click();
  act(() => root!.render(<NativeReviewFindingsPanel {...h.props} cwd="/other" active={false} />));
  resolve({
    cwd: "/project",
    files: [],
    error: null,
    reviewContext: { revision: "a".repeat(64), branch: "feature" },
  });
  await expect.element(page.getByRole("button", { name: "Add findings to draft" })).toBeDisabled();
  expect(h.onDraftFix).not.toHaveBeenCalled();
  expect(h.onOpenFinding).not.toHaveBeenCalled();
});
test("live diff observations mark later edits stale and release the owned subscription when hidden", async () => {
  const h = fixture();
  const snapshot = {
    subscriptionId: "review-watch",
    cwd: "/project",
    files: [{ path: "src/a.ts", contentRevision: "b".repeat(64) }],
    reviewContext: { revision: "a".repeat(64), branch: "feature" },
    error: null,
  };
  let observer!: Parameters<ReturnType<DaemonClient["observeCheckoutDiff"]>["subscribe"]>[0];
  const release = vi.fn(async () => {}),
    unsubscribe = vi.fn();
  h.client.observeCheckoutDiff = vi.fn(() => ({
    subscriptionId: "review-watch",
    ready: Promise.resolve(snapshot),
    subscribe: (input: typeof observer) => {
      observer = input;
      input.snapshot(snapshot as Parameters<typeof input.snapshot>[0]);
      return unsubscribe;
    },
    release,
  })) as unknown as DaemonClient["observeCheckoutDiff"];
  mount(<NativeReviewFindingsPanel {...h.props} />);
  await expect.element(page.getByRole("button", { name: "Open finding" })).toBeEnabled();
  act(() =>
    observer.update({
      type: "checkout_diff_update",
      payload: { ...snapshot, reviewContext: { revision: "c".repeat(64), branch: "feature" } },
    } as Parameters<typeof observer.update>[0]),
  );
  await expect
    .element(
      page.getByText(
        "These findings are stale. The reviewed changes have changed; run another review.",
      ),
    )
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "Open finding" })).toBeDisabled();
  act(() => root!.render(<NativeReviewFindingsPanel {...h.props} active={false} />));
  expect(unsubscribe).toHaveBeenCalledOnce();
  expect(release).toHaveBeenCalledOnce();
});

function commitReport(sha: string, revision = sha): NativeReviewReport {
  return {
    ...report,
    target: { type: "commit", sha },
    source: { revision, branch: "feature", files: [] },
  };
}

test("historical finding actions retain the exact commit and prepare only an applicability-check draft", async () => {
  const h = fixture();
  const sha = "d".repeat(40);
  const historical = commitReport(sha);
  mount(<NativeReviewFindingsPanel {...h.props} report={historical} />);
  await expect.element(page.getByRole("button", { name: "Open finding" })).toBeEnabled();
  await page.getByRole("button", { name: "Open finding" }).click();
  expect(h.onOpenFinding).toHaveBeenCalledWith(historical.findings[0], historical);
  await page.getByRole("button", { name: "Add findings to draft" }).click();
  await expect.element(page.getByRole("button", { name: "Added to draft" })).toBeDisabled();
  expect(h.onDraftFix).toHaveBeenCalledWith(expect.stringContaining(`Reviewed snapshot: ${sha}`));
  expect(h.onDraftFix).toHaveBeenCalledWith(
    expect.stringContaining("against the current source before making changes"),
  );
  expect(h.client.getCheckoutDiff).not.toHaveBeenCalled();
});

test("a historical report with another source revision cannot open or prepare a fix", async () => {
  const h = fixture();
  const historical = commitReport("d".repeat(40), "e".repeat(40));
  mount(<NativeReviewFindingsPanel {...h.props} report={historical} />);
  await expect.element(page.getByRole("button", { name: "Open finding" })).toBeDisabled();
  await expect.element(page.getByRole("button", { name: "Add findings to draft" })).toBeDisabled();
  expect(h.onOpenFinding).not.toHaveBeenCalled();
  expect(h.onDraftFix).not.toHaveBeenCalled();
  expect(h.client.getCheckoutDiff).not.toHaveBeenCalled();
});

test("a branch review compares against the full local ref, then the remote one", async () => {
  const h = fixture();
  vi.mocked(h.client.getCheckoutDiff!).mockResolvedValueOnce({
    requestId: "test",
    cwd: "/project",
    files: [],
    error: { code: "NOT_ALLOWED", message: "Choose an available comparison branch." },
  });
  mount(
    <NativeReviewFindingsPanel
      {...h.props}
      report={{ ...report, target: { type: "baseBranch", branch: "origin/main" } }}
    />,
  );
  await page.getByRole("button", { name: "Check reviewed changes" }).click();
  await expect.element(page.getByRole("button", { name: "Open finding" })).toBeEnabled();
  expect(vi.mocked(h.client.getCheckoutDiff!).mock.calls).toEqual([
    ["/project", { mode: "base", comparisonBaseRef: "refs/heads/origin/main" }],
    ["/project", { mode: "base", comparisonBaseRef: "refs/remotes/origin/main" }],
  ]);
});
