import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { darkTheme } from "@/styles/theme";
import { RemoteStudioStatus } from "@/features/app-development/app-preview/remote-studio-status";
import { remoteViewingNoticeCopy } from "./copy";
import type { RemoteViewingDenial } from "./classify";
import { RemoteViewingNoticeHost } from "./notice-host";
import { useRemoteViewingNotice } from "./notice-store";

const navigation = vi.hoisted(() => ({ push: vi.fn() }));
// The shell wiring to the account and host runtime is not under test here.
vi.mock("./live-sources", () => ({
  liveRemoteViewingSources: {},
  openAccountPlans: () => navigation.push("/settings/account"),
}));

vi.mock("@/components/adaptive-modal-sheet", async () => ({
  ...(await import("../../../../test-stubs/adaptive-modal-sheet")),
  AdaptiveModalSheet: ({
    visible,
    header,
    children,
    testID,
  }: {
    visible: boolean;
    header: { title: string };
    children: React.ReactNode;
    testID?: string;
  }) =>
    visible ? (
      <div role="dialog" aria-label={header.title} data-testid={testID}>
        <h2>{header.title}</h2>
        {children}
      </div>
    ) : null,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    onPress,
    children,
    testID,
  }: {
    onPress(): void;
    children: React.ReactNode;
    testID?: string;
  }) => (
    <button type="button" onClick={onPress} data-testid={testID}>
      {children}
    </button>
  ),
}));
vi.mock("react-native-unistyles", async () => {
  const themes = await import("@/styles/theme");
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: themes.darkTheme, rt: { breakpoint: "md" } }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Styles | ((theme: typeof themes.darkTheme) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(themes.darkTheme)[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: unknown }) {
        void uniProps;
        return React.createElement(Component, props);
      },
  };
});
vi.mock("react-native-svg", async () => {
  const { createElement } = await import("react");
  const host =
    (tag: string) =>
    ({ children, ...props }: React.PropsWithChildren<object>) =>
      createElement(tag, props, children);
  return {
    ...(await import("../../../../test-stubs/react-native-svg-elements")),
    default: host("svg"),
    Svg: host("svg"),
    Path: host("path"),
    Rect: host("rect"),
    Line: host("line"),
    Polyline: host("polyline"),
    Polygon: host("polygon"),
    Circle: host("circle"),
    Ellipse: host("ellipse"),
    G: host("g"),
  };
});

const noop = () => undefined;
const sameAccount: RemoteViewingDenial = {
  kind: "exhausted",
  relation: "same",
  code: "PREVIEW_PAID_REQUIRED",
  resetAt: null,
};
const onUpgrade = vi.fn();
const studioAllowance = {
  title: remoteViewingNoticeCopy(sameAccount).title,
  body: remoteViewingNoticeCopy(sameAccount).body,
  upgradeLabel: "Upgrade to Premium",
  onUpgrade,
};
const otherAccount: RemoteViewingDenial = { ...sameAccount, relation: "unknown" };

let container: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  document.body.style.background = darkTheme.colors.surface0;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  navigation.push.mockClear();
  onUpgrade.mockClear();
  useRemoteViewingNotice.getState().dismiss();
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function mountHost() {
  await act(async () => root.render(<RemoteViewingNoticeHost />));
}

test("app preview: Free time used up on the owner's own account offers Upgrade and Dismiss", async () => {
  await mountHost();
  expect(container.querySelector('[data-testid="remote-viewing-notice"]')).toBeNull();
  await act(async () => useRemoteViewingNotice.getState().show(sameAccount));
  await expect
    .element(page.getByRole("heading", { name: "Remote viewing time used up" }))
    .toBeVisible();
  expect(container.textContent).toContain(
    "You have used your 30 minutes of remote viewing for this month. Upgrade to Premium to continue.",
  );
  // The real code stays visible for support and logs.
  expect(container.textContent).toContain("Code: PREVIEW_PAID_REQUIRED");
  await userEvent.click(page.getByRole("button", { name: "Upgrade to Premium" }));
  expect(navigation.push).toHaveBeenCalledWith(expect.stringContaining("account"));
  expect(container.querySelector('[data-testid="remote-viewing-notice"]')).toBeNull();
});

test("remote desktop: the same notice names the desktop code and Dismiss only closes it", async () => {
  await mountHost();
  await act(async () =>
    useRemoteViewingNotice.getState().show({ ...sameAccount, code: "STREAM_ACCESS_DENIED" }),
  );
  await expect
    .element(page.getByRole("heading", { name: "Remote viewing time used up" }))
    .toBeVisible();
  expect(container.textContent).toContain("Code: STREAM_ACCESS_DENIED");
  await userEvent.click(page.getByRole("button", { name: "Dismiss" }));
  expect(navigation.push).not.toHaveBeenCalled();
  expect(container.querySelector('[data-testid="remote-viewing-notice"]')).toBeNull();
});

test("another account's allowance never offers this device's purchase", async () => {
  await mountHost();
  await act(async () => useRemoteViewingNotice.getState().show(otherAccount));
  await expect
    .element(page.getByRole("heading", { name: "Remote viewing time used up" }))
    .toBeVisible();
  expect(container.textContent).toContain("The account owner can upgrade to Premium to continue.");
  expect(container.querySelector('[data-testid="remote-viewing-notice-upgrade"]')).toBeNull();
  await userEvent.click(page.getByRole("button", { name: "Dismiss" }));
  expect(navigation.push).not.toHaveBeenCalled();
});

test("the Studio pane swaps in the allowance message and keeps the real code in Details", async () => {
  await act(async () =>
    root.render(
      <RemoteStudioStatus
        loading={false}
        code="PREVIEW_PAID_REQUIRED"
        message="generic"
        onRetry={noop}
        allowance={studioAllowance}
      />,
    ),
  );
  await expect
    .element(page.getByRole("heading", { name: "Remote viewing time used up" }))
    .toBeVisible();
  expect(container.textContent).toContain("Upgrade to Premium to continue.");
  expect(container.textContent).not.toContain("Host preview limit");
  await userEvent.click(page.getByRole("button", { name: "Upgrade to Premium" }));
  expect(onUpgrade).toHaveBeenCalledTimes(1);
  await userEvent.click(page.getByRole("button", { name: "Details" }));
  expect(container.textContent).toContain("PREVIEW_PAID_REQUIRED");
});

test("without proof the Studio pane keeps its own message for the same code", async () => {
  await act(async () =>
    root.render(
      <RemoteStudioStatus loading={false} code="PREVIEW_PAID_REQUIRED" message="" onRetry={noop} />,
    ),
  );
  await expect.element(page.getByRole("heading", { name: "Host preview limit" })).toBeVisible();
  expect(container.querySelector('[data-testid="remote-studio-upgrade"]')).toBeNull();
});
