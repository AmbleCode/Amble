import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { AccountBridge } from "@/desktop/host";
import { AccountDeletionSection } from "./deletion";

vi.mock("./runtime", () => ({ getAccountBridge: () => undefined }));
function makeBridge(deletion: NonNullable<AccountBridge["deletion"]>): AccountBridge {
  return { request: vi.fn(), deletion };
}
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@/utils/open-external-url", () => ({
  openExternalUrl: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values: Record<string, string | number> = {}) =>
      key.replace(/\{\{(\w+)\}\}/gu, (_match, name: string) => String(values[name])),
  }),
}));
const fixture = vi.hoisted(() => ({ mode: "dark" }));
// Real product palettes and RN-web layout; native Unistyles registration is a device gate.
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

test.each([320, 1024])(
  "deletion review, pending receipt and failed request fit %ipx",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1100);
    document.body.style.margin = "0";
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    container.style.boxSizing = "border-box";
    container.style.padding = "16px";
    document.body.append(container);
    const root = createRoot(container);
    const deletion = vi.fn<NonNullable<AccountBridge["deletion"]>>(async (input) => {
      if (input.action === "prepare")
        return {
          phase: "review",
          hostCount: 2,
          stripeSubscriptions: 1,
          externalStores: ["google"],
          billingWaitUntil: "2030-01-01T00:00:00Z",
          policy: {
            version: "fixture",
            stripeDisposition: "cancel-renewal",
            replayDenial: "permanent-source-digest",
            billingDays: 30,
            replayDays: 90,
            receiptDays: 30,
            backupNotice:
              "Fixture policy: backups expire according to the configured operator schedule.",
          },
        };
      if (input.action === "request")
        return { phase: "requested", code: "ACCOUNT_DELETION_BILLING_PENDING" };
      return { phase: "none" };
    });
    const bridge = makeBridge(deletion);
    const click = async (label: string) => {
      const button = [...container.querySelectorAll<HTMLElement>('[role="button"]')].find(
        (item) => item.textContent === label,
      )!;
      expect(button).toBeDefined();
      await act(async () => button.click());
    };
    function verifyLayout() {
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      const bounds = container.getBoundingClientRect();
      for (const button of container.querySelectorAll<HTMLElement>('[role="button"]')) {
        const rect = button.getBoundingClientRect();
        expect(rect.height).toBeGreaterThanOrEqual(32);
        expect(rect.left).toBeGreaterThanOrEqual(bounds.left);
        expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
        expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth + 1);
      }
    }
    try {
      for (const mode of ["dark", "light"]) {
        fixture.mode = mode;
        container.style.backgroundColor = mode === "dark" ? "#151a19" : "#ffffff";
        await act(async () =>
          root.render(
            <AccountDeletionSection key={mode} bridge={bridge} accountIdentity="fixture-account" />,
          ),
        );
        await click("Delete Amble account");
        expect(container.textContent).toContain("not a prerequisite");
        await page.getByLabelText("Type DELETE to confirm account deletion").fill("DELETE");
        verifyLayout();
        await page.screenshot({
          path: `../../../../.vitest-screenshots/deletion-${mode}-${width}-review.png`,
          element: container,
        });
        deletion.mockRejectedValueOnce(new Error("private service detail"));
        await click("Confirm account deletion");
        expect(container.textContent).toContain("could not be confirmed");
        expect(container.textContent).not.toContain("private service detail");
        verifyLayout();
        await page.screenshot({
          path: `../../../../.vitest-screenshots/deletion-${mode}-${width}-error.png`,
          element: container,
        });
        await click("Confirm account deletion");
        expect(container.textContent).toContain("request was received");
        expect(container.textContent).not.toContain("account was deleted");
        verifyLayout();
        await page.screenshot({
          path: `../../../../.vitest-screenshots/deletion-${mode}-${width}-pending.png`,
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

/** The recommended hosted backup notice: the longest realistic policy text. */
const RECOMMENDED_BACKUP_NOTICE =
  "Amble removes your account data from backups and exports that Amble manages before deletion is marked complete. Our database provider, Supabase, keeps project-level backups on its own schedule; Amble sends Supabase a deletion request and does not wait for its confirmation before completing. Stripe, Apple and Google keep their own payment and purchase records under their own legal obligations and policies.";

// 480px at 150% zoom lays out like a 320px phone with enlarged text.
test.each([
  { width: 320, zoom: 1 },
  { width: 1024, zoom: 1 },
  { width: 480, zoom: 1.5 },
])(
  "zero-day review, processing and completion read in full at $width px (zoom $zoom)",
  async ({ width, zoom }) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(Math.round(width * zoom), 1400);
    document.body.style.margin = "0";
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    container.style.boxSizing = "border-box";
    container.style.padding = "16px";
    container.style.zoom = String(zoom);
    document.body.append(container);
    const root = createRoot(container);
    let requested = false;
    const deletion = vi.fn<NonNullable<AccountBridge["deletion"]>>(async (input) => {
      if (input.action === "prepare")
        return {
          phase: "review",
          hostCount: 1,
          stripeSubscriptions: 1,
          externalStores: ["apple"],
          billingWaitUntil: null,
          policy: {
            version: "v015",
            stripeDisposition: "cancel-renewal",
            replayDenial: "permanent-source-digest",
            billingDays: 0,
            replayDays: 0,
            receiptDays: 1,
            backupNotice: RECOMMENDED_BACKUP_NOTICE,
          },
        };
      if (input.action === "request") {
        requested = true;
        return { phase: "processing" };
      }
      // The mount-time status check finds no saved request until one is made.
      return requested ? { phase: "completed" } : { phase: "none" };
    });
    const bridge = makeBridge(deletion);
    const click = async (label: string) => {
      const button = [...container.querySelectorAll<HTMLElement>('[role="button"]')].find(
        (item) => item.textContent === label,
      )!;
      expect(button).toBeDefined();
      await act(async () => button.click());
    };
    function verifyLayout() {
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      const bounds = container.getBoundingClientRect();
      for (const button of container.querySelectorAll<HTMLElement>('[role="button"]')) {
        const rect = button.getBoundingClientRect();
        expect(rect.height).toBeGreaterThanOrEqual(32);
        expect(rect.left).toBeGreaterThanOrEqual(bounds.left);
        expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
        expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth + 1);
      }
    }
    const shot = (mode: string, state: string) =>
      page.screenshot({
        path: `../../../../.vitest-screenshots/deletion-zero-day-${mode}-${width}x${zoom}-${state}.png`,
        element: container,
      });
    try {
      for (const mode of ["dark", "light"]) {
        fixture.mode = mode;
        requested = false;
        container.style.backgroundColor = mode === "dark" ? "#151a19" : "#ffffff";
        await act(async () =>
          root.render(
            <AccountDeletionSection key={mode} bridge={bridge} accountIdentity="fixture-account" />,
          ),
        );
        await click("Delete Amble account");
        const text = container.textContent ?? "";
        expect(text).toContain("Deletion is complete once Amble has verified");
        expect(text).toContain("for 24 hours");
        expect(text).toContain("could match it to that purchase");
        expect(text).toContain("stop renewing instead of being cancelled immediately");
        expect(text).toContain(RECOMMENDED_BACKUP_NOTICE);
        // Every paragraph is shown whole: no clipped or truncated disclosure.
        const retention = container.querySelector<HTMLElement>(
          '[data-testid="account-deletion-retention"]',
        )!;
        expect(retention.scrollHeight).toBeLessThanOrEqual(retention.clientHeight + 1);
        await page.getByLabelText("Type DELETE to confirm account deletion").fill("DELETE");
        verifyLayout();
        await shot(mode, "review");
        await click("Confirm account deletion");
        expect(container.textContent).toContain("being processed");
        expect(container.textContent).toContain("can stay at this step");
        verifyLayout();
        await shot(mode, "processing");
        await click("Check deletion status");
        expect(container.textContent).toContain("Your Amble account was deleted");
        verifyLayout();
        await shot(mode, "completed");
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);
