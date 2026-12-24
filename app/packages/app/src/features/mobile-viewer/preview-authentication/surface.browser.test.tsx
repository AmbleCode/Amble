import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { PreviewAuthenticationSurface } from "./surface";
import type { PreviewAuthenticationPort } from "./contracts";
vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const { darkTheme } = await import("@/styles/theme");
  return {
    ...original,
    useUnistyles: () => ({
      theme: darkTheme,
      rt: { breakpoint: window.innerWidth < 500 ? "xs" : "md" },
    }),
    withUnistyles: (Component: React.ComponentType<Record<string, unknown>>) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: typeof darkTheme) => Record<string, unknown>;
      }) {
        return <Component {...props} {...uniProps?.(darkTheme)} />;
      },
    StyleSheet: {
      ...original.StyleSheet,
      create: (styles: unknown) => (typeof styles === "function" ? styles(darkTheme) : styles),
    },
  };
});
let root: Root | undefined, container: HTMLDivElement | undefined;
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  container?.remove();
  container = undefined;
});
const id = "h".repeat(32);
function createFixturePort(
  control: PreviewAuthenticationPort["control"],
  launch: NonNullable<PreviewAuthenticationPort["launch"]>,
  onReturn: NonNullable<PreviewAuthenticationPort["onReturn"]>,
): PreviewAuthenticationPort {
  return { control, launch, onReturn };
}
async function fixture(width: number) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  let app = "a".repeat(32);
  let active = true;
  let callback: (id: string) => void = () => {};
  const control: PreviewAuthenticationPort["control"] = async (input) => {
    const base = {
      type: "amble.preview.auth.status",
      previewAuthentication: true,
    } as const;
    if (input.operation === "status")
      return { ...base, state: "intent", intent: { providerId: "google", appAttemptId: app } };
    if (input.operation === "begin")
      return {
        ...base,
        state: "pending",
        attemptId: id,
        appAttemptId: app,
        launchUrl: "https://authentication.long-provider-example.com/start",
        providerLabel: "Google Workspace for an unusually long organisation name",
        hostname: "authentication.long-provider-example.com",
        remainingMs: 180000,
      };
    return {
      ...base,
      state: input.operation === "complete" ? "returned" : "cancelled",
      attemptId: id,
    };
  };
  const launch = vi.fn(async (_id: string) => {});
  const port = createFixturePort(control, launch, (listener) => {
    callback = listener;
    return () => {
      callback = () => {};
    };
  });
  container = document.createElement("div");
  document.body.append(container);
  container.style.cssText = "background:#141414;color:white;min-height:400px;font-family:system-ui";
  root = createRoot(container);
  const render = async () => {
    await act(async () =>
      root!.render(
        <>
          <PreviewAuthenticationSurface
            port={port}
            active={active}
            title="A very long shared application name for the original requesting device"
          />
          <textarea aria-label="App draft" defaultValue="Keep my original unsaved app draft" />
          <p>The original app stays open on this device.</p>
        </>,
      ),
    );
  };
  await render();
  return {
    launch,
    returned: () => callback(id),
    render,
    hide: () => (active = false),
    show: () => (active = true),
    fresh: () => (app = "b".repeat(32)),
  };
}
test("actual themed continuation wraps at desktop and compact widths, retaining app drafts through return", async () => {
  for (const width of [1200, 390]) {
    const f = await fixture(width);
    await expect.element(page.getByRole("button", { name: "Continue sign-in" })).toBeVisible();
    const buttons = Array.from(container!.querySelectorAll<HTMLElement>("[role=button],button"));
    for (const button of buttons) {
      const box = button.getBoundingClientRect();
      expect(box.right).toBeLessThanOrEqual(width + 1);
      if (width === 390) expect(box.height).toBeGreaterThanOrEqual(44);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../output/v018-fixes-20261012/preview/auth-${width}.png`,
    });
    if (width === 390) {
      container!
        .querySelectorAll<HTMLElement>('[dir="auto"]')
        .forEach((node) => (node.style.fontSize = "20px"));
      for (const button of buttons)
        expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(width + 1);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: "../../../../output/v018-fixes-20261012/preview/auth-390-enlarged.png",
      });
    }
    await page.getByRole("button", { name: "Continue sign-in" }).click();
    expect(f.launch).toHaveBeenCalledWith(id);
    await act(async () => f.returned());
    await expect
      .element(page.getByText("Returned to the app. The app will check its sign-in result."))
      .toBeVisible();
    expect(container!.querySelector("textarea")!.value).toBe("Keep my original unsaved app draft");
    await act(async () => root!.unmount());
    root = undefined;
    container!.remove();
    container = undefined;
  }
});
test("hidden then active with the same port permits fresh sign-in without renewing retired marker", async () => {
  const f = await fixture(390);
  await expect.element(page.getByRole("button", { name: "Continue sign-in" })).toBeVisible();
  f.hide();
  await f.render();
  f.show();
  await f.render();
  expect(container!.textContent).not.toContain("Continue sign-in");
  f.fresh();
  await expect.element(page.getByRole("button", { name: "Continue sign-in" })).toBeVisible();
  await page.getByRole("button", { name: "Continue sign-in" }).click();
  expect(f.launch).toHaveBeenCalledTimes(1);
  expect(container!.querySelector("textarea")!.value).toBe("Keep my original unsaved app draft");
});
test("a no-intent status failure names the check and recovers while preserving the app draft", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 900);
  const control = vi
    .fn<PreviewAuthenticationPort["control"]>()
    .mockRejectedValue(new Error("private response content"));
  const launch = vi.fn(async () => {});
  const port = createFixturePort(control, launch, () => () => {});
  container = document.createElement("div");
  container.style.cssText = "background:#141414;color:white;min-height:300px";
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <>
        <PreviewAuthenticationSurface port={port} />
        <textarea aria-label="App draft" defaultValue="Retain this draft" />
      </>,
    ),
  );
  await expect
    .element(
      page.getByText("Could not check preview sign-in availability. Amble will check again."),
    )
    .toBeVisible();
  expect(container.textContent).not.toContain("Sign-in could not open or return");
  expect(container.textContent).not.toContain("private response content");
  expect(launch).not.toHaveBeenCalled();
  expect(control.mock.calls.every(([input]) => input.operation === "status")).toBe(true);
  await page.screenshot({
    path: "../../../../output/v018-fixes-20261012/preview/auth-status-390.png",
  });
  control.mockResolvedValue({ type: "amble.preview.auth.status", state: "unavailable" });
  await expect.element(page.getByTestId("preview-authentication")).not.toBeInTheDocument();
  expect(container.querySelector("textarea")!.value).toBe("Retain this draft");
});
