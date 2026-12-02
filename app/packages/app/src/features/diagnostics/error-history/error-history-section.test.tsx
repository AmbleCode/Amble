/** @vitest-environment jsdom */
import React, { act } from "react";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const translate = vi.hoisted(() => {
  const strings: Record<string, string> = {
    "settings.diagnostics.errorHistory.recentTitle": "Recent issues",
    "settings.diagnostics.errorHistory.recentSubtitle": "View and resolve issues.",
    "settings.diagnostics.errorHistory.quickAll": "All issues",
    "settings.diagnostics.errorHistory.quickUnresolved": "Unresolved",
    "settings.diagnostics.errorHistory.quickAllCount": "All issues ({{count}})",
    "settings.diagnostics.errorHistory.quickUnresolvedCount": "Unresolved ({{count}})",
    "settings.diagnostics.errorHistory.emptyHint": "Nothing here",
    "settings.diagnostics.errorHistory.localSource": "Recorded on this device.",
    "settings.diagnostics.errorHistory.scopedSource": "Only shared-app issues are shown.",
    "settings.diagnostics.errorHistory.whatToDoNext": "What to do next",
    "settings.diagnostics.errorHistory.technicalDetails": "Technical details",
    "settings.diagnostics.errorHistory.followUpRetry": "Retry guidance",
    "settings.diagnostics.errorHistory.followUpRegrant": "Reconnect guidance",
    "settings.diagnostics.errorHistory.followUpRestart": "Restart guidance",
    "settings.diagnostics.errorHistory.howRetry": "How to retry",
    "settings.diagnostics.errorHistory.howRegrant": "How to reconnect",
    "settings.diagnostics.errorHistory.howRestart": "How to restart",
    "settings.diagnostics.errorHistory.copyDetails": "Copy redacted details",
    "settings.diagnostics.errorHistory.filtersToggle": "Filters",
    "settings.diagnostics.errorHistory.occurrences": "{{count}} saved occurrences",
    "settings.diagnostics.errorHistory.historyTitle": "Occurrence history",
    "settings.diagnostics.errorHistory.moreOccurrences": "Show more occurrences",
    "settings.diagnostics.errorHistory.action.resolve": "Mark resolved",
    "settings.diagnostics.errorHistory.action.dismiss": "Dismiss",
    "settings.diagnostics.errorHistory.action.reopen": "Reopen",
    "settings.diagnostics.errorHistory.showAll": "Show all {{count}} issues",
    "settings.diagnostics.errorHistory.clearAll": "Clear error history",
    "settings.diagnostics.errorHistory.clearDeviceLabel": "Clear",
    "settings.diagnostics.errorHistory.resolution.open": "Open",
    "settings.diagnostics.errorHistory.resolution.resolved": "Resolved",
    "settings.diagnostics.errorHistory.resolution.dismissed": "Dismissed",
    "settings.diagnostics.errorHistory.resolution.retrying": "Retrying",
    "settings.diagnostics.errorHistory.resolution.superseded": "Superseded",
  };
  return (key: string, params?: Record<string, unknown>) => {
    let value = strings[key] ?? key;
    for (const [name, replacement] of Object.entries(params ?? {})) {
      value = value.split(`{{${name}}}`).join(String(replacement));
    }
    return value;
  };
});

const toastSpies = vi.hoisted(() => ({ copied: vi.fn(), error: vi.fn(), show: vi.fn() }));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-i18next")>();
  return { ...actual, useTranslation: () => ({ t: translate }) };
});
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn(async () => {}) }));
vi.mock("@/contexts/toast-context", () => ({ useToast: () => toastSpies }));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ children, testID }: React.PropsWithChildren<{ testID?: string }>) => (
    <div data-testid={testID}>{children}</div>
  ),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    testID,
  }: React.PropsWithChildren<{ onPress?: () => void; testID?: string }>) => (
    <button type="button" data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
}));

