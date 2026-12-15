import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { AccountBridge, AccountStatus } from "@/desktop/host";
import { AccountSection, type AccountSignInBridge } from "./index";

vi.mock("@/constants/platform", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/constants/platform")>();
  return { ...original, isDev: true };
});

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHosts: () => [],
  useHostMutations: () => ({ enrollAccountHost: vi.fn() }),
  getHostRuntimeStore: () => ({ enrollAccountHost: vi.fn() }),
}));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useLocalDaemonServerId: () => null,
  useLocalDaemonServerIdState: () => ({ status: "resolved", serverId: null }),
}));
vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const { darkTheme } = await import("@/styles/theme");
  return {
    ...original,
    withUnistyles: (Component: React.ComponentType<Record<string, unknown>>) =>
      function ThemedComponent({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: typeof darkTheme) => Record<string, unknown>;
      }) {
        return <Component {...props} {...uniProps?.(darkTheme)} />;
      },
    StyleSheet: {
      ...original.StyleSheet,
      create: (styles: unknown) => (typeof styles === "function" ? styles(darkTheme) : styles),
    },
  };
});
vi.mock("react-native-svg", async () => ({
  ...(await import("../../../../test-stubs/react-native-svg-elements")),
  default: ({
    children,
    width,
    height,
    viewBox,
  }: React.PropsWithChildren<{ width: number; height: number; viewBox: string }>) => (
    <svg width={width} height={height} viewBox={viewBox}>
      {children}
    </svg>
  ),
  Path: (props: React.SVGProps<SVGPathElement>) => <path {...props} />,
}));
const desktop = vi.hoisted(() => ({
  opener: null as { openUrl: (url: string) => Promise<void> } | null,
}));
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getDesktopHost: () => (desktop.opener ? { opener: desktop.opener } : null),
  isElectronRuntime: () => desktop.opener !== null,
  isElectronRuntimeMac: () => false,
}));
vi.mock("./runtime", () => ({
  getAccountBridge: () => undefined,
  getAccountAccessToken: async () => null,
  accountServiceConfiguration: () => null,
  getAccountSessionGeneration: () => 0,
  isAccountSessionCurrent: () => false,
  supportsAccountProviders: true,
  supportsAppleSignIn: true,
}));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
  SettingsBlock: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
function makeBridge(
  request: AccountBridge["request"],
  signInWithPassword?: AccountSignInBridge["signInWithPassword"],
  verificationRequired?: AccountSignInBridge["verificationRequired"],
): AccountSignInBridge {
  return { request, signInWithPassword, verificationRequired };
}

test("account comparison fits themed compact and desktop views beside the account email", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const status: AccountStatus = {
    phase: "connected",
    userId: "01234567-89ab-4cde-8f01-23456789abcd",
    email: "private@example.test",
    provider: "google",
    code: null,
    message: "Connected",
  };
  const request = vi.fn<AccountBridge["request"]>(async () => status);
  const bridge = makeBridge(request);
  const reference = "LYRE1 C033D72A 46A57276 4CF3D768 443C6612 617A6FC5 6FDB9BDB 20A1918C 34A94EA1";
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<AccountSection bridge={bridge} />));
    for (const { width, enlarged } of [
      { width: 320, enlarged: false },
      { width: 320, enlarged: true },
      { width: 1280, enlarged: false },
    ]) {
      await page.viewport(width, 1000);
      container.style.width = `${width}px`;
      await expect.element(page.getByText("Signed in with Google")).toBeVisible();
      expect(container.textContent).not.toContain(reference);
      await page.getByRole("button", { name: "Compare account", exact: true }).click();
      await expect.element(page.getByText(reference, { exact: true })).toBeVisible();
      const referenceElement = container.querySelector(
        '[data-testid="account-reference"]',
      ) as HTMLElement;
      // Exercise full-reference wrapping with 200% display text in real Chromium.
      // This does not qualify native OS font scaling.
      referenceElement.style.fontSize = enlarged ? "28px" : "14px";
      expect(referenceElement.scrollWidth).toBeLessThanOrEqual(referenceElement.clientWidth);
      expect(container.textContent).not.toContain(status.userId);
      await expect.element(page.getByText(status.email!, { exact: true })).toBeVisible();
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      await page.screenshot({
        path: `../../../.vitest-screenshots/account-reference-${width}-${enlarged ? "large" : "normal"}.png`,
      });
      await page.getByRole("button", { name: "Hide account reference", exact: true }).click();
      expect(container.textContent).not.toContain(reference);
    }
    expect(request.mock.calls.every(([input]) => input.action === "status")).toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
