import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";

vi.mock("expo-router", () => ({
  router: { push: vi.fn(), replace: vi.fn() },
  useLocalSearchParams: () => ({}),
  useGlobalSearchParams: () => ({}),
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
import { i18n } from "@/i18n/i18next";
import { AccessManagement, type RunAccessAction } from "./access-management";
import type { PairedEntry } from "./batch-access";

const fixture = vi.hoisted(() => ({ mode: "dark", scale: 1 }));
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@getpaseo/highlight")>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("react-native-svg", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-native-svg")>()),
  default: ({
    accessible: _accessible,
    ...props
  }: React.ComponentProps<"svg"> & { accessible?: boolean }) => React.createElement("svg", props),
  Path: (props: React.ComponentProps<"path">) => React.createElement("path", props),
}));
// Real themed content, modal, scrolling and footer. The browser harness cannot
// mount the native bottom-sheet presentation; compact device acceptance is separate.
vi.mock("@/components/adaptive-modal-sheet-layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/adaptive-modal-sheet-layout")>()),
  presentsAsCompactSheet: () => false,
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: {
        ...theme.fontSize,
        base: theme.fontSize.base * fixture.scale,
        sm: theme.fontSize.sm * fixture.scale,
      },
    };
  };
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 500 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      ...NativeStyleSheet,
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

const entries: PairedEntry[] = [
  ...Array.from({ length: 8 }, (_, index) => ({
    kind: "owner" as const,
    id: `grant-0${index}-owner`,
    label:
      ["Windows desktop", "Android phone", "MacBook Air", "Linux workstation"][index] ?? "Desktop",
  })),
  { kind: "owner", id: "windows1-owner", label: "WORKSTN-7K2Q9D4 (Windows)" },
  { kind: "owner", id: "windows2-owner", label: "WORKSTN-7K2Q9D4 (Windows)" },
  { kind: "owner", id: "iphone18-owner", label: "iPhone 18 Pro" },
  {
    kind: "owner",
    id: "grant-00-converted-owner",
    label: "Testing Environment with a very long computer name",
  },
  {
    kind: "user",
    id: "grant-00-owner",
    label: "Desktop - Trial",
    app: "Customer portal with a long app name",
  },
];
const run: RunAccessAction = async (action) =>
  action(
    (update) => update(),
    () => true,
  );
async function invite() {
  return "link";
}

test.each([
  { width: 320, mode: "dark", scale: 1 },
  { width: 390, mode: "light", scale: 1 },
  { width: 1100, mode: "dark", scale: 1 },
  { width: 1100, mode: "light", scale: 1 },
  { width: 390, mode: "dark", scale: 1.35 },
  { width: 1100, mode: "dark", scale: 1.35 },
])(
  "reviews distinct grants with reachable actions at $width px in $mode at $scale font scale",
  async ({ width, mode, scale }) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    fixture.mode = mode;
    fixture.scale = scale;
    await i18n.changeLanguage("en");
    await page.viewport(width, 800);
    document.body.style.backgroundColor = mode === "dark" ? "#121214" : "#fafafa";
    const revoke = vi.fn(async (_entry: PairedEntry) => undefined);
    const refresh = vi.fn(async () => undefined);
    const container = document.createElement("div");
    Object.assign(container.style, { width: "100%", maxWidth: "760px", margin: "0 auto" });
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          <AccessManagement
            entries={entries}
            targets={[]}
            busy={false}
            run={run}
            refresh={refresh}
            revoke={revoke}
            invite={invite}
          />,
        ),
      );
      await page.getByRole("button", { name: "Select", exact: true }).click();
      await page.getByRole("button", { name: "Select all", exact: true }).click();
      const summary = page.getByTestId("pair-device-selection-summary").element();
      const actions = page.getByTestId("pair-device-selection-actions").element();
      const actionButtons = [...actions.querySelectorAll("button")];
      expect(actionButtons.map((button) => button.textContent)).toEqual([
        "Change permissions",
        "Revoke selected",
      ]);
      const summaryRect = summary.getBoundingClientRect();
      const actionsRect = actions.getBoundingClientRect();
      if (width <= 390) {
        expect(
          new Set(actionButtons.map((button) => button.getBoundingClientRect().top)).size,
        ).toBe(1);
        expect(actionsRect.top).toBeGreaterThanOrEqual(summaryRect.bottom - 1);
        expect(actionsRect.right).toBeLessThanOrEqual(window.innerWidth + 1);
      }
      await page.screenshot({
        path: `../../../../../../../output/devices-ui/select-actions-${mode}-${width}-${scale}.png`,
        element: summary.parentElement!,
      });
      await page.getByRole("button", { name: "Revoke selected", exact: true }).click();
      const dialog = page.getByRole("dialog").element();
      await expect.element(page.getByText("13 grants", { exact: true })).toBeVisible();
      expect(dialog.querySelectorAll('[data-testid^="access-review-owner:"]')).toHaveLength(12);
      expect(dialog.textContent).toContain("App only · Customer portal");
      expect(dialog.textContent).toContain("ID grant-00");
      for (const index of [0, 1, 2, 3]) {
        const row = page.getByTestId(`access-review-owner:grant-0${index}-owner`).element();
        expect(row.querySelector("svg path[fill]")?.getAttribute("d")).toBeTruthy();
      }
      expect(revoke).not.toHaveBeenCalled();
      const confirm = page.getByRole("button", { name: "Revoke 13 grants", exact: true });
      const footerRect = confirm.element().getBoundingClientRect();
      expect(footerRect.bottom).toBeLessThan(800);
      expect(footerRect.top).toBeGreaterThan(0);
      for (const row of dialog.querySelectorAll<HTMLElement>('[data-testid^="access-review-"]')) {
        expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
      }
      let scroller = page.getByTestId("access-review-grants").element().parentElement!;
      while (scroller && !["auto", "scroll"].includes(getComputedStyle(scroller).overflowY)) {
        scroller = scroller.parentElement!;
      }
      expect(scroller).toBeTruthy();
      expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
      await page.screenshot({
        path: `../../../../../../../output/access-review-20261002/os-${mode}-${width}-${scale}.png`,
        element: dialog,
      });
      scroller.scrollTop = scroller.scrollHeight;
      await expect.element(page.getByTestId("access-review-user:grant-00-owner")).toBeVisible();
      expect(confirm.element().getBoundingClientRect().top).toBeCloseTo(footerRect.top, 0);
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
      expect(revoke).not.toHaveBeenCalled();
      await page.getByRole("button", { name: "Revoke selected", exact: true }).click();
      await confirm.click();
      await expect
        .element(page.getByText(/Requests finished. 13 of 13 grants revoked/))
        .toBeVisible();
      expect(revoke.mock.calls).toEqual(entries.map((entry) => [entry]));
      // The selection toolbar behind the dialog also has a Done button; check the dialog's own.
      await expect
        .element(page.getByRole("dialog").getByRole("button", { name: "Done", exact: true }))
        .toBeVisible();
    } finally {
      await act(async () => root.unmount());
      container.remove();
      document.body.style.backgroundColor = "";
    }
  },
  30_000,
);
