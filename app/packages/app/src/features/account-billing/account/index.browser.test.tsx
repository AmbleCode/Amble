import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AccountBridge, AccountStatus } from "@/desktop/host";
import type { Theme } from "@/styles/theme";
import { AccountSubscriptionSummary } from "../subscriptions/account-subscription";
import { usageFixture } from "../account-usage/fixtures";
import { AccountSection, type AccountSignInBridge } from "./index";

vi.mock("@/constants/platform", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/constants/platform")>();
  return { ...original, isDev: false };
});

const planFixture = vi.hoisted(() => ({ reader: vi.fn(), textScale: 1, mode: "dark" }));
const language = vi.hoisted(() => ({ locale: "en" as "en" | "fr" }));
vi.mock("react-i18next", async () => {
  try {
    const { phoneAuditResources } = await import("@/i18n/resources/phone-audit");
    const t = (key: string) => {
      const value = key
        .split(".")
        .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], {
          phoneAudit: phoneAuditResources[language.locale],
        });
      return typeof value === "string" ? value : key;
    };
    return { useTranslation: () => ({ t }), initReactI18next: { type: "3rdParty", init() {} } };
  } catch (error) {
    console.error("[mock-factory react-i18next]", (error as Error)?.stack ?? error);
    throw error;
  }
});
vi.mock("../account-usage/transport", () => ({ readAccountUsage: planFixture.reader }));
vi.mock("@/features/account-billing/account-usage", async () => import("../account-usage/query"));

vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [],
  useHostRuntimeClient: () => null,
  useHostRuntimeConnectionStatus: () => "offline",
  useHostRuntimeIsConnected: () => false,
  useHostMutations: () => ({ enrollAccountHost: vi.fn() }),
  getHostRuntimeStore: () => ({ enrollAccountHost: vi.fn() }),
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerId: () => null,
  useIsLocalDaemon: () => false,
  useLocalDaemonServerIdState: () => ({ status: "resolved", serverId: null }),
}));
vi.mock("react-native-unistyles", async (importOriginal) => {
  try {
    const original = await importOriginal<typeof import("react-native-unistyles")>();
    const { darkTheme, lightTheme } = await import("@/styles/theme");
    const currentTheme = () => {
      const theme = planFixture.mode === "light" ? lightTheme : darkTheme;
      return {
        ...theme,
        fontSize: Object.fromEntries(
          Object.entries(theme.fontSize).map(([key, value]) => [
            key,
            value * planFixture.textScale,
          ]),
        ) as typeof theme.fontSize,
      };
    };
    return {
      ...original,
      withUnistyles: (Component: React.ComponentType<Record<string, unknown>>) =>
        function ThemedComponent({
          uniProps,
          ...props
        }: {
          uniProps?: (theme: Theme) => Record<string, unknown>;
        }) {
          return <Component {...props} {...uniProps?.(currentTheme())} />;
        },
      StyleSheet: {
        ...original.StyleSheet,
        create: (styles: unknown) =>
          typeof styles === "function"
            ? new Proxy({}, { get: (_target, key) => styles(currentTheme())[key] })
            : styles,
      },
    };
  } catch (error) {
    console.error("[mock-factory react-native-unistyles]", (error as Error)?.stack ?? error);
    throw error;
  }
});
vi.mock("react-native-svg", () => ({
  SvgXml: () => null,
  Defs: () => null,
  LinearGradient: () => null,
  Rect: () => null,
  Stop: () => null,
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
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => (desktop.opener ? { opener: desktop.opener } : null),
  isElectronRuntime: () => desktop.opener !== null,
  isElectronRuntimeMac: () => false,
  getInstalledDesktopAppVersion: () => null,
  getDesktopWindowChromeMode: () => null,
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
  SettingsBlock: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
function makeBridge(
  request: AccountBridge["request"],
  signInWithPassword?: AccountSignInBridge["signInWithPassword"],
  verificationRequired?: AccountSignInBridge["verificationRequired"],
): AccountSignInBridge {
  return { request, signInWithPassword, verificationRequired };
}

function renderAccountPlan(account: AccountStatus) {
  return <AccountSubscriptionSummary key={account.userId} accountIdentity={account.userId} />;
}

test.each([
  { width: 1280, scale: 1, mode: "dark" },
  { width: 320, scale: 1, mode: "light" },
  { width: 320, scale: 1.5, mode: "dark" },
])(
  "signed-account plan stays readable at $width px, $scale scale, $mode",
  async ({ width, scale, mode }) => {
    planFixture.mode = mode;
    planFixture.textScale = scale;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const signedIn: AccountStatus = {
      phase: "connected",
      userId: "11111111-1111-4111-8111-111111111111",
      email: "alexandra.long-account-name+lyre@example.test",
      provider: "google",
      code: null,
      message: "Connected",
    };
    let status = signedIn;
    const request = vi.fn<AccountBridge["request"]>(async (input) => {
      if (input.action === "signOut") status = { ...signedIn, phase: "signed-out", userId: null };
      return status;
    });
    planFixture.reader.mockReset();
    planFixture.reader.mockResolvedValue(usageFixture(signedIn.userId!));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    document.body.append(container);
    const root = createRoot(container);
    try {
      await page.viewport(width, 1000);
      await act(async () =>
        root.render(
          <QueryClientProvider client={client}>
            <AccountSection
              bridge={makeBridge(request, undefined, async () => true)}
              renderIdentityDetail={renderAccountPlan}
            />
          </QueryClientProvider>,
        ),
      );
      await expect.element(page.getByText("Signed in with Google")).toBeVisible();
      await expect.element(page.getByText("Amble Pro", { exact: true })).toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Sign out", exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Verify account", exact: true }))
        .toBeVisible();
      const identity = container.querySelector('[data-testid="account-identity"]')!;
      const badge = container.querySelector('[data-testid="account-subscription"]')!;
      expect(identity.contains(badge)).toBe(true);
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      const row = identity.getBoundingClientRect();
      const pill = badge.getBoundingClientRect();
      expect(pill.right).toBeLessThanOrEqual(row.right);
      expect(pill.bottom).toBeLessThanOrEqual(row.bottom);
      expect(planFixture.reader).toHaveBeenCalledTimes(1);
      expect(container.textContent).not.toContain(signedIn.userId);
      await expect.element(page.getByText(signedIn.email!, { exact: true })).toBeVisible();
      const email = container.querySelector('[data-testid="account-identity-email"]')!;
      const emailBounds = email.getBoundingClientRect();
      expect(emailBounds.right).toBeLessThanOrEqual(row.right);
      expect(emailBounds.bottom).toBeLessThanOrEqual(row.bottom);
      expect(email.scrollWidth).toBeLessThanOrEqual(email.clientWidth);
      await page.screenshot({
        path: `../../../../../../../output/account-identity-20261024/identity-${width}-${mode}-${scale}.png`,
      });
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await expect.element(page.getByText("Signed in with Google")).not.toBeInTheDocument();
      expect(container.querySelector('[data-testid="account-subscription"]')).toBeNull();
      expect(container.querySelector('[data-testid="account-identity-email"]')).toBeNull();
    } finally {
      await act(async () => root.unmount());
      container.remove();
      client.clear();
      planFixture.mode = "dark";
      planFixture.textScale = 1;
      vi.unstubAllGlobals();
    }
  },
);