import * as Clipboard from "expo-clipboard";
import { ErrorHistorySection } from "./error-history-section";
import { useErrorHistoryStore } from "./store";

const VIEWER_SCOPE = { projectIds: ["p1"], sessionIds: ["s1"] };
const EMPTY_SCOPE = { projectIds: [], sessionIds: [] };
const REPEATED_SCOPE = { projectIds: [], sessionIds: ["session-0", "session-1"] };

function firstIssueId(): string {
  const entry = useErrorHistoryStore
    .getState()
    .entries.find((item) => item.code === "PREVIEW_LAUNCH_FAILED");
  if (!entry) throw new Error("missing seeded entry");
  return entry.id;
}

beforeEach(async () => {
  vi.stubGlobal("React", React);
  vi.clearAllMocks();
  useErrorHistoryStore.getState().clearAll();
  await vi.waitFor(() => expect(useErrorHistoryStore.persist.hasHydrated()).toBe(true));
  useErrorHistoryStore.getState().record({
    code: "PREVIEW_LAUNCH_FAILED",
    deviceKind: "app",
    deviceId: "client:project",
    deviceLabel: "Project phone",
    projectId: "p1",
  });
  useErrorHistoryStore.getState().record({
    code: "PREVIEW_START_FAILED",
    deviceKind: "app",
    deviceId: "client:session",
    deviceLabel: "Session phone",
    sessionId: "s1",
  });
  useErrorHistoryStore.getState().record({
    code: "CLIENT_UNHANDLED_ERROR",
    deviceKind: "app",
    deviceId: "client:unscoped",
    deviceLabel: "Unscoped phone",
  });
});

afterEach(cleanup);

it("renders recent issues for the unfiltered owner view", () => {
  const view = render(<ErrorHistorySection />);
  expect(view.getByTestId("error-history-section")).toBeTruthy();
  expect(view.getByText("View and resolve issues.")).toBeTruthy();
  expect(view.getByTestId(`error-history-issue-${firstIssueId()}`)).toBeTruthy();
  expect(view.getByTestId("error-history-source").textContent).toBe("Recorded on this device.");
  expect(view.getByTestId("error-history-clear")).toBeTruthy();
});

it("renders only authorized entries for a scoped paired-client view and hides clear", () => {
  const view = render(<ErrorHistorySection authorizedScope={VIEWER_SCOPE} />);
  expect(view.getByTestId("error-history-source").textContent).toBe(
    "Only shared-app issues are shown.",
  );
  expect(view.queryByTestId("error-history-clear")).toBeNull();
});

it("shows the empty hint for an empty paired-client scope", () => {
  const view = render(<ErrorHistorySection authorizedScope={EMPTY_SCOPE} />);
  expect(view.getByText("Nothing here")).toBeTruthy();
});

it("defaults to Unresolved and keeps resolved entries reachable through All issues", () => {
  const resolvedId = firstIssueId();
  useErrorHistoryStore.getState().setResolution(resolvedId, "resolved");
  const view = render(<ErrorHistorySection />);
  // Default is Unresolved, so a resolved issue is hidden.
  expect(view.queryByTestId(`error-history-issue-${resolvedId}`)).toBeNull();
  fireEvent.click(view.getByTestId("error-history-quick-all"));
  expect(view.getByTestId(`error-history-issue-${resolvedId}`)).toBeTruthy();
  fireEvent.click(view.getByTestId("error-history-quick-unresolved"));
  expect(view.queryByTestId(`error-history-issue-${resolvedId}`)).toBeNull();
});

