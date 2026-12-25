import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { darkTheme, lightTheme } from "@/styles/theme";
import type { Theme } from "@/styles/theme";
import { ScreenshotButton } from "./screenshot-button";

const fixture = vi.hoisted(() => ({
  compact: false,
  dark: false,
  snapshot: vi.fn(),
  attach: vi.fn(),
  show: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/panels/pane-context", () => ({
  usePaneContext: () => ({
    workspace: { serverId: "host", workspaceId: "workspace" },
    target: { kind: "browser", browserId: "page" },
  }),
}));
vi.mock("@/desktop/host", () => ({
  isElectronRuntime: () => true,
  isElectronRuntimeMac: () => false,
  getDesktopHost: () => ({ browser: { captureElement: fixture.snapshot } }),
}));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<object>()),
  useIsCompactFormFactor: () => fixture.compact,
}));
vi.mock("@/constants/platform", async (original) => ({
  ...(await original<object>()),
  getIsElectron: () => true,
}));
vi.mock("@/contexts/toast-context", () => {
  const toastMock = {
    useToast: () => ({ show: fixture.show, error: fixture.error }),
  };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("./screenshot", () => ({ attachViewportScreenshot: fixture.attach }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme: dark, lightTheme: light } = await import("@/styles/theme");
  const current = () => (fixture.dark ? dark : light);
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light" },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: object | ((theme: Theme) => object)) =>
        new Proxy(
          {},
          {
            get: (_, key) =>
              Reflect.get(typeof styles === "function" ? styles(current()) : styles, key),
          },
        ),
    },
    withUnistyles: (Component: React.ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return React.createElement(Component, { ...props, ...uniProps?.(current()) });
      },
  };
});

let root: ReturnType<typeof createRegistriesRoot>;
let container: HTMLDivElement;
let attached: string[];
beforeEach(() => {
  vi.clearAllMocks();
  attached = [];
  const canvas = document.createElement("canvas");
  canvas.width = 800;
  canvas.height = 600;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#e7edf3";
  context.fillRect(0, 0, 800, 600);
  context.fillStyle = "#172b4d";
  context.font = "32px sans-serif";
  context.fillText("App preview", 50, 70);
  context.fillStyle = "#2563eb";
  context.fillRect(100, 150, 300, 200);
  fixture.snapshot.mockResolvedValue(canvas.toDataURL());
  fixture.attach.mockImplementation(async (input) => {
    attached.push(await input.capture());
    return input.isActive() ? { kind: "draft", draftId: "feedback" } : undefined;
  });
  container = document.createElement("div");
  container.style.cssText = "display:flex;padding:16px";
  document.body.append(container);
  root = createRegistriesRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  document.body.style.background = "";
});

test.each([
  { width: 1200, height: 800, dark: true },
  { width: 390, height: 800, dark: false },
  { width: 320, height: 480, dark: true },
  { width: 844, height: 390, dark: false },
])("click attaches the page; hold selects a crop at $width px", async ({ width, height, dark }) => {
  fixture.compact = width < 500;
  fixture.dark = dark;
  await page.viewport(width, height);
  document.body.style.background = (dark ? darkTheme : lightTheme).colors.surface1;
  await act(async () => root.render(<ScreenshotButton compact={fixture.compact} />));
  const button = page.getByRole("button", { name: "Attach app screenshot", exact: true });
  await button.click();
  await expect.poll(() => attached.length).toBe(1);
  expect(attached[0]).toBe(await fixture.snapshot.mock.results[0]!.value);
  expect(document.querySelector('[data-testid="preview-crop-sheet"]')).toBeNull();
  fixture.attach.mockClear();
  fixture.show.mockClear();
  await button.click({ delay: 650 });
  await expect.element(page.getByTestId("preview-crop-sheet")).toBeVisible();
  await expect.element(page.getByTestId("preview-crop-attach")).toBeDisabled();
  const canvas = page.getByTestId("preview-crop-sheet").element();
  expect(canvas.textContent).toBe("CancelAttach");
  expect(canvas.querySelector('[data-testid="preview-crop-region"]')).toBeNull();
  expect(canvas.querySelector('[data-testid="preview-crop-reset"]')).toBeNull();
  expect(fixture.attach).not.toHaveBeenCalled();
  expect(fixture.show).not.toHaveBeenCalled();
  const selection = page.getByTestId("preview-crop-selection");
  const bounds = selection.element().getBoundingClientRect();
  await userEvent.dragAndDrop(selection, selection, {
    sourcePosition: { x: 20, y: 20 },
    targetPosition: { x: bounds.width * 0.7, y: bounds.height * 0.7 },
  });
  await expect.element(page.getByTestId("preview-crop-attach")).toBeEnabled();
  const cancelBounds = page.getByTestId("preview-crop-cancel").element().getBoundingClientRect();
  const attachBounds = page.getByTestId("preview-crop-attach").element().getBoundingClientRect();
  expect(Math.abs(cancelBounds.top - attachBounds.top)).toBeLessThanOrEqual(1);
  expect(cancelBounds.right).toBeLessThan(attachBounds.left);
  for (const id of ["preview-crop-cancel", "preview-crop-attach"]) {
    const rect = page.getByTestId(id).element().getBoundingClientRect();
    expect(rect.left).toBeGreaterThanOrEqual(0);
    expect(rect.right).toBeLessThanOrEqual(width);
    expect(rect.bottom).toBeLessThanOrEqual(height);
  }
  await page.screenshot({
    path: `../../../../../../../output/screenshot-direct-crop-20261016/crop-${width}.png`,
  });
  await page.getByTestId("preview-crop-attach").click();
  await expect.poll(() => attached.length).toBe(2);
  expect(fixture.attach).toHaveBeenCalledOnce();
  const image = new Image();
  image.src = attached[1]!;
  await image.decode();
  expect(image.naturalWidth).toBeLessThan(800);
  expect(image.naturalHeight).toBeLessThan(600);
  await expect.element(page.getByTestId("preview-crop-sheet")).not.toBeInTheDocument();
  expect(fixture.snapshot).toHaveBeenCalledTimes(2);
  expect(fixture.error).not.toHaveBeenCalled();
});

test("cancel and keyboard activation preserve the two distinct actions", async () => {
  fixture.compact = false;
  await act(async () => root.render(<ScreenshotButton compact={false} />));
  const button = page.getByRole("button", { name: "Attach app screenshot", exact: true });
  await button.click({ delay: 650 });
  await expect.element(page.getByTestId("preview-crop-cancel")).toBeVisible();
  await page.getByTestId("preview-crop-cancel").click();
  expect(attached).toEqual([]);
  (button.element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => attached.length).toBe(1);
  expect(document.querySelector('[data-testid="preview-crop-sheet"]')).toBeNull();
});

test("a tap never attaches the full page and Escape cancels the selection canvas", async () => {
  fixture.compact = false;
  await act(async () => root.render(<ScreenshotButton compact={false} />));
  await page
    .getByRole("button", { name: "Attach app screenshot", exact: true })
    .click({ delay: 650 });
  await expect.element(page.getByTestId("preview-crop-selection")).toBeVisible();
  await page.getByTestId("preview-crop-selection").click();
  await expect.element(page.getByTestId("preview-crop-attach")).toBeDisabled();
  expect(document.querySelector('[data-testid="preview-crop-region"]')).toBeNull();
  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByTestId("preview-crop-sheet")).not.toBeInTheDocument();
  expect(attached).toEqual([]);
});
