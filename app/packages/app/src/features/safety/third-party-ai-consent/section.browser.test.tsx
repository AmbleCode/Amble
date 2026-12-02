import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
const recipientFixture = vi.hoisted(() => ({ request: vi.fn(), localId: "store-local" }));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerId: () => recipientFixture.localId,
}));
vi.mock("@/desktop/host", async (original) => ({
  ...(await original<typeof import("@/desktop/host")>()),
  getDesktopHost: () => ({ recipientConsent: recipientFixture.request }),
}));
vi.mock("react-i18next", async () => {
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  return {
    useTranslation: () => ({
      t: (_key: string, { title }: { title: string }) =>
        en.settings.groupInfo.replace("{{title}}", title),
    }),
  };
});

// Exercise the real web/desktop policy with the store preload's edition.
vi.mock("@/features/host-presence/host-distribution", () => ({
  getDesktopDistribution: () => "mac-app-store-host",
  isMacAppStoreDesktop: () => true,
}));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("lucide-react-native", () => import("lucide-react"));
const fixture = vi.hoisted(() => ({ mode: "dark" }));
// Real product palettes and RN-web layout; native Unistyles registration is a device gate.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 500 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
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

const {
  ThirdPartyAiConsentSection,
  thirdPartyAiProvider,
  useThirdPartyAiConsent,
} = await import("./index");
const { StoreRecipientConsentSection } = await import("./store-recipients");
const { PanelVisibilityProvider } = await import("@/components/settings/panel-visibility");

test("hidden Store permissions pause reads, ignore an old reply and recover from an unavailable read", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  let finish!: (value: unknown[]) => void;
  recipientFixture.request.mockReset().mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const render = (visible: boolean) =>
    root.render(
      <PanelVisibilityProvider visible={visible}>
        <StoreRecipientConsentSection serverId="store-local" />
      </PanelVisibilityProvider>,
    );
  try {
    await act(async () => render(true));
    expect(recipientFixture.request).toHaveBeenCalledOnce();
    await act(async () => render(false));
    await act(async () => {
      finish([
        {
          id: "a".repeat(64),
          purpose: "completion",
          provider: "old",
          model: "old",
          origin: "https://stale.example",
          vendor: "Stale recipient",
          disclosureVersion: "old",
          dataLabel: "old data",
          granted: true,
        },
      ]);
    });
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect(recipientFixture.request).toHaveBeenCalledOnce();
    expect(container.textContent).not.toContain("stale.example");
    recipientFixture.request.mockRejectedValueOnce(new Error("unavailable"));
    await act(async () => render(true));
    await expect
      .element(page.getByText("Permission is unavailable. Refresh to try again."))
      .toBeVisible();
    recipientFixture.request.mockResolvedValue([]);
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect
      .element(page.getByText("No model destinations are waiting for permission."))
      .toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test.each([390, 1100])(
  "Store destination permissions stay local, explicit and readable at %ipx",
  async (width) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1000);
    const container = document.createElement("div");
    container.style.cssText = `width:${width}px;box-sizing:border-box;padding:16px;font-family:Arial,sans-serif;`;
    document.body.style.margin = "0";
    document.body.append(container);
    const root = createRoot(container);
    let granted = false;
    const row = () => ({
      purpose: "completion" as const,
      id: "a".repeat(64),
      provider: "direct-key-fixture",
      model: "example-model-with-a-long-readable-name",
      origin: "https://model.example",
      vendor: "Configured model service",
      disclosureVersion: "amble-store-recipient-20261024-1",
      dataLabel:
        "your messages, agent instructions, and project file contents and tool results used by this agent",
      granted,
    });
    recipientFixture.request
      .mockReset()
      .mockImplementation(async (input: { action: string; granted?: boolean }) => {
        if (input.action === "decide") granted = input.granted === true;
        return [row()];
      });
    try {
      await act(async () =>
        root.render(<StoreRecipientConsentSection serverId="remote-computer" />),
      );
      expect(container.textContent).toBe("");
      expect(recipientFixture.request).not.toHaveBeenCalled();
      for (const mode of ["dark", "light"]) {
        fixture.mode = mode;
        container.style.backgroundColor = mode === "dark" ? "#151a19" : "#ffffff";
        container.style.color = mode === "dark" ? "#e8eeec" : "#171c1a";
        await act(async () =>
          root.render(<StoreRecipientConsentSection key={mode} serverId="store-local" />),
        );
        const label = "Allow Configured model service for example-model-with-a-long-readable-name";
        const toggle = page.getByLabelText(label);
        await expect.element(toggle).toBeVisible();
        await toggle.click();
        await expect.poll(() => granted).toBe(true);
        expect(recipientFixture.request).toHaveBeenCalledWith({
          action: "decide",
          id: "a".repeat(64),
          granted: true,
          disclosureVersion: "amble-store-recipient-20261024-1",
        });
        await toggle.click();
        await expect.poll(() => granted).toBe(false);
        expect(container.scrollWidth).toBeLessThanOrEqual(width);
        await page.screenshot({
          path: `../../../../output/mac-store-host-20261024/recipients-${mode}-${width}.png`,
          element: container,
        });
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test.each([360, 1024])(
  "the Groq voice notice names what it sends, in full, at %ipx",
  async (width) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    document.body.style.margin = "0";
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    container.style.boxSizing = "border-box";
    container.style.padding = "16px";
    document.body.append(container);
    const root = createRoot(container);
    const { dataLabel } = thirdPartyAiProvider("managed-voice");
    try {
      for (const mode of ["dark", "light"]) {
        fixture.mode = mode;
        useThirdPartyAiConsent.setState({ grantedProviderIds: [] });
        container.style.backgroundColor = mode === "dark" ? "#151a19" : "#ffffff";
        await act(async () => root.render(<ThirdPartyAiConsentSection key={mode} />));
        const notice = [...container.querySelectorAll<HTMLElement>("div")].find((element) =>
          element.textContent?.startsWith(`Sends ${dataLabel} to Groq`),
        );
        expect(notice, "voice notice").toBeDefined();
        // The notice states recipient, data and purpose only; no downstream-use assurance.
        expect(notice!.textContent).toBe(
          `Sends ${dataLabel} to Groq to transcribe your speech into text.`,
        );
        expect(container.textContent).not.toMatch(/advertis/i);
        expect(notice!.scrollHeight).toBeLessThanOrEqual(notice!.clientHeight + 1);
        expect(container.scrollWidth).toBeLessThanOrEqual(width);
        await page.screenshot({
          path: `../../../../.vitest-screenshots/voice-consent-${mode}-${width}.png`,
          element: container,
        });
        // The switch is the explicit grant, and turning it off withdraws it again.
        const toggle = page.getByLabelText("Allow Groq");
        await toggle.click();
        expect(useThirdPartyAiConsent.getState().grantedProviderIds).toContain("managed-voice");
        await toggle.click();
        expect(useThirdPartyAiConsent.getState().grantedProviderIds).not.toContain("managed-voice");
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);
