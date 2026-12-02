import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { NativeBuildReadinessView } from "./panel";
import { createNativeBuildReadinessModel } from "./model";
import type { NativeBuildReadinessClient } from "@getpaseo/client/native-build-readiness";
import { darkTheme as pageDarkTheme } from "@/styles/theme";

const LONG_LABELS = {
  project: "A long project name for development and release validation",
  computer: "My connected Mac with an unusually long display name",
  target: "Example application / iPhone Simulator",
};
const NATIVE_LABELS = { project: "Project", computer: "Mac", target: "Native build" };
const fixture = vi.hoisted(() => ({ compact: false }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "00000000-0000-4000-8000-000000000001" }));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.compact,
}));
vi.mock("react-native-unistyles", async (original) => {
  const actual = await original<typeof import("react-native-unistyles")>();
  const { darkTheme } = await import("@/styles/theme");
  type Styles = Record<string, unknown>;
  return {
    ...actual,
    useUnistyles: () => ({ theme: darkTheme, rt: { breakpoint: fixture.compact ? "xs" : "lg" } }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      ...actual.StyleSheet,
      create: (styles: Styles | ((theme: typeof darkTheme) => Styles)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: typeof darkTheme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof darkTheme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(darkTheme),
          ...uniProps?.(darkTheme),
        });
      },
  };
});
test.each([320, 1200])(
  "real themed readiness controls preserve scope, all statuses and recovery at %ipx",
  async (width) => {
    fixture.compact = width < 500;
    await page.viewport(width, 1000);
    const peer = { serverId: "mac", projectId: "project", workspaceId: "workspace" };
    const binding = {
      source: peer,
      target: peer,
      sourceDigest: null,
      intent: { kind: "simulator-preview" as const, nativeTargetId: "ios_target" },
    };
    const client: NativeBuildReadinessClient = {
      inspect: async (input) => ({
        kind: "report",
        inspectionId: input.inspectionId,
        binding,
        selectionRevision: "selection",
        checkedAt: "2026-10-24T12:00:00.000Z",
        status: "unavailable",
        requirements: [
          {
            id: "source",
            status: "ready",
            required: true,
            code: "NATIVE_BUILD_READINESS_CHECKED",
            recovery: null,
          },
          {
            id: "xcode",
            status: "missing",
            required: true,
            code: "NATIVE_BUILD_READINESS_MISSING",
            recovery: "show-mac-toolchain-setup",
          },
          {
            id: "storage",
            status: "unknown",
            required: true,
            code: "NATIVE_BUILD_READINESS_UNKNOWN",
            recovery: "check-build-storage",
          },
          {
            id: "flutter-sdk",
            status: "unsupported",
            required: false,
            code: "NATIVE_BUILD_READINESS_UNSUPPORTED",
            recovery: null,
          },
          {
            id: "signing",
            status: "not-required",
            required: false,
            code: "NATIVE_BUILD_READINESS_NOT_REQUIRED",
            recovery: null,
          },
        ],
      }),
      cancel: async (input) => ({ kind: "cancelled", inspectionId: input.inspectionId }),
    };
    const recover = vi.fn();
    const model = createNativeBuildReadinessModel({
      binding,
      sourceReceipt: null,
      connection: () => ({ identity: "one", client }),
      recover,
    });
    const container = document.createElement("div");
    container.style.cssText = `width:100%;padding:16px;box-sizing:border-box;background:${pageDarkTheme.colors.surface0};min-height:100vh`;
    document.body.style.margin = "0";
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(<NativeBuildReadinessView model={model} labels={LONG_LABELS} />),
      );
      await page.getByRole("button", { name: "Check readiness", exact: true }).click();
      await expect
        .element(
          page.getByText("Some prerequisites could not be verified. Review the unknown items."),
        )
        .toBeVisible();
      await expect.element(page.getByText("Not required", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Show Xcode setup for Xcode", exact: true }).click();
      expect(recover).toHaveBeenCalledWith("show-mac-toolchain-setup", binding);
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      if (fixture.compact)
        for (const button of container.querySelectorAll("button"))
          expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(40);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      await page.screenshot({
        path: `../../../../../../../output/capmac-development-workflows/readiness/readiness-dark-${width}.png`,
      });
      await act(async () => {
        model.setActive(false);
      });
      await expect
        .element(page.getByRole("button", { name: "Check again", exact: true }))
        .toBeDisabled();
    } finally {
      await act(async () => root.unmount());
      container.remove();
      model.close();
    }
  },
);
test("older/disconnected hosts show unavailable without removing the check recovery", async () => {
  const peer = { serverId: "mac", projectId: "project", workspaceId: "workspace" };
  const model = createNativeBuildReadinessModel({
    binding: {
      source: peer,
      target: peer,
      sourceDigest: null,
      intent: { kind: "native-build", nativeTargetId: "ios_target", configuration: "Debug" },
    },
    sourceReceipt: null,
    connection: () => null,
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(<NativeBuildReadinessView model={model} labels={NATIVE_LABELS} />),
    );
    await page.getByRole("button", { name: "Check readiness", exact: true }).click();
    await expect
      .element(
        page.getByText(
          "Readiness is unavailable on this connection. Reconnect or update the selected host.",
        ),
      )
      .toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    model.close();
  }
});