it("counts one issue across resolutions and shows its saved history on expansion", () => {
  useErrorHistoryStore.getState().clearAll();
  const ids = [0, 1].map(() => {
    const id = useErrorHistoryStore.getState().record({
      code: "PREVIEW_LAUNCH_FAILED",
      deviceKind: "host",
      deviceId: "host:one",
      deviceLabel: "One",
      projectId: "p1",
    }).id;
    useErrorHistoryStore.getState().setResolution(id, "resolved");
    return id;
  });
  const openId = useErrorHistoryStore.getState().record({
    code: "PREVIEW_LAUNCH_FAILED",
    deviceKind: "host",
    deviceId: "host:one",
    deviceLabel: "One",
    projectId: "p1",
  }).id;
  const view = render(<ErrorHistorySection />);
  expect(view.getByTestId(`error-history-issue-${openId}`)).toBeTruthy();
  fireEvent.click(view.getByTestId("error-history-quick-all"));
  expect(view.getByText("All issues (1)")).toBeTruthy();
  expect(view.getByText("Unresolved (1)")).toBeTruthy();
  expect(view.getByText("3 saved occurrences")).toBeTruthy();
  expect(view.queryByText("Occurrence history")).toBeNull();
  fireEvent.click(view.getByTestId(`error-history-issue-toggle-${openId}`));
  for (const id of [...ids, openId])
    expect(view.getByTestId(`error-history-occurrence-${id}`)).toBeTruthy();
  fireEvent.click(view.getByTestId(`error-history-issue-toggle-${openId}`));
  expect(view.queryByText("Occurrence history")).toBeNull();
});

it("does not combine the same code from different project contexts", () => {
  useErrorHistoryStore.getState().clearAll();
  const ids = ["p1", "p2"].map(
    (projectId) =>
      useErrorHistoryStore.getState().record({
        code: "PREVIEW_LAUNCH_FAILED",
        deviceKind: "host",
        deviceId: "host:one",
        deviceLabel: "One",
        projectId,
      }).id,
  );
  const view = render(<ErrorHistorySection />);
  expect(view.queryByText("Show all 2 issues")).toBeNull();
  for (const id of ids) expect(view.getByTestId(`error-history-issue-${id}`)).toBeTruthy();
});

it("groups changing technical context and preserves individual details and copy", () => {
  useErrorHistoryStore.getState().clearAll();
  const ids = ["direct", "relay"].map((route) => {
    const id = useErrorHistoryStore.getState().record({
      code: "PREVIEW_LAUNCH_FAILED",
      deviceKind: "host",
      deviceId: "host:one",
      deviceLabel: "One",
      projectId: "p1",
      context: { route },
    }).id;
    useErrorHistoryStore.getState().setResolution(id, "resolved");
    return id;
  });
  const view = render(<ErrorHistorySection />);
  fireEvent.click(view.getByTestId("error-history-quick-all"));
  expect(view.getByText("All issues (1)")).toBeTruthy();
  fireEvent.click(view.getByTestId(`error-history-issue-toggle-${ids[1]}`));
  for (const [index, id] of ids.entries()) {
    fireEvent.click(view.getByTestId(`error-history-occurrence-toggle-${id}`));
    fireEvent.click(view.getByTestId(`error-history-occurrence-tech-toggle-${id}`));
    expect(view.getByTestId(`error-history-occurrence-tech-${id}`).textContent).toContain(
      index === 0 ? "direct" : "relay",
    );
    fireEvent.click(view.getByTestId(`error-history-occurrence-copy-${id}`));
    expect(Clipboard.setStringAsync).toHaveBeenLastCalledWith(
      expect.stringContaining("PREVIEW_LAUNCH_FAILED"),
    );
  }
});

it("shows the real next-step guidance on the collapsed issue", () => {
  const view = render(<ErrorHistorySection />);
  // Guidance is readable without expanding the card.
  expect(view.getAllByText("Retry guidance").length).toBeGreaterThan(0);
});

it("reveals the full advanced filters on demand", () => {
  const view = render(<ErrorHistorySection />);
  expect(view.queryByTestId("error-history-advanced-filters")).toBeNull();
  fireEvent.click(view.getByTestId("error-history-filters-toggle"));
  expect(view.getByTestId("error-history-advanced-filters")).toBeTruthy();
});

