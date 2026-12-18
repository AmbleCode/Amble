import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ExtensionDemoView } from "./demo-view";
import { BuiltExtensionDetail } from "./entry-detail";
import { builtExtensions } from "./built-catalog";
import { parseExtensionDemo } from "./demo";
import { resolveDemoImage } from "./demo-media";
import { extensionDemoResources } from "@/i18n/resources/extension-demo";
import { darkTheme, lightTheme } from "@/styles/theme";

vi.mock("expo-router", () => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useLocalSearchParams: () => ({}),
  useGlobalSearchParams: () => ({}),
  usePathname: () => "/",
  useFocusEffect: () => undefined,
  useRootNavigationState: () => ({ key: "root" }),
  Redirect: () => null,
  Stack: Object.assign(() => null, { Screen: () => null, Protected: () => null }),
}));
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
const fixture = vi.hoisted(() => ({
  dark: false,
  install: vi.fn(),
  remove: vi.fn(),
  toggle: vi.fn(),
}));
vi.mock("./use-addon-install", () => ({
  useAddonInstall: () => ({ supported: false, state: { kind: "idle" }, install: fixture.install }),
}));
vi.mock("./use-addon-manage", () => ({
  useAddonManage: () => ({
    supported: false,
    state: { kind: "idle" },
    remove: fixture.remove,
    setEnabled: fixture.toggle,
  }),
}));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({
    t: (key: string, values: Record<string, unknown> = {}) => {
      const value = key.startsWith("extensionDemo.")
        ? extensionDemoResources.en[key.slice(14) as keyof typeof extensionDemoResources.en]
        : key;
      return value.replace(/\{\{(\w+)\}\}/gu, (_, name: string) => String(values[name]));
    },
  }),
}));
vi.mock("react-native-unistyles", async () => {
  const themes = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: fixture.dark ? themes.darkTheme : themes.lightTheme, rt: {} }),
    StyleSheet: {
      create: (factory: unknown) =>
        typeof factory === "function"
          ? new Proxy(
              {},
              {
                get: (_, key) => factory(fixture.dark ? themes.darkTheme : themes.lightTheme)[key],
              },
            )
          : factory,
    },
    withUnistyles: (component: unknown) => component,
    UnistylesRuntime: { themeName: "light" },
  };
});

const unknownInstallation = { kind: "unknown" } as const;
const onBack = () => {};
const brokenImage = () => ({ uri: "data:image/png;base64,broken" });
const design = builtExtensions.find((item) => item.id === "amble-design")!;
const recordedDesign = parseExtensionDemo(design.demo)!;
const navigationDemo = {
  ...recordedDesign,
  steps: [
    recordedDesign.steps[0],
    { ...recordedDesign.steps[0], caption: "Second real capture caption" },
  ],
};
let root: Root | undefined;
let container: HTMLDivElement | undefined;
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  vi.unstubAllGlobals();
});
async function mount(content: React.ReactNode, width = 1280, dark = false) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.dark = dark;
  await page.viewport(width, 900);
  document.body.style.margin = "0";
  container = document.createElement("div");
  const theme = dark ? darkTheme : lightTheme;
  container.style.cssText = `max-width:720px;margin:auto;padding:16px;box-sizing:border-box;background:${theme.colors.surface0}`;
  document.body.style.background = theme.colors.surface0;
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(content));
}

test.each([
  { width: 1280, dark: true },
  { width: 390, dark: false },
])(
  "detail leads with the real demo at $width, keeps requirements before install and does no host work",
  async ({ width, dark }) => {
    const entry = builtExtensions.find((item) => item.id === "amble-design")!;
    await mount(
      <BuiltExtensionDetail
        entry={entry}
        subtitle="Source demo"
        downloadStatus="ready"
        installed={unknownInstallation}
        onBack={onBack}
        showBack
        heading
      />,
      width,
      dark,
    );
    await expect.element(page.getByTestId("extension-demo-image")).toBeVisible();
    const text = container!.textContent!;
    expect(text.indexOf("Demo")).toBeLessThan(text.indexOf("Requirements"));
    expect(text.indexOf("Requirements")).toBeLessThan(text.indexOf("Get this extension"));
    const image = container!.querySelector<HTMLImageElement>("img[alt]")!;
    await expect.poll(() => image.complete && image.naturalWidth > 0).toBe(true);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    expect(fixture.install).not.toHaveBeenCalled();
    expect(fixture.remove).not.toHaveBeenCalled();
    expect(fixture.toggle).not.toHaveBeenCalled();
    await page.screenshot({
      path: `../../../../.vitest-screenshots/f9-demo-detail-${width}.png`,
      element: container!,
    });
  },
);

test("demo has alt text, keyboard navigation, bounded controls and resets for another entry", async () => {
  const source = builtExtensions.find((item) => item.id === "amble-design")!;
  const parsed = parseExtensionDemo(source.demo)!;

  await mount(
    <ExtensionDemoView
      demo={navigationDemo}
      extensionName="Amble Design"
      extensionVersion={source.version}
    />,
  );
  const stage = page.getByRole("group", { name: /Amble Design demo walkthrough/ });
  expect(resolveDemoImage(parsed.steps[0].image)).not.toBeNull();
  expect(container!.querySelector("img")?.alt).toBe(parsed.steps[0].alt);
  await act(async () => (stage.element() as HTMLElement).focus());
  await userEvent.keyboard("{ArrowRight}");
  await expect
    .element(page.getByText("Second real capture caption", { exact: true }))
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "Next step", exact: true })).toBeDisabled();
  await userEvent.keyboard("{ArrowLeft}");
  await expect
    .element(page.getByRole("button", { name: "Previous step", exact: true }))
    .toBeDisabled();
  await act(async () =>
    root!.render(
      <ExtensionDemoView demo={null} extensionName="Other extension" extensionVersion="1" />,
    ),
  );
  await expect.element(page.getByText("No demo available yet", { exact: true })).toBeVisible();
  expect(container!.querySelector("img")).toBeNull();
  await page.screenshot({
    path: "../../../../.vitest-screenshots/f9-demo-unavailable.png",
    element: container!,
  });
});

test("an image load failure keeps an explicit unavailable message and the text walkthrough", async () => {
  const parsed = parseExtensionDemo(
    builtExtensions.find((entry) => entry.id === "amble-design")!.demo,
  )!;
  await mount(
    <ExtensionDemoView
      demo={parsed}
      extensionName="Amble Design"
      extensionVersion="0.1.0"
      resolveImage={brokenImage}
    />,
  );
  await expect
    .element(page.getByText("This demo image is unavailable.", { exact: true }))
    .toBeVisible();
  expect(container!.textContent).toContain(parsed.walkthrough![0]);
});
