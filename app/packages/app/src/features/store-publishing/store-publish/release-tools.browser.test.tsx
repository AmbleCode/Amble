import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { ReleaseToolsPage } from "./store-publish-toolkit";
import { createReleaseToolsModel } from "./release-tools-model";
import { i18n } from "@/i18n/i18next";

// Components read copy through the real i18n instance.
void i18n;

const fixture = vi.hoisted(() => ({
  mode: "dark" as "dark" | "light",
  textScale: 1,
  client: {
    listStoreActions: vi.fn(),
    inspectScreenshotScaffolds: vi.fn(),
    runStoreAction: vi.fn(),
    writeScreenshotScaffold: vi.fn(),
    saveStoreSigningCredential: vi.fn(),
    grantStoreProjectCodeConsent: vi.fn(),
  },
}));

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => fixture.client,
  useHosts: () => [],
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: (selector: (store: unknown) => unknown) =>
    selector({
      sessions: { s1: { serverInfo: { features: { storePublishStaticInspection: true } } } },
    }),
}));

// Render the shipped palettes and typography through RN-web, rather than the global
// unit-test theme. Only the native Unistyles binding is replaced for browser execution.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, size]) => [key, size * fixture.textScale]),
      ) as typeof theme.fontSize,
    };
  };
  type Styles = Record<string, unknown>;
  const resolve = (style: unknown) => {
    if (!style || typeof style !== "object") return style;
    return Object.fromEntries(
      Object.entries(style).map(([key, value]) => {
        if (value && typeof value === "object" && "xs" in value) {
          if (window.innerWidth >= 768 && "md" in value) return [key, value.md];
          return [key, value.xs];
        }
        return [key, value];
      }),
    );
  };
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              resolve(typeof styles === "function" ? styles(current())[key] : styles[key]),
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