it("expands an issue into guidance, technical details and resolution actions", () => {
  const onFollowUp = vi.fn();
  const id = firstIssueId();
  const before = useErrorHistoryStore
    .getState()
    .entries.find((entry) => entry.id === id)?.resolutionState;
  const view = render(<ErrorHistorySection onFollowUp={onFollowUp} />);
  const card = view.getByTestId(`error-history-issue-${id}`);
  fireEvent.click(view.getByTestId(`error-history-issue-toggle-${id}`));
  expect(within(card).getByText("What to do next")).toBeTruthy();
  expect(within(card).getByText("Retry guidance")).toBeTruthy();

  fireEvent.click(view.getByTestId(`error-history-guidance-${id}`));
  expect(onFollowUp).toHaveBeenCalledTimes(1);
  expect(onFollowUp.mock.calls[0]![1]).toBe("retry");

  fireEvent.click(view.getByTestId(`error-history-tech-toggle-${id}`));
  const tech = view.getByTestId(`error-history-tech-${id}`);
  expect(tech.textContent).toContain("PREVIEW_LAUNCH_FAILED");

  fireEvent.click(view.getByTestId(`error-history-copy-${id}`));
  expect(Clipboard.setStringAsync).toHaveBeenCalledTimes(1);

  const after = useErrorHistoryStore.getState().entries.find((entry) => entry.id === id);
  expect(after?.resolutionState).toBe(before);
  expect(after?.resolutionState).not.toBe("retrying");
});

it("clears the whole local history in the owner view", () => {
  const view = render(<ErrorHistorySection />);
  fireEvent.click(view.getByTestId("error-history-clear"));
  expect(useErrorHistoryStore.getState().entries).toHaveLength(0);
});

it("gives the guidance button a real local action when no callback is composed", () => {
  const id = firstIssueId();
  const view = render(<ErrorHistorySection />);
  fireEvent.click(view.getByTestId(`error-history-issue-toggle-${id}`));
  fireEvent.click(view.getByTestId(`error-history-guidance-${id}`));
  expect(toastSpies.show).toHaveBeenCalledWith("Retry guidance");
  // Guidance is instructions only: the issue stays open, never retrying or resolved.
  const after = useErrorHistoryStore.getState().entries.find((entry) => entry.id === id);
  expect(after?.resolutionState).toBe("open");
});

it("omits superseded entries from Unresolved but keeps them in All issues and status filters", () => {
  useErrorHistoryStore.getState().clearAll();
  const first = useErrorHistoryStore.getState().record({
    code: "PREVIEW_DISCONNECTED",
    deviceKind: "app",
    deviceId: "client:studio-mac",
    deviceLabel: "Studio Mac",
    projectId: "p1",
  });
  const openId = useErrorHistoryStore.getState().record({
    code: "PREVIEW_DISCONNECTED",
    deviceKind: "app",
    deviceId: "client:studio-mac",
    deviceLabel: "Studio Mac",
    projectId: "p1",
  }).id;
  expect(
    useErrorHistoryStore.getState().entries.find((entry) => entry.id === first.id)?.resolutionState,
  ).toBe("superseded");

  const view = render(<ErrorHistorySection />);
  // Default Unresolved omits the superseded entry but keeps the newer open one.
  expect(view.queryByTestId(`error-history-issue-${first.id}`)).toBeNull();
  expect(view.getByTestId(`error-history-issue-${openId}`)).toBeTruthy();
  // History includes superseded occurrences even while viewing Unresolved.
  fireEvent.click(view.getByTestId(`error-history-issue-toggle-${openId}`));
  expect(view.getByTestId(`error-history-occurrence-${first.id}`)).toBeTruthy();
  fireEvent.click(view.getByTestId(`error-history-issue-toggle-${openId}`));
  fireEvent.click(view.getByTestId("error-history-quick-all"));
  expect(view.getByText("All issues (1)")).toBeTruthy();
  // The advanced status chip actually filters to superseded.
  fireEvent.click(view.getByTestId("error-history-filters-toggle"));
  fireEvent.click(view.getByRole("button", { name: "Superseded" }));
  expect(view.getByTestId(`error-history-issue-${first.id}`)).toBeTruthy();
  expect(view.queryByTestId(`error-history-issue-${openId}`)).toBeNull();
});

