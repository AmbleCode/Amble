import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { StartupSplashScreen } from "@/screens/startup-splash-screen";
import { AmbleStartupMark } from "./startup-mark";

const fixture = vi.hoisted(() => ({ dark: true, desktop: true, reduced: true }));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.mock("expo-asset", () => ({ Asset: { fromModule: (uri: string) => ({ uri }) } }));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("react-i18next", async (importOriginal) => {
  const t = (key: string) => key;
  // The startup repair result reads its copy from the shared i18n instance.
  return { ...(await importOriginal<object>()), useTranslation: () => ({ t }) };
});
vi.mock("@/desktop/daemon/desktop-daemon", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getDesktopDaemonLogs: async () => ({ contents: "Startup diagnostic", logPath: "lyre.log" }),
  // This fixture stands for a host that predates the repair command; it never clicks Repair.
  repairDesktopStartupFiles: async () => null,
}));
vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getIsElectron: () => fixture.desktop,
}));
vi.mock("lucide-react-native", async () => import("lucide-react"));
vi.mock("react-native-svg", async () => {
  // Import the package's web elements directly; its aggregate entry pulls native Fabric into Vite.
  const svg = (await import(
    // @ts-expect-error The web-only package entry has no declaration file.
    "react-native-svg/lib/module/elements.web.js"
  )) as typeof import("react-native-svg");
  return {
    ...(await import("../../../../test-stubs/react-native-svg-elements")),
    default: svg.default,
    Defs: svg.Defs,
    LinearGradient: svg.LinearGradient,
    Image: svg.Image,
    Mask: svg.Mask,
    Rect: svg.Rect,
    Stop: svg.Stop,
  };
});
vi.mock("react-native-reanimated", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useReducedMotion: () => fixture.reduced,
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.dark ? darkTheme : lightTheme);
  return {
    StyleSheet: {
      create: (styles: object | ((theme: ReturnType<typeof current>) => Record<string, unknown>)) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key) => styles(current())[String(key)] })
          : styles,
    },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    withUnistyles:
      (Component: React.ElementType, map?: (theme: ReturnType<typeof current>) => object) =>
      ({ uniProps, ...props }: { uniProps?: (theme: ReturnType<typeof current>) => object }) =>
        React.createElement(Component, {
          ...props,
          ...map?.(current()),
          ...uniProps?.(current()),
        }),
  };
});

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let samplingFrame: number | undefined;
const failedBootstrap = { splashError: "Host could not start", retry: vi.fn() };
afterEach(async () => {
  if (samplingFrame !== undefined) cancelAnimationFrame(samplingFrame);
  samplingFrame = undefined;
  vi.restoreAllMocks();
  await act(async () => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

async function mount(width: number, dark: boolean, reduced = true) {
  fixture.dark = dark;
  fixture.desktop = width > 720;
  fixture.reduced = reduced;
  await page.viewport(width, 800);
  document.body.style.margin = "0";
  container = document.createElement("div");
  container.style.cssText = "display:flex;min-height:100vh";
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(<StartupSplashScreen />));
  await expect.poll(() => container!.querySelector("img")?.naturalWidth).toBeGreaterThan(0);
}

test.each([
  [1280, true],
  [1280, false],
  [320, true],
  [320, false],
  [390, true],
  [390, false],
] as const)("silver ribbon startup at %ipx, dark=%s", async (width, dark) => {
  await mount(width, dark);
  const mark = page.getByTestId("amble-loading-mark").element();
  expect(container!.scrollWidth).toBeLessThanOrEqual(width);
  expect(mark.getBoundingClientRect().width).toBeGreaterThanOrEqual(96);
  expect(container!.querySelector("img")!.naturalWidth).toBe(1024);
  expect(container!.querySelector('[data-testid="amble-loading-sheen"]')).toBeNull();
  expect(page.getByTestId("startup-splash").element().textContent).toBe("");
  await page.screenshot({
    path: `../../../../../../output/launcher-only-branding-20261107/${dark ? "dark" : "light"}-${width}.png`,
  });
});

test.each([true, false])("the smaller checking mark remains visible, dark=%s", async (dark) => {
  await mount(320, dark);
  await act(async () => root!.render(<AmbleStartupMark />));
  const mark = page.getByTestId("amble-loading-mark").element();
  expect(mark.getBoundingClientRect().width).toBe(96);
  expect(mark.querySelector('[aria-label="Amble"]')).not.toBeNull();
});

test("the silver sweep moves across an alpha-clipped logo, then rests", async () => {
  await mount(1280, true, false);
  const sweep = () => page.getByTestId("amble-sheen-sweep").element();
  const maskId = sweep().getAttribute("mask")!.slice(5, -1);
  const mask = container!.querySelector(`[id="${maskId}"]`)!;
  expect(getComputedStyle(mask).maskType).toBe("alpha");
  expect(mask.querySelector("image")?.getAttribute("href")).toContain("amble-symbol");
  await expect.poll(() => Number(sweep().getAttribute("x"))).toBeGreaterThan(-20);
  await page.screenshot({
    path: "../../../../../../../output/launcher-only-branding-20261107/sheen-desktop.png",
  });
  await expect.poll(() => Number(sweep().getAttribute("x"))).toBe(150);
  await new Promise((resolve) => setTimeout(resolve, 350));
  expect(Number(sweep().getAttribute("x"))).toBe(150);
  expect(container!.querySelectorAll("linearGradient")).toHaveLength(1);
  await act(async () => root!.render(<div>Library ready</div>));
  await expect.element(page.getByText("Library ready")).toBeVisible();
  expect(container!.querySelector('[data-testid="amble-loading-mark"]')).toBeNull();
}, 12000);

test("startup can leave immediately while the sheen is moving", async () => {
  await mount(320, false, false);
  expect(container!.querySelector('[data-testid="amble-loading-sheen"]')).not.toBeNull();
  await act(async () => root!.render(<div>Library ready</div>));
  await expect.element(page.getByText("Library ready")).toBeVisible();
  expect(container!.querySelector('[data-testid="amble-loading-mark"]')).toBeNull();
});

test("startup failures retain diagnostics and retry", async () => {
  await mount(320, true);
  failedBootstrap.retry.mockClear();
  await act(async () => root!.render(<StartupSplashScreen bootstrapState={failedBootstrap} />));
  await expect.element(page.getByText("Host could not start")).toBeVisible();
  await expect.element(page.getByText("Startup diagnostic")).toBeVisible();
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  expect(failedBootstrap.retry).toHaveBeenCalledOnce();
  expect(container!.querySelector('[data-testid="amble-loading-mark"]')).toBeNull();
});
