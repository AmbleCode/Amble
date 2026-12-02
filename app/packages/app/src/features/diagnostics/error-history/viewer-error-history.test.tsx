/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { recordDeviceError, useErrorHistoryStore } from ".";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count: number }) => {
      if (key.endsWith("recentTitle")) return "Recent issues";
      return `${key.endsWith("quickUnresolvedCount") ? "Unresolved" : "All issues"} (${options?.count ?? 0})`;
    },
  }),
}));

vi.mock("./error-history-section", async () => {
  const { filterAuthorizedEntries } = await import("./scope");
  const { useErrorHistoryStore: useStore } = await import("./store");
  return {
    ErrorHistorySection: ({
      authorizedScope,
    }: {
      authorizedScope?: { projectIds: string[]; sessionIds: string[] } | null;
    }) => {
      const entries = useStore((state) => state.entries);
      const scoped = filterAuthorizedEntries(entries, authorizedScope);
      return (
        <div data-testid="authorized-history">
          {scoped.map((entry) => entry.deviceId).join(",")}
        </div>
      );
    },
  };
});

import { ViewerErrorHistorySection } from "./viewer-error-history";

beforeEach(async () => {
  vi.stubGlobal("React", React);
  useErrorHistoryStore.getState().clearAll();
  await vi.waitFor(() => expect(useErrorHistoryStore.persist.hasHydrated()).toBe(true));
  recordDeviceError({ code: "CLIENT_UNHANDLED_ERROR", deviceId: "client:unscoped" });
  recordDeviceError({
    code: "PREVIEW_LAUNCH_FAILED",
    deviceId: "client:project",
    projectId: "p1",
  });
  recordDeviceError({
    code: "PREVIEW_START_FAILED",
    deviceId: "client:session",
    sessionId: "conn-b",
  });
  recordDeviceError({
    code: "PREVIEW_CONNECTION_TIMEOUT",
    deviceId: "client:connection",
    connectionId: "conn-a",
  });
});

afterEach(cleanup);

it("shows only entries authorized by the admitted project or session", () => {
  const view = render(
    <ViewerErrorHistorySection
      connections={[{ connectionId: "conn-a", projectId: "p1" }, { connectionId: "conn-b" }]}
    />,
  );
  const shown = (view.getByTestId("authorized-history").textContent ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .sort();
  expect(shown).toEqual(["client:connection", "client:project", "client:session"]);
});

it("shows nothing when no app connection is admitted", () => {
  const view = render(<ViewerErrorHistorySection connections={[]} />);
  expect(view.getByTestId("authorized-history").textContent).toBe("");
});

it("shows nothing when no authorized connection matches", () => {
  const view = render(<ViewerErrorHistorySection connections={[{ connectionId: "conn-z" }]} />);
  expect(view.getByTestId("authorized-history").textContent).toBe("");
});

it("collapses an empty authorized history without counting another app's issues", () => {
  const view = render(<ViewerErrorHistorySection connections={[{ connectionId: "conn-z" }]} />);
  expect(view.getByTestId("viewer-error-history-toggle").getAttribute("aria-expanded")).toBe(
    "false",
  );
  expect(view.getByTestId("viewer-error-history-count").textContent).toBe("All issues (0)");
  fireEvent.click(view.getByTestId("viewer-error-history-toggle"));
  expect(view.getByTestId("viewer-error-history-toggle").getAttribute("aria-expanded")).toBe(
    "true",
  );
  expect(view.getByTestId("authorized-history").textContent).toBe("");
});

it("reveals unresolved authorized issues and counts repeated occurrences once", () => {
  recordDeviceError({
    code: "PREVIEW_CONNECTION_TIMEOUT",
    deviceId: "client:connection",
    connectionId: "conn-a",
  });
  const view = render(<ViewerErrorHistorySection connections={[{ connectionId: "conn-a" }]} />);
  expect(view.getByTestId("viewer-error-history-toggle").getAttribute("aria-expanded")).toBe(
    "true",
  );
  expect(view.getByTestId("viewer-error-history-count").textContent).toBe("Unresolved (1)");
  fireEvent.click(view.getByTestId("viewer-error-history-toggle"));
  expect(view.getByTestId("viewer-error-history-toggle").getAttribute("aria-expanded")).toBe(
    "false",
  );
});

vi.mock("@/runtime/host-runtime", () => ({ getHostRuntimeStore: () => ({ getHosts: () => [] }) }));
