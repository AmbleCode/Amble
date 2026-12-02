/** @vitest-environment jsdom */
import React, { type PropsWithChildren } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ManagerContextScreen } from "../context-screen";

// Presentation of the existing hook's state only. Real authority/route cases stay in the browser suite.
const fixture = vi.hoisted(() => ({ accepted: true, status: "ready" }));
vi.mock("../use-context-route", () => ({
  useManagerContextRoute: () => ({
    model: {},
    state: { status: fixture.status, snapshot: { manager: { id: "manager" }, projects: [] } },
    acceptedContext: fixture.accepted
      ? { hostId: "target", projectId: "gone", workspaceId: "workspace" }
      : null,
    contextError: false,
    closeRequestedContext: vi.fn(),
  }),
}));
vi.mock("../context-navigation", () => ({ managerContextRequestCurrent: () => true }));
vi.mock("../context-editor", () => ({ ManagerContextEditor: () => null }));
vi.mock("../styles", () => ({ managerStyles: {} }));
vi.mock("expo-router/react-navigation", () => ({ useIsFocused: () => true }));
vi.mock("expo-router", () => ({
  useRouter: () => ({ canGoBack: () => true, back: vi.fn(), replace: vi.fn() }),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children }: PropsWithChildren) => <button type="button">{children}</button>,
}));
vi.mock("react-native", () => ({
  View: ({ children }: PropsWithChildren) => <div>{children}</div>,
  Text: ({ children, accessibilityRole }: PropsWithChildren<{ accessibilityRole?: string }>) => (
    <span role={accessibilityRole === "header" ? "heading" : accessibilityRole}>{children}</span>
  ),
}));
beforeEach(() => {
  fixture.accepted = true;
  fixture.status = "ready";
});
afterEach(cleanup);

test("a ready snapshot that lost the accepted project reports unavailable instead of loading", () => {
  const view = render(<ManagerContextScreen serverId="alias" requestedContextId="intent" />);
  expect(view.getByRole("alert").textContent).toBe("manager.noProjectContext");
  expect(view.queryByText("manager.loading")).toBeNull();
  expect(view.getByRole("heading").textContent).toBe("manager.projectContext");
});

test("a still-loading accepted snapshot is not declared unavailable", () => {
  fixture.status = "loading";
  const view = render(<ManagerContextScreen serverId="alias" requestedContextId="intent" />);
  expect(view.getByText("manager.loading")).toBeTruthy();
  expect(view.queryByRole("alert")).toBeNull();
});

test("an unaccepted loading request retains its loading presentation", () => {
  fixture.accepted = false;
  fixture.status = "loading";
  const view = render(<ManagerContextScreen serverId="alias" requestedContextId="intent" />);
  expect(view.getByText("manager.loading")).toBeTruthy();
  expect(view.queryByRole("alert")).toBeNull();
});
