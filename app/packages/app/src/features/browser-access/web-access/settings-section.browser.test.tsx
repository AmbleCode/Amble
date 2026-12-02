import React, { StrictMode, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WebAccessState } from "./settings-section";

const fixture = vi.hoisted(() => ({
  localServerId: "host-a",
  advertised: {} as Record<string, { enabled: boolean } | null>,
  remoteOwner: null as {
    webAccess: (input?: { enabled: boolean }) => Promise<WebAccessState>;
  } | null,
  confirmResult: true,
  confirm: vi.fn(),
}));

vi.mock("@/desktop/electron/host", () => ({
  getElectronHost: () => ({ remoteOwner: fixture.remoteOwner }),
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useIsLocalDaemon: (serverId: string) => fixture.localServerId === serverId,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: Object.fromEntries(
        Object.entries(fixture.advertised).map(([serverId, webAccess]) => [
          serverId,
          { serverInfo: { features: { webAccess } } },
        ]),
      ),
    }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { code?: string }) => (values?.code ? `${key}:${values.code}` : key),
  }),
}));
vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: (input: unknown) => {
    fixture.confirm(input);
    return Promise.resolve(fixture.confirmResult);
  },
}));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <section data-title={title}>{children}</section>
  ),
}));
vi.mock("@/components/ui/switch", () => ({
  Switch: ({
    value,
    disabled,
    onValueChange,
    testID,
  }: {
    value: boolean;
    disabled?: boolean;
    onValueChange?: (value: boolean) => void;
    testID?: string;
  }) => {
    const onClick = React.useCallback(() => onValueChange?.(!value), [onValueChange, value]);
    return (
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-disabled={disabled ? "true" : "false"}
        data-testid={testID}
        disabled={disabled}
        onClick={onClick}
      />
    );
  },
}));
vi.mock("@/styles/settings", () => ({
  settingsStyles: {
    card: {},
    row: {},
    rowBorder: {},
    rowContent: {},
    rowTitle: {},
    rowHint: {},
    rowError: {},
    diagnosticCode: {},
  },
}));

import { WebAccessSettingsSection } from "./settings-section";

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function render(serverId: string, strict = false) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root!.render(
      strict ? (
        <StrictMode>
          <WebAccessSettingsSection serverId={serverId} />
        </StrictMode>
      ) : (
        <WebAccessSettingsSection serverId={serverId} />
      ),
    ),
  );
}

function cleanup() {
  if (root) act(() => root!.unmount());
  container?.remove();
  root = null;
  container = null;
}

