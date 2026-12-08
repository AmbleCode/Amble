import { act, createElement, type ElementType } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";

import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";
import type {
  WorkspaceCleanupCandidate,
  WorkspaceCleanupRemovePayload,
} from "@getpaseo/protocol/workspace-cleanup";
import type { WorkspaceCleanupBridge } from "./contracts";
import { WorkspaceCleanupPanel } from "./panel";

vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    typeof values?.defaultValue === "string" ? values.defaultValue : key;
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});

const FRAME_STYLES = {
  dark: { width: 720, padding: 16, background: darkTheme.colors.surface1 },
  light: { width: 360, padding: 16, background: lightTheme.colors.surface1 },
} as const;
const REVIEW_FRAMES = {
  desktop: {
    width: 1200,
    height: 780,
    display: "flex",
    boxSizing: "border-box",
    background: lightTheme.colors.surface0,
  },
  compact: {
    width: 390,
    height: 780,
    display: "flex",
    boxSizing: "border-box",
    background: darkTheme.colors.surface0,
  },
} as const;
const appearance = vi.hoisted(() => ({ mode: "dark" as "dark" | "light", compact: false }));
vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => null,
  isElectronRuntime: () => false,
  isElectronRuntimeMac: () => false,
}));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => appearance.compact,
}));
vi.mock("react-native-unistyles", async () => {
  const themes = await import("@/styles/theme");
  const theme = () => (appearance.mode === "dark" ? themes.darkTheme : themes.lightTheme);
  return {
    useUnistyles: () => ({
      theme: theme(),
      rt: { insets: { top: 0, bottom: 0, left: 0, right: 0 } },
    }),
    UnistylesRuntime: {
      get themeName() {
        return appearance.mode;
      },
    },
    withUnistyles: (Component: ElementType, mapping?: (value: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: Theme) => object }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
    StyleSheet: {
      create: (styles: Record<string, unknown> | ((value: Theme) => Record<string, unknown>)) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key) => Reflect.get(styles(theme()), key) })
          : styles,
    },
  };
});

afterEach(() => {
  cleanup();
  appearance.mode = "dark";
  appearance.compact = false;
});

function candidate(
  workspaceId: string,
  overrides: Partial<WorkspaceCleanupCandidate> = {},
): WorkspaceCleanupCandidate {
  return {
    workspaceId,
    projectId: "p1",
    projectName: "Shop",
    workspaceName: workspaceId === "w-a" ? "Billing retry" : "Search polish",
    branch: `topic/${workspaceId}`,
    workspaceKind: "worktree",
    diskRemovable: true,
    tier: "ready",
    blockers: [],
    reviewNotices: [],
    reasons: ["inactive", "clean", "merged-review"],
    size: { status: "measured", bytes: 1024 * 1024, bounded: false },
    git: { state: "clean", review: "merged", ahead: 0, behind: 0, checkedAt: null },
    agents: { running: 0, lastActivityAt: null },
    activity: { state: "known", activeTerminals: 0, setupRunning: false },
    lastActivityAt: null,
    idleDays: 40,
    createdAt: null,
    fingerprint: `f-${workspaceId}`,
    ...overrides,
  };
}

function payload(
  statuses: Array<WorkspaceCleanupRemovePayload["results"][number]>,
): WorkspaceCleanupRemovePayload {
  return {
    requestId: "remove-1",
    scannedAt: "2026-10-20T12:00:00.000Z",
    results: statuses,
    summary: {
      removed: statuses.filter((entry) => entry.status === "removed").length,
      failed: statuses.filter((entry) => entry.status === "failed").length,
      unknown: statuses.filter((entry) => entry.status === "unknown").length,
    },
    cancelled: false,
  };
}

function fixture(options?: {
  rows?: WorkspaceCleanupCandidate[];
  remove?: WorkspaceCleanupBridge["remove"];
}) {
  const rows = options?.rows ?? [candidate("w-a"), candidate("w-b")];
  const scan = vi.fn(async () => ({
    requestId: "scan-1",
    status: "ready" as const,
    scannedAt: "2026-10-20T12:00:00.000Z",
    candidates: rows,
    errors: [],
    truncated: false,
    error: null,
  }));
  const remove = vi.fn(options?.remove ?? (async () => payload([])));
  const cancel = vi.fn(async () => true);
  const dispose = vi.fn();
  return {
    bridge: { scan, remove, cancel, dispose } as WorkspaceCleanupBridge,
    scan,
    remove,
    cancel,
    dispose,
  };
}

async function selectAndReview(view: ReturnType<typeof render>) {
  await waitFor(() => expect(view.getByLabelText(/Shop, Billing retry/)).toBeTruthy());
  fireEvent.click(view.getByLabelText(/Shop, Billing retry/));
  fireEvent.click(view.getByLabelText(/Shop, Search polish/));
  fireEvent.click(view.getByRole("button", { name: "Review 2 selected" }));
}