function repeatedSessions(count: number) {
  useErrorHistoryStore.getState().clearAll();
  return Array.from({ length: count }, (_, index) =>
    useErrorHistoryStore.getState().record({
      code: "PREVIEW_LAUNCH_FAILED",
      deviceKind: "host",
      deviceId: "host:one",
      deviceLabel: "One",
      projectId: "p1",
      sessionId: `session-${index}`,
      at: new Date(Date.UTC(2026, 9, 2, 0, 0, index)).toISOString(),
      context: { attempt: String(index) },
    }),
  );
}

it("collapses a flood of repeats, paginates history, and keeps expansion through another occurrence", () => {
  const entries = repeatedSessions(600);
  const latest = entries[599];
  const view = render(<ErrorHistorySection />);
  expect(view.getByText("All issues (1)")).toBeTruthy();
  expect(view.getByText("Unresolved (1)")).toBeTruthy();
  // The existing storage ring retains 200 occurrences, not a fabricated lifetime total.
  expect(view.getByText("200 saved occurrences")).toBeTruthy();
  fireEvent.click(view.getByTestId(`error-history-issue-toggle-${latest.id}`));
  expect(view.getAllByTestId(/^error-history-occurrence-(?!toggle)/)).toHaveLength(8);
  fireEvent.click(view.getByText("Show more occurrences"));
  expect(view.getAllByTestId(/^error-history-occurrence-(?!toggle)/)).toHaveLength(16);
  act(() => {
    useErrorHistoryStore.getState().record({
      code: latest.code,
      deviceKind: latest.deviceKind,
      deviceId: latest.deviceId,
      deviceLabel: latest.deviceLabel,
      projectId: latest.projectId,
      sessionId: "next",
    });
  });
  expect(view.getByText("Occurrence history")).toBeTruthy();
  expect(view.getByText("Unresolved (1)")).toBeTruthy();
});

it("resolves unresolved repeats together while retaining historical resolutions", () => {
  const entries = repeatedSessions(3);
  useErrorHistoryStore.getState().setResolution(entries[0].id, "dismissed");
  const view = render(<ErrorHistorySection />);
  fireEvent.click(view.getByTestId(`error-history-issue-toggle-${entries[2].id}`));
  fireEvent.click(view.getByRole("button", { name: "Mark resolved" }));
  expect(view.getByText("Unresolved (0)")).toBeTruthy();
  expect(useErrorHistoryStore.getState().entries.map((entry) => entry.resolutionState)).toEqual([
    "dismissed",
    "resolved",
    "resolved",
  ]);
});

it("filters authorization before grouping, counts, history, copying and resolution", () => {
  const entries = repeatedSessions(3);
  const view = render(<ErrorHistorySection authorizedScope={REPEATED_SCOPE} />);
  expect(view.getByText("2 saved occurrences")).toBeTruthy();
  fireEvent.click(view.getByTestId(`error-history-issue-toggle-${entries[1].id}`));
  expect(view.queryByTestId(`error-history-occurrence-${entries[2].id}`)).toBeNull();
  fireEvent.click(view.getByTestId(`error-history-copy-${entries[1].id}`));
  expect(Clipboard.setStringAsync).toHaveBeenLastCalledWith(
    expect.not.stringContaining("session-2"),
  );
  fireEvent.click(view.getByRole("button", { name: "Mark resolved" }));
  expect(useErrorHistoryStore.getState().entries[2].resolutionState).toBe("open");
});

vi.mock("@/runtime/host-runtime", () => ({ getHostRuntimeStore: () => ({ getHosts: () => [] }) }));
