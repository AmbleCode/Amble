import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { page, userEvent } from "vitest/browser";
import { afterEach, expect, test, vi } from "vitest";
import { mountHostWakeSync } from "./host-wake-registry";
import { HOST_WAKE_MESSAGES, HOST_WAKE_NO_RESPONSE_MESSAGE, type HostWakeStatus } from "./trigger";
import { createHostWake } from "./wake";
import { HostWakeCard } from "./wake-card";
import { HostConnectionStatus } from "@/screens/settings/host-connection-status";
import { I18nextProvider } from "react-i18next";
import { i18n } from "@/i18n/i18next";

const buildPolicy = vi.hoisted(() => ({ enabled: true, accessLevels: false }));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useHostFeature: () => buildPolicy.accessLevels,
}));
const presentation = vi.hoisted(() => ({
  mode: "dark",
  scale: 1,
  snapshot: {
    connectionStatus: "offline",
    lastError: null as string | null,
    authFailureReason: null as string | null,
  },
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeSnapshot: () => presentation.snapshot,
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => presentation.snapshot.connectionStatus === "online",
}));
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = presentation.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: {
        ...theme.fontSize,
        base: theme.fontSize.base * presentation.scale,
        sm: theme.fontSize.sm * presentation.scale,
      },
    };
  };
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current() }),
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
vi.mock("./build-policy", () => ({ isHostWakeEnabled: () => buildPolicy.enabled }));

const GRANT = {
  allowed: true,
  targets: [{ mac: "AA:BB:CC:DD:EE:01", broadcast: "192.168.1.255" }],
};

function composition(options: { signedIn: boolean; target: boolean }) {
  return createHostWake({
    sender: { send: async () => 1 },
    readAccount: async () => ({ userId: "account-1", generation: 1 }),
    sessionCurrent: () => options.signedIn,
    retryDelaysMs: [0],
    reconnectWaitMs: 0,
  });
}

async function renderCard(input: {
  composition: ReturnType<typeof composition>;
  isConnected: boolean;
  /** null simulates the host denying the grant (owner has not opted in). */
  grant?: typeof GRANT | null;
  onManagePermissions?: () => void;
  includeConnectionStatus?: boolean;
}): Promise<{ container: HTMLDivElement; unmount: () => void; status: () => HostWakeStatus }> {
  const serverId = `browser-${Math.random().toString(36).slice(2)}`;
  const grant = input.grant === undefined ? GRANT : input.grant;
  mountHostWakeSync({
    serverId,
    client: {
      requestHostWakeGrant: async () =>
        grant
          ? { ok: true, code: null, grant }
          : { ok: false, code: "WAKE_PERMISSION_DENIED", grant: null },
    },
    composition: input.composition,
    refreshMs: 0,
  });
  const container = document.createElement("div");
  Object.assign(container.style, {
    width: "calc(100vw - 32px)",
    maxWidth: "720px",
    margin: "16px auto",
    display: "flex",
    flexDirection: "column",
    gap: "16px",
  });
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <I18nextProvider i18n={i18n}>
        {input.includeConnectionStatus ? <HostConnectionStatus serverId={serverId} /> : null}
        <HostWakeCard
          serverId={serverId}
          hostLabel="Studio Mac"
          isConnected={input.isConnected}
          onManagePermissions={input.onManagePermissions}
        />
      </I18nextProvider>,
    );
  });
  return {
    container,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
    status: () => input.composition.trigger.get(),
  };
}

afterEach(() => {
  document.body.innerHTML = "";
  buildPolicy.enabled = true;
  buildPolicy.accessLevels = false;
  presentation.mode = "dark";
  presentation.scale = 1;
  presentation.snapshot = { connectionStatus: "offline", lastError: null, authFailureReason: null };
  document.body.style.backgroundColor = "";
});

test("modern online hosts use Overview controls without a duplicate wake setup card", async () => {
  buildPolicy.accessLevels = true;
  const view = await renderCard({
    composition: composition({ signedIn: true, target: true }),
    isConnected: true,
  });
  try {
    expect(view.container.querySelector('[data-testid="host-page-wake-card"]')).toBeNull();
  } finally {
    view.unmount();
  }
});