test.each(["browser", "desktop"])(
  "release %s Account omits comparison at compact and desktop widths",
  async (runtime) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const open = vi.fn(async (_url: string) => {});
    desktop.opener = runtime === "desktop" ? { openUrl: open } : null;
    const status: AccountStatus = {
      phase: "connected",
      userId: "01234567-89ab-4cde-8f01-23456789abcd",
      email: "private@example.test",
      provider: "google",
      code: null,
      message: "Connected",
    };
    const request = vi.fn<AccountBridge["request"]>(async () => status);
    const bridge = makeBridge(request, undefined, async () => true);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(<AccountSection bridge={bridge} />));
      expect(request.mock.calls.map(([input]) => input.action)).toEqual(["status"]);
      for (const width of [320, 1280]) {
        await page.viewport(width, 1000);
        container.style.width = `${width}px`;
        await expect.element(page.getByText("Signed in with Google")).toBeVisible();
        await expect
          .element(page.getByRole("button", { name: "Sign out", exact: true }))
          .toBeVisible();
        await expect
          .element(page.getByRole("button", { name: "Verify account", exact: true }))
          .toBeVisible();
        expect(container.textContent).not.toContain("Compare account");
        expect(container.textContent).not.toContain("Hide account reference");
        expect(container.querySelector('[data-testid="account-reference"]')).toBeNull();
        expect(container.textContent).not.toContain("LYRE1");
        expect(container.textContent).not.toContain(status.userId);
        await expect.element(page.getByText(status.email!, { exact: true })).toBeVisible();
        expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
        await page.screenshot({
          path: `../../../../.vitest-screenshots/account-release-${runtime}-${width}.png`,
        });
      }
      expect(request.mock.calls.every(([input]) => input.action === "status")).toBe(true);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      desktop.opener = null;
      vi.unstubAllGlobals();
    }
  },
);