beforeEach(() => {
  fixture.localServerId = "host-a";
  fixture.advertised = {};
  fixture.remoteOwner = null;
  fixture.confirmResult = true;
  fixture.confirm.mockClear();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("WebAccessSettingsSection", () => {
  it("uses the sole switch to recover disabled relay and prevents duplicate enables", async () => {
    let resolveEnable!: (value: WebAccessState) => void;
    const webAccess = vi.fn((input?: { enabled: boolean }) =>
      input
        ? new Promise<WebAccessState>((resolve) => {
            resolveEnable = resolve;
          })
        : Promise.resolve({ enabled: true, relayConfigured: false }),
    );
    fixture.remoteOwner = { webAccess };
    render("host-a");
    await act(async () => {});
    expect(container!.textContent).toContain("settings.hostSections.webAccess.connectionDisabled");
    const enable = container!.querySelector<HTMLButtonElement>('[role="switch"]')!;
    expect(enable.getAttribute("aria-checked")).toBe("false");
    expect(container!.textContent).not.toContain(
      "settings.hostSections.webAccess.enableConnection",
    );
    expect(webAccess).toHaveBeenCalledOnce();
    await act(async () => {
      enable.click();
      enable.click();
    });
    expect(webAccess).toHaveBeenCalledTimes(2);
    expect(webAccess).toHaveBeenLastCalledWith({ enabled: true });
    expect(fixture.confirm).not.toHaveBeenCalled();
    await act(async () => resolveEnable({ enabled: true, relayConfigured: true }));
    expect(enable.getAttribute("aria-checked")).toBe("true");
    expect(container!.textContent).not.toContain(
      "settings.hostSections.webAccess.connectionDisabled",
    );
    expect(container!.textContent).not.toContain(
      "settings.hostSections.webAccess.enableConnection",
    );
  });

  it("shows activation recovery after a refused enable without claiming success or leaking details", async () => {
    const webAccess = vi.fn((input?: { enabled: boolean }) =>
      input
        ? Promise.reject(new Error("private startup config"))
        : Promise.resolve({ enabled: true, relayConfigured: false }),
    );
    fixture.remoteOwner = { webAccess };
    render("host-a");
    await act(async () => {});
    const enable = container!.querySelector<HTMLButtonElement>('[role="switch"]')!;
    await act(async () => enable.click());
    expect(container!.textContent).toContain("settings.hostSections.webAccess.activationFailed");
    expect(container!.textContent).toContain("WEB_ACCESS_UNAVAILABLE");
    expect(container!.textContent).not.toContain("private startup config");
    expect(enable.getAttribute("aria-checked")).toBe("false");
    expect(container!.textContent).not.toContain("settings.hostSections.webAccess.on");
  });
  it("loads local state before enabling the switch", async () => {
    let resolveRead!: (value: WebAccessState) => void;
    const webAccess = vi.fn(
      (input?: { enabled: boolean }) =>
        new Promise<WebAccessState>((resolve) => {
          if (input) resolve({ enabled: input.enabled });
          else resolveRead = resolve;
        }),
    );
    fixture.remoteOwner = { webAccess };
    render("host-a");
    const toggle = container!.querySelector<HTMLButtonElement>('[role="switch"]')!;
    expect(toggle.disabled).toBe(true);
    await act(async () => resolveRead({ enabled: true }));
    expect(toggle.disabled).toBe(false);
    expect(container!.textContent).toContain("settings.hostSections.webAccess.label");
    expect(toggle.getAttribute("aria-checked")).toBe("true");
  });

  it("requires confirmation to disconnect and leaves the state untouched when cancelled", async () => {
    fixture.confirmResult = false;
    const webAccess = vi.fn((input?: { enabled: boolean }) =>
      Promise.resolve({ enabled: input ? input.enabled : true }),
    );
    fixture.remoteOwner = { webAccess };
    render("host-a");
    await act(async () => {});
    const toggle = container!.querySelector<HTMLButtonElement>('[role="switch"]')!;
    await act(async () => toggle.click());
    expect(fixture.confirm).toHaveBeenCalledTimes(1);
    expect(webAccess).toHaveBeenCalledTimes(1);
    expect(toggle.getAttribute("aria-checked")).toBe("true");
  });

  it("disconnects after confirmation and shows the local-network-only status", async () => {
    const webAccess = vi.fn((input?: { enabled: boolean }) =>
      Promise.resolve({ enabled: input ? input.enabled : true }),
    );
    fixture.remoteOwner = { webAccess };
    render("host-a");
    await act(async () => {});
    const toggle = container!.querySelector<HTMLButtonElement>('[role="switch"]')!;
    await act(async () => toggle.click());
    expect(fixture.confirm).toHaveBeenCalledTimes(1);
    expect(webAccess).toHaveBeenLastCalledWith({ enabled: false });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(container!.textContent).toContain("settings.hostSections.webAccess.off");
  });

  it("does not ask for confirmation when re-enabling web access", async () => {
    const webAccess = vi.fn((input?: { enabled: boolean }) =>
      Promise.resolve({ enabled: input ? input.enabled : false }),
    );
    fixture.remoteOwner = { webAccess };
    render("host-a");
    await act(async () => {});
    const toggle = container!.querySelector<HTMLButtonElement>('[role="switch"]')!;
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    await act(async () => toggle.click());
    expect(fixture.confirm).not.toHaveBeenCalled();
    expect(webAccess).toHaveBeenLastCalledWith({ enabled: true });
  });

  it("renders remote state as plain text without reading or writing owner HTTP", () => {
    fixture.localServerId = "other-host";
    fixture.advertised = { "host-a": { enabled: false } };
    const webAccess = vi.fn();
    fixture.remoteOwner = { webAccess };
    render("host-a");
    expect(container!.querySelector('[role="switch"]')).toBeNull();
    expect(container!.querySelector('[data-testid="web-access-read-only"]')).not.toBeNull();
    expect(container!.textContent).toContain("settings.hostSections.webAccess.readOnlyOff");
    expect(webAccess).not.toHaveBeenCalled();
  });

  it("renders a fixed diagnostic on read failure and supports retry", async () => {
    const webAccess = vi
      .fn()
      .mockRejectedValueOnce(new Error("private owner response"))
      .mockResolvedValue({ enabled: true });
    fixture.remoteOwner = { webAccess };
    render("host-a");
    await act(async () => {});
    const toggle = container!.querySelector<HTMLButtonElement>('[role="switch"]')!;
    expect(toggle.disabled).toBe(true);
    expect(container!.textContent).toContain("settings.hostSections.webAccess.failed");
    expect(container!.textContent).toContain("WEB_ACCESS_UNAVAILABLE");
    expect(container!.textContent).not.toContain("private owner response");
    const retry = Array.from(container!.querySelectorAll<HTMLElement>('[role="button"]')).find(
      (button) => button.textContent === "common.actions.retry",
    )!;
    await act(async () => retry.click());
    expect(toggle.disabled).toBe(false);
    expect(toggle.getAttribute("aria-checked")).toBe("true");
  });

  it("ignores a delayed read after switching to another host", async () => {
    let resolveOld!: (value: WebAccessState) => void;
    let reads = 0;
    const webAccess = vi.fn(
      () =>
        new Promise<WebAccessState>((resolve) => {
          reads += 1;
          if (reads === 1) resolveOld = resolve;
        }),
    );
    fixture.remoteOwner = { webAccess };
    render("host-a");
    fixture.localServerId = "host-b";
    await act(async () => root!.render(<WebAccessSettingsSection serverId="host-b" />));
    await act(async () => resolveOld({ enabled: true }));
    const nextToggle = container!.querySelector<HTMLButtonElement>('[role="switch"]')!;
    expect(nextToggle.disabled).toBe(true);
    expect(nextToggle.getAttribute("aria-checked")).toBe("false");
  });

  it("remains safe under StrictMode effect replay", async () => {
    const webAccess = vi.fn(() => Promise.resolve({ enabled: true }));
    fixture.remoteOwner = { webAccess };
    render("host-a", true);
    await act(async () => {});
    expect(container!.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("true");
  });
});
