import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { NativeProjectSetupPanel } from "./native-project-setup";
import type {
  NativeProjectSetup,
  NativePreviewControlRequest,
  NativePreviewControlResponse,
} from "@getpaseo/protocol/native-preview-control";
import { lightTheme } from "@/styles/theme";

vi.mock("react-native-unistyles", async (original) => {
  const stub = await original<Record<string, unknown>>();
  const { lightTheme: foundationTheme } = await import("@/styles/theme");
  return {
    ...stub,
    StyleSheet: {
      create: (value: unknown) => (typeof value === "function" ? value(foundationTheme) : value),
    },
    useUnistyles: () => ({ theme: foundationTheme, rt: {} }),
  };
});
type Result = NativePreviewControlResponse["payload"]["result"];
const project: NativeProjectSetup = {
  kind: "expo",
  cliReady: true,
  platforms: [
    { platform: "ios", status: "missing" },
    { platform: "android", status: "missing" },
  ],
};
const missingDependencies: NativeProjectSetup = {
  ...project,
  cliReady: false,
  platforms: [
    { platform: "ios", status: "present" },
    { platform: "android", status: "missing" },
  ],
};

test("explicit Expo setup remains usable at desktop and narrow phone widths with the foundation theme", async () => {
  for (const width of [720, 320]) {
    await page.viewport(width, 720);
    const container = document.createElement("div");
    Object.assign(container.style, {
      width: "100%",
      boxSizing: "border-box",
      padding: "16px",
      background: lightTheme.colors.surface1,
      fontFamily: lightTheme.fontFamily.ui,
    });
    document.body.append(container);
    const root = createRoot(container);
    const recheck = vi.fn();
    const request = vi.fn(
      async (action: NativePreviewControlRequest["action"]): Promise<Result> => ({
        ok: true,
        projectPreparation: {
          platform: "android",
          phase: action.kind === "project-status" ? "completed" : "preparing",
        },
      }),
    );
    try {
      await act(async () =>
        root.render(
          <NativeProjectSetupPanel
            project={project}
            request={request}
            recheck={recheck}
            disabled={false}
          />,
        ),
      );
      expect(request).not.toHaveBeenCalled();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../../../../output/native-preview-fix-20261001/expo-setup-${width}.png`,
        element: container,
      });
      await page.getByRole("button", { name: "Prepare Android project" }).click();
      expect(request).toHaveBeenCalledWith({ kind: "project-prepare", platform: "android" });
      await expect.poll(() => recheck.mock.calls.length).toBe(1);
      await expect
        .element(page.getByText("Native project prepared. Choose a simulator to try it."))
        .toBeVisible();
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  }
});
test("missing dependencies, preserved native folders and cancellation produce useful recovery", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const request = vi.fn(
    async (action: NativePreviewControlRequest["action"]): Promise<Result> => ({
      ok: true,
      projectPreparation: {
        platform: "android",
        phase: action.kind === "project-cancel" ? "cancelled" : "preparing",
        ...(action.kind === "project-cancel" ? { code: "EXPO_SETUP_CANCELLED" as const } : {}),
      },
    }),
  );
  const recheck = vi.fn();
  try {
    await act(async () =>
      root.render(
        <NativeProjectSetupPanel
          project={missingDependencies}
          request={request}
          recheck={recheck}
          disabled={false}
        />,
      ),
    );
    await expect
      .element(page.getByRole("button", { name: "Prepare Android project" }))
      .toBeDisabled();
    await expect
      .element(page.getByRole("button", { name: "Prepare iOS project" }))
      .not.toBeInTheDocument();
    await act(async () =>
      root.render(
        <NativeProjectSetupPanel
          project={project}
          request={request}
          recheck={recheck}
          disabled={false}
        />,
      ),
    );
    await page.getByRole("button", { name: "Prepare Android project" }).click();
    await page.getByRole("button", { name: "Cancel native project setup" }).click();
    await expect.element(page.getByRole("alert")).toHaveTextContent("EXPO_SETUP_CANCELLED");
    expect(recheck).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("a lost setup response retains cancellation and does not claim the job finished", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const request = vi.fn(async (): Promise<Result | undefined> => undefined);
  const recheck = vi.fn();
  try {
    await act(async () =>
      root.render(
        <NativeProjectSetupPanel
          project={project}
          request={request}
          recheck={recheck}
          disabled={false}
        />,
      ),
    );
    await page.getByRole("button", { name: "Prepare Android project" }).click();
    await expect.element(page.getByRole("alert")).toHaveTextContent("Setup status is unavailable");
    await expect
      .element(page.getByRole("button", { name: "Cancel native project setup" }))
      .toBeVisible();
    await expect.element(page.getByRole("button", { name: "Prepare iOS project" })).toBeDisabled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
  expect(request).toHaveBeenCalledWith({ kind: "project-cancel" });
});
