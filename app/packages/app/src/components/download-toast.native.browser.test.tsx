import { createElement, type ElementType } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { DownloadToast } from "./download-toast";
import { useDownloadStore, type Download } from "@/stores/download-store";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";

const nativeFixture = vi.hoisted(() => ({ light: false, share: vi.fn(), available: vi.fn() }));
vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/platform")>()),
  isWeb: false,
}));
vi.mock("expo-file-system", () => ({ File: vi.fn(), Paths: {} }));
vi.mock("expo-file-system/legacy", () => ({}));
vi.mock("expo-sharing", () => ({
  isAvailableAsync: nativeFixture.available,
  shareAsync: nativeFixture.share,
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme: nativeDarkTheme, lightTheme: nativeLightTheme } =
    await import("@/styles/theme");
  const theme = () => (nativeFixture.light ? nativeLightTheme : nativeDarkTheme);
  return {
    useUnistyles: () => ({
      theme: theme(),
      rt: { breakpoint: window.innerWidth < 768 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => {} },
    withUnistyles: (Component: ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return createElement(Component, { ...props, ...uniProps?.(theme()) });
      },
    StyleSheet: {
      create: (styles: object | ((theme: Theme) => object)) =>
        new Proxy(
          {},
          {
            get: (_target, key) =>
              Reflect.get(typeof styles === "function" ? styles(theme()) : styles, key),
          },
        ),
    },
  };
});
vi.mock("lucide-react-native", async () => {
  const original = await vi.importActual("lucide-react-native");
  const icons = await Promise.all(
    Object.entries({
      Check: "check",
      X: "x",
      XCircle: "circle-x",
      ArrowDownToLine: "arrow-down-to-line",
    }).map(async ([name, path]) => {
      const icon = await vi.importActual<{ default: ElementType }>(
        `lucide-react-native/icons/${path}`,
      );
      return [name, icon.default];
    }),
  );
  return { ...original, ...Object.fromEntries(icons) };
});
vi.mock("react-native-svg", () => ({
  Svg: (props: Record<string, unknown>) => createElement("svg", props),
  Path: (props: Record<string, unknown>) => createElement("path", props),
  Circle: (props: Record<string, unknown>) => createElement("circle", props),
  Line: (props: Record<string, unknown>) => createElement("line", props),
  Polyline: (props: Record<string, unknown>) => createElement("polyline", props),
}));
const container = document.createElement("div");
document.body.appendChild(container);
const root = createRoot(container);
// Each attempt keeps its own captures beside the input-bound check receipt.
const captures = `../../../../../output/mobile-downloads-20261022/browser-${Date.now()}`;
afterEach(() => {
  flushSync(() => root.render(null));
  useDownloadStore.setState({ downloads: new Map(), activeDownloadId: null });
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  nativeFixture.share.mockReset();
  nativeFixture.available.mockReset();
});
afterAll(() => {
  root.unmount();
  container.remove();
});
function completed(id = "completed", localFileId: string | undefined = "local-save"): Download {
  return {
    id,
    serverId: "remote",
    scopeId: "workspace",
    fileName: "Amble-2026-10-16-long-generated-spreadsheet-for-review.xlsx",
    path: "C:/sending-computer/private/report.xlsx",
    status: "complete",
    localFileId,
    startedAt: 1,
  };
}
function show(...downloads: Download[]) {
  flushSync(() => {
    useDownloadStore.setState({
      downloads: new Map(downloads.map((download) => [download.id, download])),
      activeDownloadId: downloads[0]?.id ?? null,
    });
    root.render(<DownloadToast />);
  });
}

for (const theme of ["dark", "light"] as const)
  for (const width of [320, 390]) {
    test(`phone save/share, busy state and retry at ${width}px in ${theme} (native ports mocked)`, async () => {
      nativeFixture.light = theme === "light";
      document.body.style.background = (
        nativeFixture.light ? lightTheme : darkTheme
      ).colors.background;
      nativeFixture.available.mockResolvedValue(true);
      await page.viewport(width, 844);
      await i18n.changeLanguage("en");
      show({
        ...completed(),
        localFileId: undefined,
        nativeFile: {
          uri: "file:///phone-cache/report.xlsx",
          mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
      });
      await expect.element(page.getByText("Ready to save or share", { exact: true })).toBeVisible();
      const share = page.getByRole("button", { name: "Save or share", exact: true });
      await expect.element(share).toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Open", exact: true }))
        .not.toBeInTheDocument();
      await expect
        .element(page.getByRole("button", { name: "Show in folder", exact: true }))
        .not.toBeInTheDocument();
      const bounds = share.element().getBoundingClientRect();
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      expect(bounds.left).toBeGreaterThanOrEqual(16);
      expect(bounds.right).toBeLessThanOrEqual(width - 16);
      expect(document.documentElement.scrollWidth).toBe(width);
      expect(container.textContent).not.toContain("phone-cache");
      await page.screenshot({ path: `${captures}/phone-save-share-${theme}-${width}.png` });
      let reject!: (error: Error) => void;
      nativeFixture.share.mockImplementationOnce(
        () => new Promise<void>((_done, fail) => (reject = fail)),
      );
      await share.click();
      await expect.element(share).toBeDisabled();
      expect(nativeFixture.share).toHaveBeenCalledOnce();
      reject(new Error("file:///private/secret.xlsx"));
      await expect.element(page.getByRole("alert")).toHaveTextContent(/DOWNLOAD_SHARE_FAILED/);
      await expect.element(share).not.toBeDisabled();
      expect(container.textContent).not.toContain("secret.xlsx");
      await page.screenshot({ path: `${captures}/phone-share-error-${theme}-${width}.png` });
      nativeFixture.share.mockResolvedValueOnce(undefined);
      await share.click();
      await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
      expect(nativeFixture.share).toHaveBeenCalledTimes(2);
      await page.getByRole("button", { name: "Close", exact: true }).click();
      expect(useDownloadStore.getState().downloads.size).toBe(0);
    });
  }
