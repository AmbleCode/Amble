import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";

void i18n;
import { page } from "vitest/browser";
import { PreviewInvitationScreen } from "./index";
import { clientPreviewInvitationLink } from "../../mobile-viewer/client-preview/invitation";

const bridge = vi.hoisted(() => ({ enroll: vi.fn() }));
vi.mock("@/features/mobile-viewer/client-preview", async () => ({
  ...(await import("../../mobile-viewer/client-preview/invitation")),
  ...(await import("../../mobile-viewer/client-preview/enrollment-diagnostic")),
  ...(await import("../../mobile-viewer/client-preview/phone-v1")),
  getClientPreviewBridge: () => ({ enroll: bridge.enroll }),
}));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
// The barrel also exports the developer accept screen, which reaches the host
// runtime. This suite renders the preview screen, so the runtime is stubbed.
vi.mock("@/runtime/host-runtime", () => ({
  useHostMutations: () => ({ enrollDeveloperInvitation: vi.fn() }),
  getHostRuntimeStore: () => ({ importConnectionLink: vi.fn() }),
}));
// Render the real RN-web controls with a product palette. Native registration is
// a separate physical-device check, not simulated by this browser fixture.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    StyleSheet: {
      create: (styles: Styles | ((theme: typeof darkTheme) => Styles)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: typeof darkTheme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof darkTheme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(darkTheme),
          ...uniProps?.(darkTheme),
        });
      },
  };
});

test.each([390, 1024])(
  "app invitation acceptance and uncertain recovery fit %ipx",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 850);
    const originalMargin = document.body.style.margin;
    document.body.style.margin = "0";
    const container = document.createElement("div");
    Object.assign(container.style, { width: `${width}px`, height: "850px", display: "flex" });
    document.body.append(container);
    const root = createRoot(container);
    const saved = vi.fn();
    const checkApps = vi.fn();
    const leave = vi.fn();
    const invitation = {
      code: "synthetic-private-browser-invitation",
      offer: {
        version: 2 as const,
        serverId: "synthetic-browser-host",
        daemonPublicKeyB64: "synthetic-browser-public-key",
        direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
      },
    };
    const fragment = clientPreviewInvitationLink(invitation).split("#")[1];
    bridge.enroll.mockReset();
    bridge.enroll.mockRejectedValue(
      new Error(`Private bridge detail: ${invitation.code} ${invitation.offer.daemonPublicKeyB64}`),
    );
    function assertBoundedPresentation() {
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      expect(container.textContent?.length ?? 0).toBeLessThan(1400);
      expect(container.innerHTML).not.toContain(invitation.code);
      expect(container.innerHTML).not.toContain(invitation.offer.daemonPublicKeyB64);
      expect(container.innerHTML).not.toContain(fragment);
      const bounds = container.getBoundingClientRect();
      for (const button of container.querySelectorAll<HTMLElement>('[role="button"],button')) {
        const box = button.getBoundingClientRect();
        expect(box.left).toBeGreaterThanOrEqual(bounds.left);
        expect(box.right).toBeLessThanOrEqual(bounds.right + 1);
        expect(box.height).toBeGreaterThanOrEqual(32);
      }
    }
    try {
      await act(async () =>
        root.render(
          <PreviewInvitationScreen
            fragment={fragment}
            onSaved={saved}
            onCheckApps={checkApps}
            onLeave={leave}
          />,
        ),
      );
      await expect.element(page.getByRole("heading", { name: "App invitation" })).toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Accept app invitation" }))
        .toBeVisible();
      expect(bridge.enroll).not.toHaveBeenCalled();
      assertBoundedPresentation();
      await page.screenshot({
        path: `../../../../.vitest-screenshots/app-invitation-${width}-review.png`,
        element: container,
      });
      await act(async () => page.getByRole("button", { name: "Accept app invitation" }).click());
      await expect
        .element(page.getByRole("alert"))
        .toHaveTextContent("Acceptance could not be confirmed");
      await expect
        .element(page.getByRole("button", { name: "Accept app invitation" }))
        .not.toBeInTheDocument();
      await expect.element(page.getByRole("button", { name: "Try again" })).not.toBeInTheDocument();
      expect(saved).not.toHaveBeenCalled();
      expect(checkApps).not.toHaveBeenCalled();
      expect(bridge.enroll).toHaveBeenCalledExactlyOnceWith(invitation);
      assertBoundedPresentation();
      await page.screenshot({
        path: `../../../../.vitest-screenshots/app-invitation-${width}-uncertain.png`,
        element: container,
      });
      await act(async () => page.getByRole("button", { name: "Check saved apps" }).click());
      expect(checkApps).toHaveBeenCalledOnce();
      expect(bridge.enroll).toHaveBeenCalledOnce();
    } finally {
      await act(async () => root.unmount());
      container.remove();
      document.body.style.margin = originalMargin;
      bridge.enroll.mockReset();
      vi.unstubAllGlobals();
    }
  },
);
