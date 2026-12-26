import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import React, { act } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { PublicLinkControls, PublicLinkMigrationNotice } from "./settings";

const fixture = vi.hoisted(() => ({
  request: vi.fn(),
  copy: vi.fn(),
  confirm: vi.fn(),
  toast: { show: vi.fn() },
}));
vi.mock("@/desktop/electron/host", () => ({
  getElectronHost: () => ({ remoteOwner: { publicLinks: fixture.request } }),
}));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useIsLocalDaemon: () => true,
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.confirm }));
vi.mock("@/contexts/toast-context", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => fixture.toast,
}));
// The package entry that browsers resolve lacks the modal sheet; the module build has it.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("expo-clipboard", () => ({ setStringAsync: fixture.copy }));

vi.mock("react-native-unistyles", async () => {
  const { darkTheme: theme } = await import("@/styles/theme");
  type Styles = Record<string, unknown>;
  type Palette = typeof theme;
  return {
    useUnistyles: () => ({ theme, rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Styles | ((theme: Palette) => Styles)) =>
        typeof styles === "function" ? styles(theme) : styles,
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: Palette) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Palette) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme),
          ...uniProps?.(theme),
        });
      },
  };
});

async function chooseLifetime(label: string) {
  await act(async () => page.getByTestId("public-link-lifetime").click());
  // A phone-width picker is a sheet of plain buttons; wider ones are a listbox of options.
  const option = page.getByRole(window.innerWidth < 600 ? "button" : "option", {
    name: label,
    exact: true,
  });
  await expect.element(option).toBeVisible();
  let previous = "";
  let settled = 0;
  // Floating layout measures after opening; wait for its position before pointer input.
  await vi.waitFor(() => {
    const rect = option.element().getBoundingClientRect();
    const current = `${rect.x},${rect.y},${rect.width},${rect.height}`;
    settled = current === previous ? settled + 1 : 0;
    previous = current;
    expect(settled).toBeGreaterThanOrEqual(2);
  });
  await act(async () => option.click());
}

