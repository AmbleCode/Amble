import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";

void i18n;
import { page } from "vitest/browser";
import { ownerInvitationLink } from "../../remote-routes/remote-access/owner-invitation";
import { RelayLinkLandingScreen } from "./landing-screen";

vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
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

const ownerInvitation = {
  kind: "amble-owner-v1" as const,
  code: "123456",
  permissions: ["workspace.read" as const, "workspace.write" as const],
  offer: {
    serverId: "synthetic-browser-host",
    daemonPublicKeyB64: "synthetic-browser-public-key",
    relayEndpoint: "relay.example:443",
    relayUseTls: true,
  },
};

test("relay link landing renders the browser and desktop choices in a real browser", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1024, 850);
  const originalMargin = document.body.style.margin;
  document.body.style.margin = "0";
  const container = document.createElement("div");
  Object.assign(container.style, { width: "1024px", height: "850px", display: "flex" });
  document.body.append(container);
  const root = createRoot(container);
  const onContinueInBrowser = vi.fn();
  const onOpenDesktop = vi.fn();
  const onOpenDownload = vi.fn();
  const fragment = ownerInvitationLink(JSON.stringify(ownerInvitation)).split("#")[1]!;

  try {
    await act(async () =>
      root.render(
        <RelayLinkLandingScreen
          fragment={fragment}
          onContinueInBrowser={onContinueInBrowser}
          onOpenDesktop={onOpenDesktop}
          onOpenDownload={onOpenDownload}
          onLeave={vi.fn()}
        />,
      ),
    );
    await expect.element(page.getByRole("heading", { name: "Host invitation" })).toBeVisible();
    await expect.element(page.getByTestId("relay-link-open-app")).toBeVisible();
    await expect.element(page.getByTestId("relay-link-open-app")).toHaveTextContent("Open Amble");
    await expect
      .element(page.getByTestId("relay-link-continue-browser"))
      .toHaveTextContent("Continue in browser");
    // The download is a follow-up, not a third way to accept.
    await expect.element(page.getByRole("button", { name: "Get Amble" })).toBeVisible();
    expect(await page.getByRole("button", { name: "Download Amble" }).query()).toBeNull();
    await act(async () => page.getByRole("button", { name: "Get Amble" }).click());
    await expect.element(page.getByRole("button", { name: "Download Amble" })).toBeVisible();
    await act(async () => page.getByRole("button", { name: "Download Amble" }).click());
    expect(onOpenDownload).toHaveBeenCalledExactlyOnceWith(
      "https://github.com/AmbleCode/Amble/releases/latest/download/Amble-Setup.exe",
    );
    await act(async () =>
      page.getByRole("button", { name: "All downloads and release notes" }).click(),
    );
    expect(onOpenDownload).toHaveBeenLastCalledWith("https://github.com/AmbleCode/Amble/releases");
    expect(onOpenDownload).toHaveBeenCalledTimes(2);
    expect(onOpenDownload.mock.calls.every(([url]) => !url.includes(fragment))).toBe(true);
    // The payload never renders as page text.
    expect(container.innerHTML).not.toContain(fragment);
    await page.screenshot({
      path: "../../../../.vitest-screenshots/relay-link-landing-1024.png",
      element: container,
    });

    await act(async () => page.getByTestId("relay-link-continue-browser").click());
    expect(onContinueInBrowser).toHaveBeenCalledExactlyOnceWith(
      `https://app.amblecode.com/join#${fragment}`,
    );

    await act(async () => page.getByTestId("relay-link-open-app").click());
    expect(onOpenDesktop).toHaveBeenCalledExactlyOnceWith(
      `amble://pair#offer=${fragment.split("=")[1]}`,
    );
  } finally {
    await act(async () => root.unmount());
    container.remove();
    document.body.style.margin = originalMargin;
    vi.unstubAllGlobals();
  }
});

test("relay link landing shows an honest error for a missing invitation", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1024, 850);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <RelayLinkLandingScreen
          fragment={undefined}
          onContinueInBrowser={vi.fn()}
          onOpenDesktop={vi.fn()}
          onOpenDownload={vi.fn()}
          onLeave={vi.fn()}
        />,
      ),
    );
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("This invitation link is missing or invalid");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
