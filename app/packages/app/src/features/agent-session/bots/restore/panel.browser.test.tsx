import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BotsRestorePanel } from "./panel";
import { emptyDotsData, readDotsData } from "../model";
import type { BotsRestorePorts } from "./controller";
import { saveFileToDevice } from "@/features/file-previews/device-file-save";

const appearance = vi.hoisted(() => ({ mode: "light" }));
vi.mock("@/features/file-previews/device-file-save", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  saveFileToDevice: vi.fn(
    async (_bytes: Uint8Array, _name: string, _options: unknown) => "browser" as const,
  ),
}));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: Palette, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Palette, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current(), { breakpoint: "md" }),
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});
test.each([
  [1440, "light"],
  [390, "dark"],
] as const)(
  "Bots restore reviews device copies and retries uncertain storage without duplication at %ipx %s",
  async (width, mode) => {
    appearance.mode = mode;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1100);
    let data = readDotsData({
      ...emptyDotsData(),
      dots: [{ id: "current", name: "Current", instructions: "", spaceId: null }],
      tasks: { current: "Keep my current draft" },
      selectedDotId: "current",
    });
    const before = JSON.stringify(data);
    const source = {
      ...emptyDotsData(),
      spaces: [{ id: "space", name: "Imported Space", description: "" }],
      pages: [
        {
          id: "page",
          spaceId: "space",
          title: "Imported page",
          content: "Source text",
          parentId: null,
          revision: 1,
          updatedAt: 1,
        },
      ],
    };
    let failed = false;
    let first = true;
    let id = 0;
    const change = vi.fn((update: Parameters<BotsRestorePorts["change"]>[0]) => {
      data = readDotsData(update(data));
      return true;
    });
    const flush = vi.fn(async () => {
      failed = first;
      first = false;
    });
    const confirm = vi.fn(async () => true);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    function Fixture() {
      const [ports] = useState<BotsRestorePorts>(() => ({
        getSnapshot: () => ({ data, ready: true, status: failed ? "error" : "saved", code: null }),
        change,
        flush,
        createId: () => `restored-${++id}`,
        isCurrent: () => true,
      }));
      return <BotsRestorePanel ports={ports} confirm={confirm} />;
    }
    const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
    try {
      await act(async () => root.render(<Fixture />));
      await click("Download current Bots backup");
      expect(saveFileToDevice).toHaveBeenCalledWith(
        expect.any(Uint8Array),
        "bot-backup.json",
        expect.objectContaining({ mimeType: "application/json" }),
      );
      const bytes = vi.mocked(saveFileToDevice).mock.calls.at(-1)![0];
      expect(JSON.stringify(JSON.parse(new TextDecoder().decode(bytes)))).toBe(before);
      await page
        .getByRole("textbox", { name: "Bots backup JSON", exact: true })
        .fill("broken-json");
      await click("Review backup import");
      await expect.element(page.getByRole("alert")).toHaveTextContent("DOTS_RESTORE_INVALID");
      expect(change).not.toHaveBeenCalled();
      await page
        .getByRole("textbox", { name: "Bots backup JSON", exact: true })
        .fill(JSON.stringify(source));
      await click("Review backup import");
      await expect.element(page.getByText("Import review", { exact: true })).toBeVisible();
      expect(change).not.toHaveBeenCalled();
      await click("Import device copies");
      expect(confirm).toHaveBeenCalledOnce();
      await expect
        .element(page.getByRole("alert"))
        .toHaveTextContent("DOTS_RESTORE_SAVE_UNCONFIRMED");
      expect(data.tasks.current).toBe("Keep my current draft");
      expect(data.selectedDotId).toBe("current");
      expect(data.pages).toHaveLength(1);
      await click("Retry saving imported copies");
      await expect
        .element(
          page.getByText("Device copies imported and saved. Existing work is preserved.", {
            exact: true,
          }),
        )
        .toBeVisible();
      expect(change).toHaveBeenCalledOnce();
      expect(data.pages).toHaveLength(1);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);
