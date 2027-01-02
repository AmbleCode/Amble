import React, { StrictMode, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LockedHostState } from "./settings-section";

const fixture = vi.hoisted(() => ({
  localServerId: "host-a",
  advertised: {} as Record<
    string,
    { enabled: boolean; locked: boolean; observedAt: number | null } | null
  >,
  remoteOwner: null as {
    lockedHost: (input?: { enabled: boolean }) => Promise<LockedHostState>;
  } | null,
}));

// The Windows setup rows are the desktop app's own and bring the whole settings screen with them.
vi.mock("./lock-screen-setup-rows", () => ({ LockScreenSetupRows: () => null }));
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
        Object.entries(fixture.advertised).map(([serverId, lockedHost]) => [
          serverId,
          { serverInfo: { features: { lockedHost } } },
        ]),
      ),
    }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { code?: string }) => (values?.code ? `${key}:${values.code}` : key),
  }),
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

import { LockedHostSettingsSection } from "./settings-section";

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
          <LockedHostSettingsSection serverId={serverId} />
        </StrictMode>
      ) : (
        <LockedHostSettingsSection serverId={serverId} />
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
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("LockedHostSettingsSection", () => {
  it("loads local state before enabling the switch and serializes writes", async () => {
    let resolveRead!: (value: LockedHostState) => void;
    let resolveWrite!: (value: LockedHostState) => void;
    const lockedHost = vi.fn((input?: { enabled: boolean }) =>
      input
        ? new Promise<LockedHostState>((resolve) => {
            resolveWrite = resolve;
          })
        : new Promise<LockedHostState>((resolve) => {
            resolveRead = resolve;
          }),
    );
    fixture.remoteOwner = { lockedHost };
    render("host-a");
    expect((container!.querySelector('[role="switch"]') as HTMLButtonElement).disabled).toBe(true);
    await act(async () => resolveRead({ enabled: false, locked: false, observedAt: null }));
    const toggle = container!.querySelector<HTMLButtonElement>('[role="switch"]')!;
    expect(toggle.disabled).toBe(false);
    await act(async () => toggle.click());
    expect(lockedHost).toHaveBeenCalledTimes(2);
    expect(toggle.disabled).toBe(true);
    await act(async () => resolveWrite({ enabled: true, locked: false, observedAt: null }));
    expect(toggle.getAttribute("aria-checked")).toBe("true");
  });

  it("preserves confirmed state and renders a fixed diagnostic on write failure", async () => {
    let rejectWrite!: (error: Error) => void;
    const lockedHost = vi.fn((input?: { enabled: boolean }) =>
      input
        ? new Promise<LockedHostState>((_resolve, reject) => {
            rejectWrite = reject;
          })
        : Promise.resolve({ enabled: false, locked: false, observedAt: null }),
    );
    fixture.remoteOwner = { lockedHost };
    render("host-a");
    await act(async () => {});
    const toggle = container!.querySelector<HTMLButtonElement>('[role="switch"]')!;
    await act(async () => toggle.click());
    await act(async () => rejectWrite(new Error("secret transport detail")));
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(container!.textContent).toContain("PREVIEW_HOST_UNAVAILABLE");
    expect(container!.textContent).not.toContain("secret transport detail");
  });

  it("renders remote state as plain text without reading or writing owner HTTP", () => {
    fixture.localServerId = "other-host";
    fixture.advertised = { "host-a": { enabled: true, locked: true, observedAt: 10 } };
    const lockedHost = vi.fn();
    fixture.remoteOwner = { lockedHost };
    render("host-a");
    expect(container!.querySelector('[role="switch"]')).toBeNull();
    expect(container!.querySelector('[data-testid="locked-host-read-only"]')).not.toBeNull();
    expect(container!.textContent).toContain("settings.hostSections.lockedHost.enabled");
    expect(lockedHost).not.toHaveBeenCalled();
  });

  it("ignores a delayed read after switching to another host", async () => {
    let resolveOld!: (value: LockedHostState) => void;
    let reads = 0;
    const lockedHost = vi.fn(
      () =>
        new Promise<LockedHostState>((resolve) => {
          reads += 1;
          if (reads === 1) resolveOld = resolve;
        }),
    );
    fixture.remoteOwner = { lockedHost };
    render("host-a");
    fixture.localServerId = "host-b";
    await act(async () => root!.render(<LockedHostSettingsSection serverId="host-b" />));
    await act(async () => resolveOld({ enabled: true, locked: false, observedAt: null }));
    const nextToggle = container!.querySelector<HTMLButtonElement>('[role="switch"]')!;
    expect(nextToggle.disabled).toBe(true);
    expect(nextToggle.getAttribute("aria-checked")).toBe("false");
  });

  it("remains safe under StrictMode effect replay", async () => {
    const lockedHost = vi.fn(() =>
      Promise.resolve({ enabled: true, locked: false, observedAt: null }),
    );
    fixture.remoteOwner = { lockedHost };
    render("host-a", true);
    await act(async () => {});
    expect(container!.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("true");
  });

  it("keeps a failed initial read disabled despite advertised state and supports retry", async () => {
    fixture.advertised = { "host-a": { enabled: true, locked: false, observedAt: null } };
    const lockedHost = vi
      .fn()
      .mockRejectedValueOnce(new Error("private owner response"))
      .mockResolvedValue({ enabled: false, locked: false, observedAt: null });
    fixture.remoteOwner = { lockedHost };
    render("host-a");
    await act(async () => {});
    const toggle = container!.querySelector<HTMLButtonElement>('[role="switch"]')!;
    expect(toggle.disabled).toBe(true);
    expect(container!.textContent).toContain("settings.hostSections.lockedHost.failed");
    expect(container!.textContent).toContain("PREVIEW_HOST_UNAVAILABLE");
    expect(container!.textContent).not.toContain("private owner response");
    const retry = Array.from(container!.querySelectorAll<HTMLElement>('[role="button"]')).find(
      (button) => button.textContent === "common.actions.retry",
    )!;
    await act(async () => retry.click());
    expect(toggle.disabled).toBe(false);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
  });

  it("ignores a pending write after switching hosts and allows the new host to load", async () => {
    let resolveWrite!: (value: LockedHostState) => void;
    const lockedHost = vi.fn((input?: { enabled: boolean }) =>
      input
        ? new Promise<LockedHostState>((resolve) => {
            resolveWrite = resolve;
          })
        : Promise.resolve({ enabled: false, locked: false, observedAt: null }),
    );
    fixture.remoteOwner = { lockedHost };
    render("host-a");
    await act(async () => {});
    await act(async () => container!.querySelector<HTMLButtonElement>('[role="switch"]')!.click());
    fixture.localServerId = "host-b";
    await act(async () => root!.render(<LockedHostSettingsSection serverId="host-b" />));
    await act(async () => resolveWrite({ enabled: true, locked: false, observedAt: null }));
    const toggle = container!.querySelector<HTMLButtonElement>('[role="switch"]')!;
    expect(toggle.disabled).toBe(false);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
  });
});

it("serializes the desktop switch with agent edits and retains confirmed consent after a failed save", async () => {
  let rejectWrite!: (error: Error) => void;
  const lockedHost = vi.fn((input?: { enabled: boolean } | { desktopEnabled: boolean }) =>
    input
      ? new Promise<LockedHostState>((_resolve, reject) => {
          rejectWrite = reject;
        })
      : Promise.resolve({ enabled: true, desktopEnabled: false, locked: true, observedAt: 10 }),
  );
  fixture.remoteOwner = { lockedHost };
  render("host-a");
  await act(async () => {});
  const desktop = container!.querySelector<HTMLButtonElement>(
    '[data-testid="locked-desktop-toggle"]',
  )!;
  const agent = container!.querySelector<HTMLButtonElement>('[data-testid="locked-host-toggle"]')!;
  expect(desktop.getAttribute("aria-checked")).toBe("false");
  await act(async () => desktop.click());
  expect(lockedHost).toHaveBeenLastCalledWith({ desktopEnabled: true });
  expect(agent.disabled).toBe(true);
  expect(desktop.disabled).toBe(true);
  await act(async () => rejectWrite(new Error("private response")));
  expect(desktop.getAttribute("aria-checked")).toBe("false");
  expect(agent.getAttribute("aria-checked")).toBe("true");
  expect(container!.textContent).toContain("PREVIEW_HOST_UNAVAILABLE");
});

it("does not offer desktop consent on an older or unsupported host", async () => {
  fixture.remoteOwner = {
    lockedHost: vi.fn(async () => ({ enabled: true, locked: true, observedAt: 10 })),
  };
  render("host-a");
  await act(async () => {});
  expect(container!.querySelector('[data-testid="locked-desktop-toggle"]')).toBeNull();
});