test.each(["dark", "light"] as const)(
  "selects exact rows, confirms and reports a partial removal in %s",
  async (mode) => {
    appearance.mode = mode;
    appearance.compact = mode === "light";
    const harness = fixture({
      remove: async (input) => {
        expect(input.confirm).toBe(true);
        expect(input.selections).toEqual([
          { workspaceId: "w-a", fingerprint: "f-w-a" },
          { workspaceId: "w-b", fingerprint: "f-w-b" },
        ]);
        return payload([
          {
            workspaceId: "w-a",
            status: "removed",
            code: null,
            message: "Workspace archived and its worktree directory was removed.",
            archivedAt: "2026-10-20T12:01:00.000Z",
            diskReclaimed: true,
            blockers: [],
          },
          {
            workspaceId: "w-b",
            status: "failed",
            code: "WORKSPACE_CLEANUP_PROTECTED",
            message: "This workspace is protected and was not removed.",
            archivedAt: null,
            diskReclaimed: false,
            blockers: ["running-agent"],
          },
        ]);
      },
    });
    const frameStyle = mode === "light" ? FRAME_STYLES.light : FRAME_STYLES.dark;
    const view = render(
      <div style={frameStyle}>
        <WorkspaceCleanupPanel
          bridge={harness.bridge}
          computerName="Studio Mac"
          availability="connected"
          active
          projectId="p1"
        />
      </div>,
    );
    await selectAndReview(view);
    fireEvent.click(view.getByRole("button", { name: "Remove 2 workspaces" }));
    await waitFor(() => expect(view.getByText(/1 removed · 1 kept/)).toBeTruthy());
    expect(view.getByText(/This workspace is protected/)).toBeTruthy();
    expect(harness.remove).toHaveBeenCalledTimes(1);
    expect(view.getByRole("button", { name: "Retry failed workspaces" })).toBeTruthy();
  },
);

test("shows a translated origin label for a workspace a Bot run created", async () => {
  const harness = fixture({
    rows: [
      candidate("w-a", {
        reasons: ["inactive", "clean", "merged-review", "bot-run"],
      }),
    ],
  });
  const view = render(
    <WorkspaceCleanupPanel
      bridge={harness.bridge}
      computerName="Studio Mac"
      availability="connected"
      active
      projectId="p1"
    />,
  );
  await waitFor(() => expect(view.getByText("Bot run")).toBeTruthy());
  expect(view.getByLabelText(/Shop, Billing retry, Ready, Bot run/)).toBeTruthy();
});

test("an unconfirmed result is not offered as a normal retry", async () => {
  const harness = fixture({
    remove: async () =>
      payload([
        {
          workspaceId: "w-a",
          status: "unknown",
          code: "WORKSPACE_CLEANUP_RESULT_UNKNOWN",
          message: "The host did not confirm whether this workspace was archived.",
          archivedAt: null,
          diskReclaimed: false,
          blockers: [],
        },
      ]),
  });
  const view = render(
    <WorkspaceCleanupPanel
      bridge={harness.bridge}
      computerName="Studio Mac"
      availability="connected"
      active
      projectId="p1"
    />,
  );
  await waitFor(() => expect(view.getByLabelText(/Shop, Billing retry/)).toBeTruthy());
  fireEvent.click(view.getByLabelText(/Shop, Billing retry/));
  fireEvent.click(view.getByRole("button", { name: "Review 1 selected" }));
  fireEvent.click(view.getByRole("button", { name: "Remove 1 workspaces" }));
  await waitFor(() =>
    expect(
      view.getByText("The host did not confirm whether this workspace was archived."),
    ).toBeTruthy(),
  );
  expect(view.getByText("Result unconfirmed")).toBeTruthy();
  await waitFor(() =>
    expect(view.getByRole("alert").textContent).toContain("could not confirm 1 workspaces"),
  );
  expect(view.queryByRole("button", { name: "Retry failed workspaces" })).toBeNull();
  const scans = harness.scan.mock.calls.length;
  fireEvent.click(view.getByRole("button", { name: "Refresh and review again" }));
  await waitFor(() => expect(harness.scan.mock.calls.length).toBeGreaterThan(scans));
});

