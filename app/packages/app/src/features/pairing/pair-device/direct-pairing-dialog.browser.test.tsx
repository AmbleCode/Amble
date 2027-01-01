import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { DirectPairingDialog } from "./direct-pairing-dialog";
import type { NearbyHost } from "./host-discovery";
const api = vi.hoisted(() => ({ request: vi.fn(), verify: vi.fn() }));
vi.mock("./direct-pairing", () => ({ requestDirectPairing: api.request }));
vi.mock("@/features/remote-routes/remote-access/client", () => ({
  verifyNearbyOwner: api.verify,
  getOwnerEnrollmentClient: () => null,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [],
  useHostMutations: () => ({ enrollHost: vi.fn() }),
}));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({
    t: (key: string, values: Record<string, string | number> = {}) =>
      key.replace(/\{\{(\w+)\}\}/gu, (_match, name: string) => String(values[name])),
  }),
}));
const fixture = vi.hoisted(() => ({ mode: "dark" }));
// Actual product palettes and RN-web layout. Native sheet/Unistyles are a device gate.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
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

const host: NearbyHost = {
  name: "Robinson’s MacBook",
  baseUrl: "http://192.168.1.20:6792",
  transport: "http",
};

test.each([
  [390, 844],
  [320, 480],
])("pairing popup fits %i x %i and closes by backdrop", async (width, height) => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  api.request.mockResolvedValue(undefined);
  api.verify.mockRejectedValue(new Error("OWNER_INVITATION_DENIED"));
  await page.viewport(width, height);
  document.body.style.margin = "0";
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const closed = vi.fn();
  try {
    await act(async () =>
      root.render(<DirectPairingDialog host={host} onClose={closed} onSaved={vi.fn()} />),
    );
    const input = page.getByTestId("direct-pairing-code");
    await expect.element(input).toBeVisible();
    await input.fill("123456");
    await expect.element(page.getByText(/OWNER_INVITATION_DENIED/)).toBeVisible();
    const card = document.querySelector<HTMLElement>('[data-testid="direct-pairing-dialog"]')!;
    const rect = card.getBoundingClientRect();
    expect(rect.left).toBeGreaterThanOrEqual(20);
    expect(rect.right).toBeLessThanOrEqual(width - 20);
    expect(rect.top).toBeGreaterThanOrEqual(20);
    expect(rect.bottom).toBeLessThanOrEqual(height - 20);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await expect.element(page.getByRole("button", { name: "Close pairing code" })).toBeVisible();
    expect(card.textContent).not.toMatch(/QR|verification link/i);
    await page.screenshot({
      path: `../../../../../output/direct-pairing-popup-20260913/popup-${width}.png`,
    });
    await page.getByTestId("direct-pairing-backdrop").click({ position: { x: 2, y: 2 } });
    expect(closed).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