async function mount(width: number, mode: "dark" | "light" = "dark", textScale = 1) {
  fixture.mode = mode;
  fixture.textScale = textScale;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  document.body.style.margin = "0";
  document.body.style.background = (mode === "dark" ? darkTheme : lightTheme).colors.background;
  await page.viewport(width, 844);
  const container = document.createElement("div");
  container.style.width = `${width}px`;
  container.style.height = "844px";
  container.style.display = "flex";
  container.style.flexDirection = "column";
  document.body.append(container);
  const root = createRoot(container);
  return {
    container,
    root,
    cleanup: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

function expectNoOverflow(container: HTMLElement, width: number) {
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  for (const text of container.querySelectorAll<HTMLElement>('[dir="auto"]'))
    expect(text.scrollWidth, text.textContent ?? "text").toBeLessThanOrEqual(text.clientWidth + 1);
  for (const control of container.querySelectorAll<HTMLElement>("button, [role=tab]"))
    expect(
      control.getBoundingClientRect().right,
      `${control.getAttribute("data-testid") ?? "control"}: ${control.textContent}`,
    ).toBeLessThanOrEqual(width + 1);
}

async function screenshot(name: string) {
  await page.screenshot({
    path: `../../../../../../../output/fastlane-tools-20260930/${name}.png`,
    fullPage: true,
  });
}

function resetFixtures() {
  fixture.client.inspectScreenshotScaffolds.mockReset().mockResolvedValue({ items: [] });
  fixture.client.runStoreAction.mockReset().mockResolvedValue({
    status: "failed",
    message: "SECRET host stderr",
    code: "STORE_FASTLANE_FAILED",
  });
  fixture.client.writeScreenshotScaffold
    .mockReset()
    .mockResolvedValue({ status: "written", message: "created" });
}

const supply = {
  id: "android.supply",
  targets: ["mobile"],
  platform: "android",
  group: "Upload",
  label: "Upload to Google Play",
  summary: "Uploads the built bundle to a Play track with the chosen release status.",
  parameters: ["track", "releaseStatus", "changelog"],
  requiredParameters: ["track", "releaseStatus"],
  risk: "irreversible",
};

const screengrab = {
  id: "android.screengrab",
  targets: ["mobile"],
  platform: "android",
  group: "Screenshots",
  label: "Capture Android screenshots",
  summary: "Runs instrumentation tests on your emulator or connected device.",
  parameters: ["locales"],
  requiredParameters: [],
  risk: "reversible",
};

test.each([320, 720])(
  "opening release tools reads configuration automatically at %ipx",
  async (width) => {
    resetFixtures();
    fixture.client.listStoreActions.mockReset().mockImplementation(async (input) => ({
      registryVersion: 2,
      configurationExecutionRequired: !input.allowProjectCode,
      actions: [
        {
          ...supply,
          ...(input.allowProjectCode
            ? {}
            : { unmet: "Read project configuration to check the app identity on this computer." }),
        },
      ],
    }));
    const { container, root, cleanup } = await mount(width);
    try {
      await act(async () =>
        root.render(
          <ReleaseToolsPage
            serverId="s1"
            cwd={`/project-config-${width}`}
            platform="android"
            onBack={vi.fn()}
            visible={false}
          />,
        ),
      );
      await expect.element(page.getByTestId("store-publish-unmet-android.supply")).toBeVisible();
      expect(container.querySelector('[data-testid="store-publish-action-android.supply"]')).toBe(
        null,
      );
      await vi.waitFor(() => expect(fixture.client.listStoreActions).toHaveBeenCalled());
      expect(
        fixture.client.listStoreActions.mock.calls.every(([input]) => !input.allowProjectCode),
      ).toBe(true);
      await act(async () =>
        root.render(
          <ReleaseToolsPage
            serverId="s1"
            cwd={`/project-config-${width}`}
            platform="android"
            onBack={vi.fn()}
            visible
          />,
        ),
      );
      await expect.element(page.getByTestId("store-publish-action-android.supply")).toBeEnabled();
      expect(container.textContent).not.toContain("Read project configuration");
      expectNoOverflow(container, width);
      await page.screenshot({
        path: `../../../../../../../output/security-fixes-20261003/tools-configuration-${width}.png`,
        fullPage: true,
      });
      expect(
        fixture.client.listStoreActions.mock.calls.filter(([input]) => input.allowProjectCode),
      ).toHaveLength(1);
    } finally {
      cleanup();
    }
  },
);
const frame = {
  id: "screenshots.frame",
  targets: ["mobile"],
  platform: "any",
  group: "Screenshots",
  label: "Frame screenshots",
  summary: "Adds device frames around captured screenshots.",
  parameters: ["screenshotPlatform"],
  requiredParameters: [],
  risk: "reversible",
};

test.each([320, 720])("all groups remain reachable on an older host at %ipx", async (width) => {
  resetFixtures();
  fixture.client.listStoreActions.mockReset().mockRejectedValue(new Error("unsupported"));
  const { container, root, cleanup } = await mount(width);
  try {
    await act(async () =>
      root.render(
        <ReleaseToolsPage serverId="s1" cwd="/project" platform="android" onBack={vi.fn()} />,
      ),
    );
    await expect
      .element(page.getByTestId("store-publish-tools-refresh"))
      .toHaveTextContent("Check setup again");
    expect(container.textContent).toContain("Some setup information is unavailable");
    expect(container.textContent).toContain("Upload to Google Play");
    await act(async () => page.getByTestId("store-publish-tools-anchor-versioning").click());
    await expect
      .element(page.getByTestId("store-publish-action-android.track_version_codes"))
      .toBeVisible();
    expectNoOverflow(container, width);
    await screenshot(`older-host-${width}`);
  } finally {
    cleanup();
  }
});

test.each([320, 720])(
  "a missing prerequisite disables Run and a real failure uses safe copy at %ipx",
  async (width) => {
    resetFixtures();
    fixture.client.listStoreActions.mockReset().mockResolvedValue({
      registryVersion: 2,
      actions: [
        {
          ...supply,
          unmet:
            "No signed Android bundle is in this project yet. Build the signed artifact first.",
        },
      ],
    });
    const { container, root, cleanup } = await mount(width);
    try {
      await act(async () =>
        root.render(
          <ReleaseToolsPage serverId="s1" cwd="/project" platform="android" onBack={vi.fn()} />,
        ),
      );
      await expect.element(page.getByTestId("store-publish-unmet-android.supply")).toBeVisible();
      expect(container.querySelector('[data-testid="store-publish-action-android.supply"]')).toBe(
        null,
      );
      expect(fixture.client.runStoreAction).not.toHaveBeenCalled();
      fixture.client.listStoreActions.mockResolvedValue({ registryVersion: 2, actions: [supply] });
      await act(async () => page.getByTestId("store-publish-tools-refresh").click());
      await expect.element(page.getByTestId("store-publish-action-android.supply")).toBeEnabled();
      await act(async () => page.getByTestId("store-publish-action-android.supply").click());
      await expect.element(page.getByTestId("store-publish-result-android.supply")).toBeVisible();
      expect(container.textContent).toContain("The upload did not finish");
      expect(container.textContent).not.toContain("SECRET");
      expectNoOverflow(container, width);
      await screenshot(`upload-failure-${width}`);
    } finally {
      cleanup();
    }
  },
);

test.each([
  [320, "dark", 1],
  [390, "light", 1],
  [960, "dark", 1],
  [390, "dark", 2],
] as const)(
  "screenshot preparation, explicit preview and framing remain usable at %ipx (%s, %sx text)",
  async (width, mode, scale) => {
    resetFixtures();
    fixture.client.listStoreActions
      .mockReset()
      .mockResolvedValue({ registryVersion: 2, actions: [supply, screengrab, frame] });
    const starter =
      '// Add this test to your native project.\nimport androidx.test.ext.junit.rules.ActivityScenarioRule\nclass ScreenshotTest { @Test fun captureHome() { Screengrab.screenshot("01_home") } }';
    fixture.client.inspectScreenshotScaffolds.mockResolvedValue({
      items: [
        {
          id: "android-screengrabfile",
          label: "Android Screengrabfile",
          path: "fastlane/Screengrabfile",
          exists: true,
        },
        {
          id: "android-instrumentation-test",
          label: "Android instrumentation test",
          path: "android/app/src/androidTest/java/ScreenshotTest.kt",
          exists: false,
          content: starter,
        },
      ],
    });
    fixture.client.writeScreenshotScaffold.mockImplementation(async () => {
      fixture.client.inspectScreenshotScaffolds.mockResolvedValue({
        items: [
          {
            id: "android-screengrabfile",
            label: "Android Screengrabfile",
            path: "fastlane/Screengrabfile",
            exists: true,
          },
          {
            id: "android-instrumentation-test",
            label: "Android instrumentation test",
            path: "android/app/src/androidTest/java/ScreenshotTest.kt",
            exists: true,
            content: starter,
          },
        ],
      });
      return { status: "written", message: "created" };
    });
    const { container, root, cleanup } = await mount(width, mode, scale);
    try {
      await act(async () =>
        root.render(
          <ReleaseToolsPage serverId="s1" cwd="/project" platform="android" onBack={vi.fn()} />,
        ),
      );
      await expect
        .element(page.getByTestId("store-publish-tools-anchor-screenshots"))
        .toBeVisible();
      const tab = container.querySelector<HTMLElement>(
        '[data-testid="store-publish-tools-anchor-upload"]',
      )!;
      act(() => tab.focus());
      await act(async () => {
        tab.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      });
      await expect.element(page.getByTestId("store-publish-screenshot-guide")).toBeVisible();
      expect(document.activeElement?.getAttribute("data-testid")).toBe(
        "store-publish-tools-anchor-screenshots",
      );
      await screenshot(`android-setup-${width}-${mode}-${scale}x`);
      await act(async () =>
        page.getByTestId("store-publish-scaffold-android-instrumentation-test").click(),
      );
      await expect.element(page.getByTestId("store-publish-scaffold-preview")).toBeVisible();
      expect(container.textContent).toContain(starter);
      expect(fixture.client.writeScreenshotScaffold).not.toHaveBeenCalled();
      expectNoOverflow(container, width);
      page
        .getByTestId("store-publish-scaffold-preview")
        .element()
        .scrollIntoView({ block: "start" });
      await screenshot(`android-preview-${width}-${mode}-${scale}x`);
      await act(async () => page.getByTestId("store-publish-scaffold-confirm").click());
      expect(fixture.client.writeScreenshotScaffold).toHaveBeenCalledExactlyOnceWith({
        cwd: "/project",
        scaffoldId: "android-instrumentation-test",
      });
      await expect
        .element(page.getByTestId("store-publish-action-screenshots.frame"))
        .toBeEnabled();
      await act(async () => page.getByTestId("store-publish-action-screenshots.frame").click());
      expect(fixture.client.runStoreAction).toHaveBeenCalledExactlyOnceWith({
        cwd: "/project",
        target: "mobile",
        actionId: "screenshots.frame",
        parameters: { screenshotPlatform: "android" },
      });
      await expect
        .element(page.getByTestId("store-publish-result-screenshots.frame"))
        .toBeVisible();
      expect(container.textContent).toContain("Framing did not finish");
      expect(container.textContent).not.toContain("Publishing stopped");
      expectNoOverflow(container, width);
      page
        .getByTestId("store-publish-result-screenshots.frame")
        .element()
        .scrollIntoView({ block: "center" });
      await screenshot(`android-outcome-${width}-${mode}-${scale}x`);
    } finally {
      cleanup();
    }
  },
);

test("unknown upload survives Back and reopening the tools view", async () => {
  resetFixtures();
  fixture.client.listStoreActions.mockReset().mockResolvedValue({ actions: [supply] });
  fixture.client.runStoreAction.mockRejectedValue(new Error("disconnected"));
  const model = createReleaseToolsModel("/project");
  model.connect(fixture.client);
  await model.refresh();
  const { container, root, cleanup } = await mount(390);
  try {
    const render = () =>
      root.render(
        <ReleaseToolsPage
          serverId="s1"
          cwd="/project"
          platform="android"
          model={model}
          onBack={vi.fn()}
        />,
      );
    await act(async () => render());
    await act(async () => page.getByTestId("store-publish-action-android.supply").click());
    await expect
      .element(page.getByTestId("store-publish-result-android.supply"))
      .toHaveTextContent("Result unknown");
    act(() => root.render(<div>Publish review</div>));
    await act(async () => render());
    expect(container.textContent).toContain("This tool may still be running");
    expect(container.querySelector('[data-testid="store-publish-action-android.supply"]')).toBe(
      null,
    );
    expect(fixture.client.runStoreAction).toHaveBeenCalledTimes(1);
    await screenshot("unknown-after-back-390");
  } finally {
    cleanup();
    model.dispose();
  }
});

test.each([320, 720])(
  "submitting for review is confirmed with the built-in action list at %ipx",
  async (width) => {
    resetFixtures();
    fixture.client.listStoreActions.mockReset().mockRejectedValue(new Error("unavailable"));
    const { container, root, cleanup } = await mount(width);
    try {
      await act(async () =>
        root.render(
          <ReleaseToolsPage
            serverId="s1"
            cwd={`/review-built-in-list-${width}`}
            platform="ios"
            onBack={vi.fn()}
          />,
        ),
      );
      await expect
        .element(page.getByTestId("store-publish-tools-refresh"))
        .toHaveTextContent("Check setup again");
      await act(async () => page.getByTestId("store-publish-options-ios.deliver").click());
      await act(async () =>
        page.getByTestId("store-publish-option-ios.deliver-submitForReview").click(),
      );
      await act(async () => page.getByTestId("store-publish-action-ios.deliver").click());
      await expect.element(page.getByTestId("store-publish-action-warning")).toBeVisible();
      expect(fixture.client.runStoreAction).not.toHaveBeenCalled();
      expectNoOverflow(container, width);
      await act(async () => page.getByTestId("store-publish-action-cancel").click());
      expect(fixture.client.runStoreAction).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  },
);

test.each([320, 720])(
  "the confirmation appears in view beside the action that asked for it at %ipx",
  async (width) => {
    resetFixtures();
    fixture.client.listStoreActions.mockReset().mockResolvedValue({
      registryVersion: 2,
      actions: [
        {
          ...supply,
          id: "ios.deliver",
          platform: "ios",
          label: "Upload to App Store Connect",
          parameters: [
            "submitForReview",
            "automaticRelease",
            "phasedRelease",
            "uploadMetadata",
            "uploadScreenshots",
            "changelog",
            "locales",
          ],
          requiredParameters: [],
        },
      ],
    });
    const { container, root, cleanup } = await mount(width);
    try {
      await act(async () =>
        root.render(
          <ReleaseToolsPage
            serverId="s1"
            cwd={`/confirm-in-view-${width}`}
            platform="ios"
            onBack={vi.fn()}
          />,
        ),
      );
      const run = page.getByTestId("store-publish-action-ios.deliver");
      await expect.element(run).toBeEnabled();
      await act(async () => run.click());
      const warning = container.querySelector<HTMLElement>(
        '[data-testid="store-publish-action-warning"]',
      )!;
      const button = container.querySelector<HTMLElement>(
        '[data-testid="store-publish-action-ios.deliver"]',
      )!;
      expect(warning.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        button.getBoundingClientRect().bottom,
      );
      expect(warning.getBoundingClientRect().bottom).toBeLessThanOrEqual(844);
      expect(document.activeElement?.getAttribute("data-testid")).toBe(
        "store-publish-action-cancel",
      );
      expect(fixture.client.runStoreAction).not.toHaveBeenCalled();
      expectNoOverflow(container, width);
    } finally {
      cleanup();
    }
  },
);