test("account verification is reachable with themed controls at compact and desktop widths", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const open = vi.fn(async (_url: string) => {});
  desktop.opener = { openUrl: open };
  const status: AccountStatus = {
    phase: "connected",
    userId: "fixture-user",
    email: "private@example.test",
    provider: "email",
    code: null,
    message: "Connected",
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    for (const width of [320, 1280]) {
      await page.viewport(width, 1000);
      container.style.width = `${width}px`;
      await act(async () =>
        root.render(
          <AccountSection
            bridge={makeBridge(
              async () => status,
              undefined,
              async () => true,
            )}
          />,
        ),
      );
      const button = page.getByRole("button", { name: "Verify account", exact: true });
      await expect.element(button).toBeVisible();
      await button.click();
      expect(open).toHaveBeenLastCalledWith("https://www.amblecode.com/account/verify");
      await expect
        .element(page.getByText("Complete verification in your browser, then return to Amble."))
        .toBeVisible();
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/account-verification-${width}.png`,
      });
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
    desktop.opener = null;
    vi.unstubAllGlobals();
  }
});

test("ordinary accounts hide verification without changing sign-out or account context", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const status: AccountStatus = {
    phase: "connected",
    userId: "ordinary-user",
    email: null,
    provider: "google",
    code: null,
    message: "Connected",
  };
  try {
    for (const width of [320, 1280]) {
      await page.viewport(width, 1000);
      container.style.width = `${width}px`;
      await act(async () =>
        root.render(
          <AccountSection
            bridge={makeBridge(
              async () => status,
              undefined,
              async () => false,
            )}
          />,
        ),
      );
      await expect.element(page.getByText("Signed in with Google")).toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Sign out", exact: true }))
        .toBeVisible();
      expect(container.textContent).not.toContain("Verify account");
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/account-no-verification-${width}.png`,
      });
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("Google pending state supports cancellation and preserves the email draft at phone and desktop widths", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(320, 1000);
  const signedOut: AccountStatus = {
    phase: "signed-out",
    userId: null,
    email: null,
    code: null,
    message: "Sign in",
  };
  let finish!: (status: AccountStatus) => void;
  const request = vi.fn<AccountBridge["request"]>(async (input) => {
    if (input.action === "signInWithProvider")
      return new Promise((resolve) => {
        finish = resolve;
      });
    if (input.action === "cancelSignIn") finish(signedOut);
    return signedOut;
  });
  const bridge = makeBridge(request);
  const container = document.createElement("div");
  container.style.width = "320px";
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<AccountSection bridge={bridge} />));
    await page.getByLabelText("Account email").fill("draft@example.test");
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await expect.element(page.getByText("Complete sign-in with Google.")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Continue with Google" })).toBeDisabled();
    for (const width of [320, 1280]) {
      await page.viewport(width, 1000);
      container.style.width = `${width}px`;
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/account-google-pending-${width}.png`,
      });
    }
    await act(async () => page.getByRole("button", { name: "Cancel sign-in" }).click());
    expect(request).toHaveBeenCalledWith({ action: "cancelSignIn" });
    await expect.element(page.getByRole("button", { name: "Continue with Google" })).toBeEnabled();
    expect(
      (container.querySelector('[aria-label="Account email"]') as HTMLInputElement).value,
    ).toBe("draft@example.test");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

function textContrast(foreground: string, background: string) {
  const luminance = (color: string) => {
    const channels = color
      .match(/[\d.]+/g)!
      .slice(0, 3)
      .map(Number)
      .map((value) => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
    return channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
  };
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

test.each([
  { width: 320, mode: "dark" },
  { width: 320, mode: "light" },
  { width: 1280, mode: "dark" },
  { width: 1280, mode: "light" },
])("sign-in fields stay readable at $width px in $mode", async ({ width, mode }) => {
  planFixture.mode = mode;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const signedOut: AccountStatus = {
    phase: "signed-out",
    userId: null,
    email: null,
    code: null,
    message: "Sign in",
  };
  const request = vi.fn<AccountBridge["request"]>(async () => signedOut);
  const container = document.createElement("div");
  container.style.width = `${width}px`;
  document.body.append(container);
  const root = createRoot(container);
  try {
    await page.viewport(width, 1000);
    await act(async () =>
      root.render(<AccountSection bridge={makeBridge(request, async () => signedOut)} />),
    );
    await expect.element(page.getByLabelText("Account email")).toBeVisible();
    await page.getByRole("button", { name: "Use a password instead" }).click();
    const description = [...container.querySelectorAll("div")].find(
      (element) =>
        element.textContent?.startsWith("Sign-in is optional.") && element.childElementCount === 0,
    )!;
    for (const label of ["Account email", "Account password"]) {
      const field = container.querySelector(`[aria-label="${label}"]`)!;
      const placeholder = getComputedStyle(field, "::placeholder");
      expect(placeholder.color).toBe(getComputedStyle(description).color);
      expect(Number(placeholder.opacity)).toBe(1);
      let background = field.parentElement!;
      while (getComputedStyle(background).backgroundColor === "rgba(0, 0, 0, 0)") {
        background = background.parentElement!;
      }
      expect(
        textContrast(placeholder.color, getComputedStyle(background).backgroundColor),
      ).toBeGreaterThanOrEqual(4.5);
    }
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
    await page.screenshot({
      path: `../../../../../../../output/account-input-contrast-20261015/fields-${width}-${mode}.png`,
    });
    await page.getByLabelText("Account email").fill("reviewer@example.test");
    await page.getByLabelText("Account password").fill("fixture-access-code");
    const password = container.querySelector('[aria-label="Account password"]') as HTMLInputElement;
    expect(password.type).toBe("password");
    await expect
      .element(page.getByRole("button", { name: "Sign in with password", exact: true }))
      .toBeEnabled();
    await page.getByRole("button", { name: "Use an email code instead" }).click();
    expect(
      (container.querySelector('[aria-label="Account email"]') as HTMLInputElement).value,
    ).toBe("reviewer@example.test");
    expect(request.mock.calls.every(([input]) => input.action === "status")).toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    planFixture.mode = "dark";
    vi.unstubAllGlobals();
  }
});

test("password sign-in masks and clears credentials, preserves email-code access and fits a phone", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const signedOut: AccountStatus = {
    phase: "signed-out",
    userId: null,
    email: null,
    code: null,
    message: "Sign in",
  };
  let current = signedOut;
  const request = vi.fn<AccountBridge["request"]>(async (input) => {
    if (input.action === "signOut") current = signedOut;
    return current;
  });
  const signInWithPassword = vi
    .fn<NonNullable<AccountSignInBridge["signInWithPassword"]>>()
    .mockRejectedValueOnce(new Error("private backend detail"))
    .mockImplementation(async () => {
      current = {
        ...signedOut,
        phase: "connected",
        userId: "fixture-user",
        provider: "email",
        message: "Signed in",
      };
      return current;
    });
  const bridge = makeBridge(request, signInWithPassword);
  const container = document.createElement("div");
  container.style.width = "320px";
  container.style.maxWidth = "100%";
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<AccountSection bridge={bridge} />));
    const emailField = container.querySelector('[aria-label="Account email"]') as HTMLElement;
    const githubButton = page.getByRole("button", { name: "Continue with GitHub" });
    await expect.element(githubButton).toBeVisible();
    const githubElement = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Continue with GitHub",
    );
    expect(emailField).not.toBeNull();
    expect(githubElement).toBeDefined();
    if (githubElement) {
      expect(
        emailField.compareDocumentPosition(githubElement) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).not.toBe(0);
      expect(emailField.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        githubElement.getBoundingClientRect().top,
      );
    }
    await page.getByRole("button", { name: "Use a password instead" }).click();
    await page.getByLabelText("Account email").fill("reviewer@example.test");
    await page.getByLabelText("Account password").fill("fixture-access-code");
    const password = container.querySelector('[aria-label="Account password"]') as HTMLInputElement;
    expect(password.type).toBe("password");
    await page.getByRole("button", { name: "Use an email code instead" }).click();
    await expect
      .element(page.getByRole("button", { name: "Email me a sign-in code" }))
      .toBeVisible();
    await page.getByRole("button", { name: "Use a password instead" }).click();
    expect(
      (container.querySelector('[aria-label="Account password"]') as HTMLInputElement).value,
    ).toBe("");
    await page.getByLabelText("Account password").fill("fixture-access-code");
    await page.getByRole("button", { name: "Sign in with password" }).click();
    await expect
      .element(page.getByText("The account request did not finish. Try again."))
      .toBeVisible();
    expect(
      (container.querySelector('[aria-label="Account password"]') as HTMLInputElement).value,
    ).toBe("");
    expect(container.textContent).not.toMatch(/private backend detail|fixture-access-code/);
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: "reviewer@example.test",
      password: "fixture-access-code",
    });
    expect(request.mock.calls.some(([input]) => input.action === "startEmail")).toBe(false);
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
    await page.screenshot({ path: "../../../../.vitest-screenshots/account-password-phone.png" });
    await page.getByLabelText("Account password").fill("fixture-access-code");
    await page.getByRole("button", { name: "Sign in with password" }).click();
    await expect.element(page.getByText("Signed in with email")).toBeVisible();
    expect(container.querySelector('[aria-label="Account password"]')).toBeNull();
    await page.getByRole("button", { name: /^Sign out$/ }).click();
    await page.getByRole("button", { name: "Use a password instead" }).click();
    expect(
      (container.querySelector('[aria-label="Account password"]') as HTMLInputElement).value,
    ).toBe("");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("Apple sign-in shows a cancellable pending state and connects through the account bridge", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const signedOut: AccountStatus = {
    phase: "signed-out",
    userId: null,
    email: null,
    code: null,
    message: "Sign in",
  };
  let complete!: (status: AccountStatus) => void;
  const request = vi.fn<AccountBridge["request"]>(async (input) => {
    if (input.action === "signInWithProvider")
      return new Promise((resolve) => {
        complete = resolve;
      });
    if (input.action === "cancelSignIn") complete(signedOut);
    return signedOut;
  });
  const container = document.createElement("div");
  container.style.maxWidth = "420px";
  document.body.append(container);
  const root = createRoot(container);
  const bridge = makeBridge(request);
  try {
    await act(async () => root.render(<AccountSection bridge={bridge} />));
    const apple = page.getByRole("button", { name: "Continue with Apple", exact: true });
    await expect.element(apple).toBeEnabled();
    await apple.click();
    expect(request).toHaveBeenCalledWith({ action: "signInWithProvider", value: "apple" });
    await expect.element(apple).toBeDisabled();
    await expect
      .element(page.getByText("Complete sign-in with Apple, then return to Amble."))
      .toBeVisible();
    await page.getByRole("button", { name: "Cancel sign-in" }).click();
    await expect.element(apple).toBeEnabled();
    await apple.click();
    await act(async () =>
      complete({
        ...signedOut,
        phase: "connected",
        userId: "fixture-user",
        email: "apple@example.test",
        provider: "apple",
      }),
    );
    await expect.element(page.getByText("Signed in with Apple")).toBeVisible();
    await expect.element(page.getByRole("img", { name: "Signed in with Apple" })).toBeVisible();
    await expect.element(page.getByText("apple@example.test", { exact: true })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Sign out", exact: true })).toBeEnabled();
    expect(container.textContent).not.toContain("Coming soon");
    container.style.width = "300px";
    const avatar = container.querySelector('[role="img"]')!;
    expect(avatar.getBoundingClientRect().width).toBe(48);
    expect(avatar.textContent).toBe("");
    expect(avatar.querySelector("svg path")).not.toBeNull();
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
    await page.screenshot({
      path: "../../../../.vitest-screenshots/account-apple.png",
    });
    for (const [provider, label] of [
      ["google", "Google"],
      ["github", "GitHub"],
      ["email", "email"],
    ] as const) {
      const restoredBridge = makeBridge(async () => ({
        ...signedOut,
        phase: "connected",
        userId: "fixture-user",
        email: "private@example.test",
        provider,
      }));
      await act(async () => root.render(<AccountSection bridge={restoredBridge} />));
      await expect.element(page.getByText(`Signed in with ${label}`)).toBeVisible();
      await expect
        .element(page.getByRole("img", { name: `Signed in with ${label}` }))
        .toBeVisible();
      await expect.element(page.getByText("private@example.test", { exact: true })).toBeVisible();
    }
    const unknownBridge = makeBridge(async () => ({
      ...signedOut,
      phase: "connected",
      userId: "fixture-user",
      email: "private@example.test",
    }));
    await act(async () => root.render(<AccountSection bridge={unknownBridge} />));
    await expect.element(page.getByRole("img", { name: "Signed in", exact: true })).toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test.each([
  {
    width: 1280,
    locale: "en" as const,
    copy: "Amble will connect your account once the earlier sign-out reaches this computer.",
  },
  {
    width: 320,
    locale: "fr" as const,
    copy: "Amble connectera votre compte dès que la déconnexion précédente aura atteint cet ordinateur.",
  },
])(
  "a held account connection says it waits for the earlier sign-out ($width px, $locale)",
  async ({ width, locale, copy }) => {
    planFixture.mode = "dark";
    planFixture.textScale = 1;
    language.locale = locale;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const held = {
      phase: "connected" as const,
      userId: "11111111-1111-4111-8111-111111111111",
      email: "alexandra@example.test",
      provider: "google" as const,
      code: null,
      message: "Connected",
      awaitingSignOut: true,
    };
    let status: AccountStatus = held;
    const bridge = makeBridge(async () => status);
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    document.body.append(container);
    const root = createRoot(container);
    try {
      await page.viewport(width, 800);
      await act(async () => root.render(<AccountSection bridge={bridge} />));
      await expect.element(page.getByText(copy)).toBeVisible();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/account-sign-out-waiting-${width}.png`,
      });
      status = { ...held, awaitingSignOut: false } as AccountStatus;
      await act(async () =>
        root.render(<AccountSection bridge={makeBridge(async () => status)} />),
      );
      await expect.element(page.getByText(copy)).not.toBeInTheDocument();
    } finally {
      language.locale = "en";
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);