test("sends the wake packet from the cached composition while the host is offline", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 800);
  const wake = composition({ signedIn: true, target: true });
  wake.grants.apply(GRANT);
  const view = await renderCard({ composition: wake, isConnected: false });
  try {
    expect(view.container.textContent).toContain("Wake this computer");
    expect(view.container.textContent).toContain("Use another device on the same local network.");
    expect(view.container.querySelector('[data-testid="host-wake-setup-details"]')).toBeNull();
    const button = view.container.querySelector('[aria-label="Wake Studio Mac"]');
    expect(button).not.toBeNull();
    await act(async () => {
      button!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await vi.waitFor(() => expect(view.status().status).toBe("no-response"));
    expect(view.container.textContent).toContain(HOST_WAKE_NO_RESPONSE_MESSAGE);
  } finally {
    view.unmount();
  }
});

test("surfaces the typed denial when the client is signed out", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 800);
  const wake = composition({ signedIn: false, target: true });
  const view = await renderCard({ composition: wake, isConnected: false });
  try {
    const button = view.container.querySelector('[aria-label="Wake Studio Mac"]');
    await act(async () => {
      button!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await vi.waitFor(() => expect(view.status().status).toBe("denied"));
    expect(view.container.textContent).toContain(
      HOST_WAKE_MESSAGES.ACCOUNT_AUTH_REQUIRED.slice(0, 24),
    );
  } finally {
    view.unmount();
  }
});

test("surfaces the denial when the owner has not opted this device in", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 800);
  const wake = composition({ signedIn: true, target: false });
  const view = await renderCard({ composition: wake, isConnected: false, grant: null });
  try {
    const button = view.container.querySelector('[aria-label="Wake Studio Mac"]');
    await act(async () => {
      button!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await vi.waitFor(() => expect(view.status().status).toBe("denied"));
    expect(view.container.textContent).toContain(
      HOST_WAKE_MESSAGES.WAKE_PERMISSION_DENIED.slice(0, 24),
    );
  } finally {
    view.unmount();
  }
});

test("hides remote wake in a build with the capability disabled", async () => {
  vi.stubGlobal("React", React);
  buildPolicy.enabled = false;
  const rendered = await renderCard({
    composition: composition({ signedIn: true, target: true }),
    isConnected: false,
  });
  expect(rendered.container.textContent).toBe("");
  rendered.unmount();
});

test("online host settings open the existing per-device permission owner", async () => {
  const onManagePermissions = vi.fn();
  const view = await renderCard({
    composition: composition({ signedIn: true, target: true }),
    isConnected: true,
    onManagePermissions,
  });
  try {
    expect(view.container.textContent).toContain("Allow this device to wake Studio Mac.");
    expect(view.container.querySelector('[data-testid="host-wake-action"]')).toBeNull();
    await page.getByRole("button", { name: "Manage wake permissions" }).click();
    expect(onManagePermissions).toHaveBeenCalledOnce();
  } finally {
    view.unmount();
  }
});

test("a remote client sees the setup path without local management authority", async () => {
  const view = await renderCard({
    composition: composition({ signedIn: true, target: true }),
    isConnected: true,
  });
  try {
    expect(view.container.textContent).toContain("Allow this device to wake Studio Mac.");
    expect(view.container.querySelector('[data-testid="host-wake-settings"]')).toBeNull();
  } finally {
    view.unmount();
  }
});