test("keeps the search draft through a failed refresh and never preselects a protected row", async () => {
  let reject = true;
  const rows = [
    candidate("w-a"),
    candidate("w-b", { tier: "protected", blockers: ["running-agent"] }),
  ];
  const scan = vi.fn(async () => {
    if (reject) throw new Error("Scan failed. Try again. (WORKSPACE_CLEANUP_FAILED)");
    return {
      requestId: "scan",
      status: "ready" as const,
      scannedAt: "2026-10-20T12:00:00.000Z",
      candidates: rows,
      errors: [],
      truncated: false,
      error: null,
    };
  });
  const harness = fixture({ rows });
  harness.bridge.scan = scan as never;
  const view = render(
    <WorkspaceCleanupPanel
      bridge={harness.bridge}
      computerName="Studio Mac"
      availability="connected"
      active
      projectId="p1"
    />,
  );
  await waitFor(() => expect(view.getByRole("alert").textContent).toContain("Scan failed"));
  const input = view.getByLabelText("Search workspaces") as HTMLInputElement;
  fireEvent.change(input, { target: { value: "billing" } });
  reject = false;
  fireEvent.click(view.getByRole("button", { name: "Refresh" }));
  await waitFor(() => expect(view.getByLabelText(/Shop, Billing retry/)).toBeTruthy());
  expect((view.getByLabelText("Search workspaces") as HTMLInputElement).value).toBe("billing");
  fireEvent.change(view.getByLabelText("Search workspaces"), { target: { value: "shop" } });
  const protectedRow = view.getByLabelText(/Shop, Search polish/);
  fireEvent.click(protectedRow);
  expect(view.queryByRole("button", { name: /Review 1 selected/ })).toBeNull();
});

test("shows an explicit disconnected state without asking the host", async () => {
  const harness = fixture();
  const view = render(
    <WorkspaceCleanupPanel
      bridge={harness.bridge}
      computerName="Studio Mac"
      availability="disconnected"
      active
      projectId="p1"
    />,
  );
  expect(view.getByText(/This computer is disconnected/)).toBeTruthy();
  expect(harness.scan).not.toHaveBeenCalled();
});

test.each([1200, 390])(
  "keeps protection reasons reachable and filter drafts retained at %spx",
  async (width) => {
    appearance.compact = width === 390;
    appearance.mode = width === 390 ? "dark" : "light";
    await page.viewport(width, 900);
    const rows = [
      candidate("current", {
        workspaceName: "Current work",
        tier: "protected",
        blockers: ["main-workspace", "dirty-files"],
      }),
      ...Array.from({ length: 12 }, (_, index) =>
        candidate(`ready-${index}`, { workspaceName: `Completed workspace ${index + 1}` }),
      ),
      candidate("busy", {
        workspaceName: "Long-running work",
        tier: "protected",
        blockers: ["running-agent", "active-terminals", "setup-running"],
      }),
    ];
    const harness = fixture({ rows });
    const view = render(
      <div style={width === 390 ? REVIEW_FRAMES.compact : REVIEW_FRAMES.desktop}>
        <WorkspaceCleanupPanel
          bridge={harness.bridge}
          computerName="Development computer"
          availability="connected"
          active
          projectId="p1"
        />
      </div>,
    );
    await waitFor(() =>
      expect(view.getByText("Main workspace · Uncommitted changes")).toBeTruthy(),
    );
    const list = view.getByTestId("workspace-cleanup-list");
    expect(list.clientHeight).toBeGreaterThan(180);
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
    const protectedRow = view.getByRole("checkbox", { name: /Long-running work/ });
    expect(protectedRow.getAttribute("aria-disabled")).toBe("true");
    await page.getByRole("checkbox", { name: /Completed workspace 1, Ready/ }).click();
    expect(view.getByRole("button", { name: "Review 1 selected" })).toBeTruthy();
    if (width === 390) {
      expect(view.queryByRole("button", { name: "Idle 30+ days" })).toBeNull();
      await page.getByRole("button", { name: /^Filters/ }).click();
      await page.getByRole("button", { name: "Idle 30+ days" }).click();
      await page.getByRole("button", { name: "Filters · Active", exact: true }).click();
      expect(view.queryByRole("button", { name: "Idle 30+ days" })).toBeNull();
      await page.getByRole("button", { name: "Filters · Active", exact: true }).click();
      expect(
        view.getByRole("button", { name: "Idle 30+ days" }).getAttribute("aria-selected"),
      ).toBe("true");
      await page.getByRole("button", { name: "Filters · Active", exact: true }).click();
    }
    expect(view.getByRole("button", { name: "Review 1 selected" })).toBeTruthy();
    await act(async () => {
      list.scrollTop = list.scrollHeight;
      list.dispatchEvent(new Event("scroll"));
    });
    await expect
      .element(page.getByText("Agent running · Terminal open · Setup running", { exact: true }))
      .toBeVisible();
    expect(harness.remove).not.toHaveBeenCalled();
    expect(harness.scan).toHaveBeenCalledTimes(1);
    expect(view.container.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({ element: view.container });
  },
);
