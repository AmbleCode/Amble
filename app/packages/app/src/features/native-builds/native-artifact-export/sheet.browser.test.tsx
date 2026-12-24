import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { NativeArtifactExportView } from "./sheet";
import { createNativeArtifactExportModel } from "./model";
import { input, inspection, receipt } from "./test-fixture";
import type { Theme } from "@/styles/theme";
import type { NativeArtifactExportUiClient } from "./download";
const fixture = vi.hoisted(() => ({ compact: false }));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.compact,
}));
vi.mock("react-native-unistyles", async (original) => {
  const actual = await original<Record<string, unknown>>();
  const { lightTheme } = await import("@/styles/theme");
  return {
    ...actual,
    StyleSheet: {
      create: (factory: object | ((theme: Theme) => object)) =>
        typeof factory === "function" ? factory(lightTheme) : factory,
    },
    withUnistyles: (component: unknown) => component,
  };
});
test.each([320, 390, 1200])(
  "export review and checked result remain reachable at %ipx",
  async (width) => {
    fixture.compact = width < 600;
    await page.viewport(width, 900);
    const container = document.createElement("div");
    container.style.padding = "16px";
    container.style.maxWidth = "560px";
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const request = vi.fn<NativeArtifactExportUiClient["request"]>(async ({ action }) =>
      action.kind === "inspect"
        ? { kind: "reviewed", inspection }
        : {
            kind: "status",
            job: { operationId: "export", state: "completed", code: null, receipt },
          },
    );
    const model = createNativeArtifactExportModel({
      input,
      connection: () => ({ identity: "connection", client: { request } }),
      download: async () => ({ status: "saved" }),
      operationId: () => "export",
    });
    try {
      await act(async () => root.render(<NativeArtifactExportView model={model} />));
      expect(request).not.toHaveBeenCalled();
      await page.getByRole("button", { name: "Review export", exact: true }).click();
      await expect.element(page.getByText("unknown", { exact: true })).toBeVisible();
      await page.screenshot({ path: `captures/native-export-${width}-review.png` });
      await page.getByRole("button", { name: "Export IPA", exact: true }).click();
      await expect
        .element(page.getByText("Signed IPA ready to download.", { exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Download IPA", exact: true }))
        .toBeVisible();
      await page.screenshot({ path: `captures/native-export-${width}-complete.png` });
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.getByRole("button", { name: "Download IPA", exact: true }).click();
      await expect
        .element(page.getByText("IPA saved on this computer.", { exact: true }))
        .toBeVisible();
    } finally {
      await act(async () => root.unmount());
      model.close();
      container.remove();
    }
  },
);