test("failed load is recoverable, confirmation is serialized and clipboard failure preserves saved access", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let enabled = false;
  fixture.request
    .mockReset()
    .mockImplementation(async (input) => {
      if (!input)
        return { services: [{ workspaceId: "w", scriptName: "dev", enabled, expiresAt: null }] };
      enabled = input.action !== "stop";
      return { enabled, url: "https://service.example.test/?lyre_public_link=test-invitation" };
    })
    .mockRejectedValueOnce(new Error("offline"));
  fixture.copy
    .mockReset()
    .mockRejectedValueOnce(new Error("clipboard unavailable"))
    .mockResolvedValue(undefined);
  let confirm!: (value: boolean) => void;
  fixture.confirm
    .mockReset()
    .mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          confirm = resolve;
        }),
    )
    .mockResolvedValue(true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(<PublicLinkControls serverId="s1" workspaceId="w" scriptName="dev" />),
    );
    await expect
      .element(page.getByRole("button", { name: "Check public link settings" }))
      .toBeVisible();
    await act(async () => page.getByRole("button", { name: "Check public link settings" }).click());
    const enable = page.getByRole("button", { name: "Make public link…" });
    await expect.element(enable).toBeVisible();
    const button = enable.element() as HTMLButtonElement;
    await act(async () => {
      button.click();
      button.click();
    });
    expect(fixture.confirm).toHaveBeenCalledOnce();
    expect(fixture.request.mock.calls.filter(([input]) => input)).toHaveLength(0);
    await expect.element(enable).toBeDisabled();
    await act(async () => confirm(true));
    await expect.element(page.getByRole("button", { name: "Copy new invitation" })).toBeEnabled();
    expect(fixture.request.mock.calls.filter(([input]) => input?.action === "enable")).toHaveLength(
      1,
    );
    expect(fixture.toast.show).toHaveBeenCalledWith(
      expect.stringContaining("could not be copied"),
      { variant: "error" },
    );
    await act(async () => page.getByRole("button", { name: "Copy new invitation" }).click());
    expect(fixture.request.mock.calls.filter(([input]) => input?.action === "enable")).toHaveLength(
      1,
    );
    expect(fixture.request).toHaveBeenCalledWith({
      action: "copy",
      workspaceId: "w",
      scriptName: "dev",
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("saved access expiry refreshes the open controls and allows a new grant", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let expiresAt: number | null = Date.now() + 500;
  fixture.request.mockReset().mockImplementation(async (input) => {
    if (!input)
      return {
        services: [
          {
            workspaceId: "w",
            scriptName: "expiring",
            enabled: expiresAt === null || expiresAt > Date.now(),
            expiresAt,
          },
        ],
      };
    expiresAt = input.expiresAt;
    return { enabled: true, url: "https://service.example.test/?lyre_public_link=fresh" };
  });
  fixture.confirm.mockReset().mockResolvedValue(true);
  fixture.copy.mockReset().mockResolvedValue(undefined);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(<PublicLinkControls serverId="s1" workspaceId="w" scriptName="expiring" />),
    );
    await expect.element(page.getByRole("button", { name: "Copy new invitation" })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Make public link…" })).toBeVisible();
    expect(fixture.request.mock.calls.filter(([input]) => !input).length).toBeGreaterThanOrEqual(2);
    await act(async () => page.getByRole("button", { name: "Make public link…" }).click());
    await expect.element(page.getByRole("button", { name: "Copy new invitation" })).toBeVisible();
    expect(expiresAt).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test.each([320, 900])(
  "public access expiry and five-minute invitation copy remain usable at %ipx",
  async (width) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const { darkTheme } = await import("@/styles/theme");
    document.body.style.margin = "0";
    document.body.style.background = darkTheme.colors.background;
    let enabled = false;
    let expiresAt: number | null = null;
    fixture.copy.mockReset().mockResolvedValue(undefined);
    fixture.confirm.mockReset().mockResolvedValue(true);
    fixture.request.mockReset().mockImplementation(async (input) => {
      if (!input)
        return {
          services: [
            {
              workspaceId: "w",
              scriptName: "Development app with a long name",
              enabled,
              expiresAt,
            },
          ],
        };
      if (input.action === "stop") {
        enabled = false;
        return { enabled };
      }
      if (input.action === "enable") {
        enabled = true;
        expiresAt = input.expiresAt;
      }
      return { enabled, url: "https://service.example.test/?lyre_public_link=test-invitation" };
    });
    await page.viewport(width, 850);
    const container = document.createElement("div");
    // The compact picker is a sheet that sizes itself to this box, so it needs the screen height.
    container.style.cssText = `width:${width}px;height:850px;display:flex;flex-direction:column`;
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      await act(async () =>
        root.render(
          <GestureHandlerRootView>
            <BottomSheetModalProvider>
              <PublicLinkControls
                serverId="s1"
                workspaceId="w"
                scriptName="Development app with a long name"
              />
            </BottomSheetModalProvider>
          </GestureHandlerRootView>,
        ),
      );
      await expect.element(page.getByTestId("public-link-lifetime")).toBeVisible();
      expect(fixture.request.mock.calls.filter(([input]) => input)).toHaveLength(0);
      await chooseLifetime("1 hour");
      await expect.element(page.getByTestId("public-link-lifetime")).toHaveTextContent("1 hour");
      const before = Date.now();
      await act(async () => page.getByRole("button", { name: "Make public link…" }).click());
      await expect.element(page.getByRole("button", { name: "Copy new invitation" })).toBeVisible();
      expect(expiresAt).toBeGreaterThanOrEqual(before + 3_600_000);
      expect(expiresAt).toBeLessThanOrEqual(Date.now() + 3_600_000);
      expect(container.textContent).toContain("Access ends");
      expect(container.textContent).toContain("five minutes");
      const selectedExpiry = expiresAt;
      await act(async () => page.getByRole("button", { name: "Copy new invitation" }).click());
      expect(fixture.request).toHaveBeenCalledWith({
        action: "copy",
        workspaceId: "w",
        scriptName: "Development app with a long name",
      });
      expect(expiresAt).toBe(selectedExpiry);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../../../../output/security-fixes-20261003/public-links-${width}.png`,
        fullPage: true,
      });
      await act(async () => page.getByRole("button", { name: "Stop public link" }).click());
      await expect.element(page.getByTestId("public-link-lifetime")).toBeVisible();
      await chooseLifetime("Custom hours");
      await expect.element(page.getByTestId("public-link-custom-hours")).toBeVisible();
      await page.screenshot({
        path: `../../../../../../../output/security-fixes-20261003/public-links-custom-${width}.png`,
        fullPage: true,
      });
      await page.getByTestId("public-link-custom-hours").fill("invalid");
      await expect.element(page.getByRole("button", { name: "Make public link…" })).toBeDisabled();
      await page.getByTestId("public-link-custom-hours").fill("0.5");
      await act(async () => page.getByRole("button", { name: "Make public link…" }).click());
      expect(expiresAt).toBeGreaterThan(Date.now() + 1_799_000);
      expect(expiresAt).toBeLessThanOrEqual(Date.now() + 1_800_000);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test("a not-mounted host explains the real configuration reason", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // The real English catalog, so the not-mounted copy reads as a person sees it.
  await i18n.changeLanguage("en");
  fixture.request.mockReset().mockResolvedValue({
    services: [],
    previouslyPublic: [],
    disabledReason: "service_proxy_listener_required",
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(<PublicLinkControls serverId="s1" workspaceId="w" scriptName="dev" />),
    );
    await expect.element(page.getByTestId("public-link-not-mounted")).toBeVisible();
    await expect
      .element(page.getByText("Public links are not available on this computer"))
      .toBeVisible();
    await expect.element(page.getByText(/serviceProxy\.listen/)).toBeVisible();
    await expect.element(page.getByText("PUBLIC_LINK_NOT_MOUNTED")).toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("a computer with no public address set up shows nothing", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.request.mockReset().mockResolvedValue({
    services: [],
    previouslyPublic: [],
    disabledReason: "public_address_not_set",
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <>
          <PublicLinkMigrationNotice serverId="s1" />
          <PublicLinkControls serverId="s1" workspaceId="w" scriptName="dev" />
        </>,
      ),
    );
    await vi.waitFor(() => expect(fixture.request).toHaveBeenCalledTimes(2));
    await act(async () => undefined);
    expect(container.textContent).toBe("");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