test.each([false, true])(
  "Offline Wake stays available with the correct setup placement (modern: %s)",
  async (modern) => {
    buildPolicy.accessLevels = modern;
    const wake = composition({ signedIn: true, target: true });
    const view = await renderCard({ composition: wake, isConnected: false });
    try {
      if (modern) {
        expect(view.container.querySelector('[data-testid="host-wake-setup-toggle"]')).toBeNull();
        await expect.element(page.getByRole("button", { name: "Wake Studio Mac" })).toBeEnabled();
        return;
      }
      const toggle = page.getByRole("button", { name: "Wake setup" });
      await expect.element(toggle).toHaveAttribute("aria-expanded", "false");
      expect(view.container.textContent).not.toContain("firmware");
      await toggle.click();
      await expect.element(toggle).toHaveAttribute("aria-expanded", "true");
      expect(view.container.textContent).toContain("Settings → Overview");
      expect(view.container.textContent).toContain("turns on Allow remote wake");
      expect(view.container.textContent).toContain("Update Amble on the computer");
      expect(view.container.textContent).not.toContain("Allow wake from this device");
      expect(view.container.textContent).toContain("Setup survives app restarts.");
      expect(view.container.textContent).toContain(
        "Signing out or removing the account clears it.",
      );
      expect(view.container.textContent).toContain(
        "The sleeping computer doesn't need to check sign-in.",
      );
      expect(wake.trigger.get().status).toBe("idle");
      expect(wake.grants.read()).toEqual(GRANT);
      // Keyboard activation collapses help and keeps the actual Wake action reachable.
      await userEvent.keyboard("{Enter}");
      await expect.element(toggle).toHaveAttribute("aria-expanded", "false");
      expect(view.container.querySelector('[data-testid="host-wake-setup-details"]')).toBeNull();
      await expect.element(page.getByRole("button", { name: "Wake Studio Mac" })).toBeEnabled();
    } finally {
      view.unmount();
    }
  },
);

test.each([
  { width: 320, mode: "dark", scale: 1.4 },
  { width: 390, mode: "light", scale: 1 },
  { width: 1100, mode: "dark", scale: 1 },
])("offline status and wake guidance fit at $width px in $mode", async ({ width, mode, scale }) => {
  presentation.mode = mode;
  presentation.scale = scale;
  document.body.style.backgroundColor = mode === "dark" ? "#111315" : "#ffffff";
  await page.viewport(width, 1100);
  const wake = composition({ signedIn: true, target: false });
  const view = await renderCard({
    composition: wake,
    isConnected: false,
    grant: null,
    includeConnectionStatus: true,
  });
  try {
    await page.getByRole("button", { name: "Wake Studio Mac" }).click();
    await expect.element(page.getByText(HOST_WAKE_MESSAGES.WAKE_PERMISSION_DENIED)).toBeVisible();
    const status = view.container.querySelector('[data-testid="network-status"]')!;
    expect(status.textContent).not.toContain("Connection status");
    expect(status.textContent).toContain("Check this computer and reconnect to restore access.");
    expect(status.querySelector('[role="alert"]')).toBeNull();
    expect(status.querySelector("svg")).toBeNull();
    expect(view.container.scrollWidth).toBeLessThanOrEqual(view.container.clientWidth + 1);
    await page.screenshot({
      path: `../../../../.vitest-screenshots/host-wake-brief-${width}-${mode}.png`,
    });
    await page.getByRole("button", { name: "Wake setup" }).click();
    await expect
      .element(
        page.getByText(
          "Setup survives app restarts. Signing out or removing the account clears it.",
        ),
      )
      .toBeVisible();
    expect(view.container.scrollWidth).toBeLessThanOrEqual(view.container.clientWidth + 1);
    await page.screenshot({
      path: `../../../../.vitest-screenshots/host-wake-setup-${width}-${mode}.png`,
    });
  } finally {
    view.unmount();
  }
});

test.each(["PREVIEW_ACCESS_REVOKED", "OWNER_ACCOUNT_DENIED", "Password required"])(
  "retains actionable connection failures without an error box: %s",
  async (lastError) => {
    presentation.snapshot = {
      connectionStatus: "error",
      lastError,
      authFailureReason: lastError === "Password required" ? "password_required" : null,
    };
    const view = await renderCard({
      composition: composition({ signedIn: true, target: false }),
      isConnected: false,
      includeConnectionStatus: true,
    });
    try {
      const details = view.container.querySelector('[data-testid="host-connection-error"]')!;
      expect(details).not.toBeNull();
      expect(view.container.querySelector('[role="alert"]')).toBeNull();
      if (lastError === "Password required") {
        expect(details.textContent).toContain("Password required");
        expect(details.textContent).toContain("Remove this host and add it again");
      } else {
        expect(details.textContent).toContain(lastError);
        expect(details.textContent!.length).toBeGreaterThan(lastError.length);
      }
    } finally {
      view.unmount();
    }
  },
);
