import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "@vitest/browser/context";

const fixture = vi.hoisted(() => ({
  connected: true,
  supported: true,
  controlSupported: true,
  owner: true,
  config: { features: {} } as {
    features: {
      peerCoordination?: boolean;
      remoteAccess?: Record<string, { enabled: boolean; minimumRole: string }>;
    };
  },
  patch: vi.fn(async (patch: unknown) => {
    const scoped = patch as {
      features: { remoteAccess: Record<string, { enabled: boolean; minimumRole: string }> };
    };
    fixture.config = {
      features: {
        ...fixture.config.features,
        remoteAccess: { ...fixture.config.features.remoteAccess, ...scoped.features.remoteAccess },
      },
    };
    return fixture.config;
  }),
}));

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeIsConnected: () => fixture.connected,
}));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useHostFeature: (_host: string, feature: string) =>
    fixture.supported && (feature !== "desktopControlPolicy" || fixture.controlSupported),
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: { host: { serverInfo: { permissions: fixture.owner ? ["daemon.manage"] : [] } } },
    }),
}));
vi.mock("@/hooks/use-daemon-config", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDaemonConfig: () => ({ config: fixture.config, isLoading: false, patchConfig: fixture.patch }),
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
    onValueChange(value: boolean): void;
    testID?: string;
  }) => {
    const handleClick = React.useCallback(() => onValueChange(!value), [onValueChange, value]);
    return (
      <button
        type="button"
        role="switch"
        data-testid={testID}
        aria-checked={value}
        disabled={disabled}
        onClick={handleClick}
      />
    );
  },
}));
vi.mock("./viewer-grants", () => ({
  ViewerDesktopGrants: ({ remote }: { remote: boolean }) => (
    <div data-testid="viewer-desktop-grants" data-remote={remote} />
  ),
}));
vi.mock("./viewer-grants", () => ({
  ViewerDesktopGrants: ({ remote }: { remote: boolean }) => (
    <div data-testid="viewer-desktop-grants" data-remote={remote} />
  ),
}));

import { HostRemoteAccessPolicy } from "./section";

describe("HostRemoteAccessPolicy", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    fixture.connected = true;
    fixture.supported = true;
    fixture.controlSupported = true;
    fixture.owner = true;
    fixture.config = { features: {} };
    fixture.patch.mockClear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("saves a separate control threshold and off switch without altering viewing or other rules", async () => {
    fixture.config = {
      features: {
        remoteAccess: {
          desktop: { enabled: true, minimumRole: "developer" },
          models: { enabled: true, minimumRole: "owner" },
        },
      },
    };
    const render = () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Main"
          capabilities={["desktop"]}
          variant="remote-desktop"
        />,
      );
    await act(async () => render());
    expect(fixture.patch).not.toHaveBeenCalled();
    // The Developer role is retired, so viewing and control carry no role threshold control.
    expect(container.textContent).not.toContain("Who can view");
    expect(container.textContent).not.toContain("Who can control");
    expect(
      container.querySelector('[data-testid="host-remote-access-role-desktopControl"]'),
    ).toBeNull();
    const toggle = container.querySelector<HTMLButtonElement>(
      '[data-testid="host-remote-access-enabled-desktopControl"]',
    );
    await act(async () => toggle?.click());
    // Control inherits the saved viewing grant; its retired Developer threshold is written as
    // Owner, as every save does, and the stored viewing rule itself is left alone.
    expect(fixture.patch).toHaveBeenLastCalledWith({
      features: { remoteAccess: { desktopControl: { enabled: false, minimumRole: "owner" } } },
    });
    expect(fixture.config.features.remoteAccess?.desktop).toEqual({
      enabled: true,
      minimumRole: "developer",
    });
    expect(fixture.config.features.remoteAccess?.models).toEqual({
      enabled: true,
      minimumRole: "owner",
    });
    fixture.owner = false;
    await act(async () => render());
    expect(toggle?.disabled).toBe(true);
  });

  it("keeps inbound files off until the owner turns them on", async () => {
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy serverId="host" hostLabel="Main" capabilities={["files"]} />,
      ),
    );
    const toggle = container.querySelector<HTMLButtonElement>(
      '[data-testid="host-remote-access-enabled-files"]',
    );
    expect(container.textContent).toContain("Cross-computer file sharing");
    expect(toggle?.getAttribute("aria-checked")).toBe("false");
    await act(async () => toggle?.click());
    expect(fixture.patch).toHaveBeenLastCalledWith({
      features: { remoteAccess: { files: { enabled: true, minimumRole: "owner" } } },
    });
  });

  it("explains separate control permission requires a newer host without offering unsupported writes", async () => {
    fixture.controlSupported = false;
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy serverId="host" hostLabel="Main" capabilities={["desktop"]} />,
      ),
    );
    expect(container.textContent).toContain(
      "Update this computer to set a separate screen control permission",
    );
    expect(container.querySelector('[data-testid="host-remote-access-desktopControl"]')).toBeNull();
    expect(fixture.patch).not.toHaveBeenCalled();
  });

  it("defaults Share app and Publish to Full Access; only owners can disable an action", async () => {
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Main"
          capabilities={["shareApp", "publish"]}
        />,
      ),
    );
    expect(fixture.patch).not.toHaveBeenCalled();
    for (const capability of ["shareApp", "publish"]) {
      expect(
        container.querySelector(`[data-testid="host-remote-access-role-${capability}"]`),
      ).toBeNull();
      expect(
        container.querySelector(`[data-testid="host-remote-access-owner-only-${capability}"]`)
          ?.textContent,
      ).toBe("Full Access");
      await act(async () =>
        container
          .querySelector<HTMLElement>(`[data-testid="host-remote-access-enabled-${capability}"]`)
          ?.click(),
      );
      expect(fixture.patch).toHaveBeenLastCalledWith({
        features: { remoteAccess: { [capability]: { enabled: false, minimumRole: "owner" } } },
      });
    }
    fixture.owner = false;
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Main"
          capabilities={["shareApp", "publish"]}
        />,
      ),
    );
    for (const capability of ["shareApp", "publish"]) {
      const switcher = container.querySelector<HTMLButtonElement>(
        `[data-testid="host-remote-access-enabled-${capability}"]`,
      );
      expect(switcher?.disabled).toBe(true);
    }
  });

  it("offers current-host tasks by default and keeps legacy and explicit OFF choices", async () => {
    const render = async () =>
      act(async () =>
        root.render(
          <HostRemoteAccessPolicy
            serverId="host"
            hostLabel="Main"
            capabilities={["orchestration"]}
          />,
        ),
      );
    await render();
    const switcher = () =>
      container.querySelector('[data-testid="host-remote-access-enabled-orchestration"]');
    expect(switcher()?.getAttribute("aria-checked")).toBe("true");
    expect(container.textContent).toContain("Default access for approved projects");
    expect(container.textContent).not.toContain("older peer approval rules");
    expect(fixture.patch).not.toHaveBeenCalled();
    fixture.config = { features: { peerCoordination: false } };
    await render();
    expect(switcher()?.getAttribute("aria-checked")).toBe("false");
    expect(container.textContent).toContain("Using saved peer preference");
    fixture.config = {
      features: {
        peerCoordination: true,
        remoteAccess: { orchestration: { enabled: false, minimumRole: "owner" } },
      },
    };
    await render();
    expect(switcher()?.getAttribute("aria-checked")).toBe("false");
    expect(
      container.querySelector('[data-testid="host-remote-access-role-orchestration"]'),
    ).toBeNull();
    await act(async () => (switcher() as HTMLElement | null)?.click());
    expect(fixture.patch).toHaveBeenCalledExactlyOnceWith({
      features: { remoteAccess: { orchestration: { enabled: true, minimumRole: "owner" } } },
    });
  });

  it("uses switches instead of explicit status summaries in Permissions", async () => {
    fixture.config = {
      features: {
        remoteAccess: {
          desktop: { enabled: true, minimumRole: "viewer" },
          models: { enabled: false, minimumRole: "owner" },
          orchestration: { enabled: true, minimumRole: "developer" },
        },
      },
    };
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Main"
          capabilities={["desktop", "models", "orchestration"]}
        />,
      ),
    );
    expect(container.textContent).not.toMatch(/On · .* or higher/);
    expect([...container.querySelectorAll("div")].some((node) => node.textContent === "Off")).toBe(
      false,
    );
    expect(
      container
        .querySelector('[data-testid="host-remote-access-enabled-models"]')
        ?.getAttribute("aria-checked"),
    ).toBe("false");
    expect(container.textContent).toContain("Viewers can only use shared apps.");
    for (const capability of ["desktop", "models", "orchestration"]) {
      expect(
        container.querySelector(`[data-testid="host-remote-access-role-${capability}"]`),
      ).toBeNull();
    }
    // Legacy Viewer and Developer thresholds are read as Full Access (never widened), not as a role choice.
    expect(container.textContent).toContain("Full Access");
    expect(container.textContent).not.toContain("Developer access");
  });

  it("shows inherited rules and writes only the selected capability", async () => {
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["desktop", "models"]}
        />,
      ),
    );
    expect(container.textContent).toContain("Using existing access rules");
    const desktop = container.querySelector<HTMLElement>(
      '[data-testid="host-remote-access-desktop"]',
    );
    expect(desktop?.textContent).toContain("Full Access");
    expect(desktop?.textContent).not.toContain("Developer");
    expect(desktop?.querySelector('[data-testid="host-remote-access-role-desktop"]')).toBeNull();
    await act(async () =>
      container
        .querySelector<HTMLElement>('[data-testid="host-remote-access-enabled-desktop"]')
        ?.click(),
    );
    expect(fixture.patch).toHaveBeenCalledWith({
      features: { remoteAccess: { desktop: { enabled: false, minimumRole: "owner" } } },
    });
  });

  it("does not offer edits while offline, on an old host, or without owner permission", async () => {
    fixture.connected = false;
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["desktop"]}
        />,
      ),
    );
    expect(container.textContent).toContain("offline");
    fixture.connected = true;
    fixture.supported = false;
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["desktop"]}
        />,
      ),
    );
    expect(container.textContent).toContain("older version");
    fixture.supported = true;
    fixture.owner = false;
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["desktop"]}
        />,
      ),
    );
    expect(container.textContent).toContain("Full Access");
    expect(
      container.querySelector<HTMLButtonElement>(
        '[data-testid="host-remote-access-enabled-desktop"]',
      )?.disabled,
    ).toBe(true);
    expect(fixture.patch).not.toHaveBeenCalled();
  });

  it("keeps a retryable error when a host drops the requested policy field", async () => {
    fixture.patch.mockResolvedValueOnce(fixture.config);
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["desktop"]}
        />,
      ),
    );
    const switcher = container.querySelector<HTMLElement>(
      '[data-testid="host-remote-access-enabled-desktop"]',
    );
    await act(async () => switcher?.click());
    expect(container.textContent).toContain(
      "Could not save native desktop access. Reconnect and try again.",
    );
    expect(
      container
        .querySelector('[data-testid="host-remote-access-enabled-desktop"]')
        ?.getAttribute("aria-checked"),
    ).toBe("true");
  });

  it("shows orchestration's saved peer preference and patches only orchestration", async () => {
    fixture.config = { features: { peerCoordination: true } };
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Robinson's exceptionally long computer name"
          capabilities={["orchestration"]}
          variant="orchestration"
        />,
      ),
    );
    const row = container.querySelector<HTMLElement>(
      '[data-testid="host-remote-access-orchestration"]',
    );
    expect(row?.textContent).toContain(
      "Let remote agents split up work and run agents on this computer",
    );
    expect(row?.textContent).toContain(
      "An agent on another connected computer can hand parts of its task to this computer, then start, check on and stop agents here. Approved projects only. People you've connected can always work here directly; this only affects agents.",
    );
    expect(row?.textContent).toContain("Using saved peer preference");
    expect(row?.textContent).not.toContain("Whose agents can do this");
    expect(row?.textContent).not.toContain("On · developer or higher");
    expect(container.textContent).not.toContain("Access offered by");
    expect(row?.querySelector('[data-testid="host-remote-access-role-orchestration"]')).toBeNull();
    await act(async () =>
      row
        ?.querySelector<HTMLElement>('[data-testid="host-remote-access-enabled-orchestration"]')
        ?.click(),
    );
    expect(fixture.patch).toHaveBeenCalledWith({
      features: { remoteAccess: { orchestration: { enabled: false, minimumRole: "owner" } } },
    });
    fixture.config = {
      features: { remoteAccess: { orchestration: { enabled: true, minimumRole: "owner" } } },
    };
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Robinson's exceptionally long computer name"
          capabilities={["orchestration"]}
          variant="orchestration"
        />,
      ),
    );
    expect(row?.textContent).toContain("Full Access");
  });

  it("keeps owner controls visible but disabled for non-owners, with no standalone note", async () => {
    fixture.owner = false;
    fixture.config = {
      features: { remoteAccess: { orchestration: { enabled: true, minimumRole: "developer" } } },
    };
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["orchestration"]}
          variant="orchestration"
        />,
      ),
    );
    const row = container.querySelector<HTMLElement>(
      '[data-testid="host-remote-access-orchestration"]',
    );
    expect(row?.textContent).toContain("Only people with Full Access can change this.");
    expect(
      row?.querySelector<HTMLButtonElement>(
        '[data-testid="host-remote-access-enabled-orchestration"]',
      )?.disabled,
    ).toBe(true);
    expect(container.textContent).not.toContain(
      "Only people with Full Access on this computer can change remote access.",
    );
    expect(fixture.patch).not.toHaveBeenCalled();
  });

  it("keeps the older-host explanation in the orchestration presentation", async () => {
    fixture.supported = false;
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["orchestration"]}
          variant="orchestration"
        />,
      ),
    );
    expect(container.textContent).toContain("older version");
    expect(container.querySelector('[data-testid="host-remote-access-orchestration"]')).toBeNull();
  });

  it("does not render an 'Access offered by' row above the default permissions", async () => {
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["desktop"]}
        />,
      ),
    );
    expect(container.querySelector('[data-testid="host-remote-access-card"]')).not.toBeNull();
    expect(container.textContent).not.toContain("Access offered by Studio Mac");
    const card = container.querySelector<HTMLElement>('[data-testid="host-remote-access-card"]');
    // Every permission control is still there, and the first row is not preceded by a note.
    expect(card?.firstElementChild?.getAttribute("data-testid")).toBe("host-remote-access-desktop");
    expect(
      container.querySelector('[data-testid="host-remote-access-enabled-desktop"]'),
    ).not.toBeNull();
  });

  it("keeps the owner controls visible at desktop and compact widths", async () => {
    for (const width of [1180, 390]) {
      await page.viewport(width, 844);
      await act(async () =>
        root.render(
          <HostRemoteAccessPolicy
            serverId="host"
            hostLabel="A long named Studio Mac"
            capabilities={["desktop"]}
          />,
        ),
      );
      const control = container.querySelector<HTMLElement>(
        '[data-testid="host-remote-access-desktop"]',
      );
      expect(control).not.toBeNull();
      const bounds = control!.getBoundingClientRect();
      expect(bounds.left).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(width);
      await page.screenshot({ path: `.vitest-screenshots/host-remote-access-${width}.png` });
    }
  });

  it("reads as one row inside the models section while writing the same policy", async () => {
    // The host's inherited rule is owner-only and on, so the choice is explained
    // where it is made rather than behind a second visit.
    fixture.config = {
      features: { remoteAccess: { models: { enabled: true, minimumRole: "owner" } } },
    };
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["models"]}
          variant="models-sharing"
        />,
      ),
    );

    // The models screen owns the section heading, so the card stands alone.
    expect(container.querySelector('[data-testid="host-remote-access-policy"]')).toBeNull();
    expect(container.textContent).not.toContain("Remote access");
    expect(container.textContent).not.toContain("Access offered by Studio Mac");
    const row = container.querySelector<HTMLElement>('[data-testid="host-remote-access-models"]');
    expect(row?.textContent).toContain("Let other computers use models on this computer");
    expect(row?.textContent).toContain("Keys stay on this computer.");
    // The switch and the choices already say on and who can borrow.
    expect(row?.textContent).not.toContain("On · Full Access or higher");
    expect(row?.textContent).not.toContain("Who can use them");
    expect(row?.textContent).toContain("Full Access");
    expect(row?.textContent).not.toContain(
      "Only people with Full Access on this computer can change remote access.",
    );

    // The Developer role is retired: there is no radio choice of who may borrow the models.
    expect(container.querySelector('[data-testid="host-remote-access-role-models"]')).toBeNull();

    // Switching sharing off drops the choice with it rather than leaving a
    // control for a policy that is not in effect.
    await act(async () =>
      container
        .querySelector<HTMLElement>('[data-testid="host-remote-access-enabled-models"]')
        ?.click(),
    );
    expect(fixture.patch).toHaveBeenLastCalledWith({
      features: { remoteAccess: { models: { enabled: false, minimumRole: "owner" } } },
    });
    expect(container.textContent).not.toContain("Who can use them");
    // An inherited rule is still spelled out, because nothing else says it.
    fixture.config = { features: {} };
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["models"]}
          variant="models-sharing"
        />,
      ),
    );
    expect(container.textContent).toContain("Using existing access rules · Full Access or higher");
  });

  it("keeps the models variant's own states reachable", async () => {
    fixture.connected = false;
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["models"]}
          variant="models-sharing"
        />,
      ),
    );
    expect(container.textContent).toContain("This computer is offline");
    expect(container.querySelector('[data-testid="host-remote-access-models"]')).toBeNull();
    fixture.connected = true;
    fixture.supported = false;
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["models"]}
          variant="models-sharing"
        />,
      ),
    );
    expect(container.textContent).toContain("older version");
    fixture.supported = true;
    fixture.owner = false;
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["models"]}
          variant="models-sharing"
        />,
      ),
    );
    expect(container.textContent).toContain("Full Access");
    expect(
      container.querySelector<HTMLButtonElement>(
        '[data-testid="host-remote-access-enabled-models"]',
      )?.disabled,
    ).toBe(true);
    expect(fixture.patch).not.toHaveBeenCalled();
  });

  it("still names the rule the other capabilities inherited", async () => {
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["desktop", "orchestration"]}
        />,
      ),
    );
    // Untouched outside the models variant: those rows rely on the state line.
    expect(container.textContent).toContain("Using existing access rules");
    expect(
      container.querySelector('[data-testid="host-remote-access-desktop"]')?.textContent,
    ).toContain("Full Access");
  });

  it("Permissions hides legacy Viewer grants and reads them as Full Access without writing", async () => {
    fixture.config = {
      features: { remoteAccess: { desktop: { enabled: true, minimumRole: "viewer" } } },
    };
    const policy = () => (
      <HostRemoteAccessPolicy
        serverId="host"
        hostLabel="Remote computer"
        capabilities={["desktop", "models", "orchestration"]}
      />
    );
    await act(async () => root.render(policy()));
    expect(container.querySelector('[data-testid="viewer-desktop-grants"]')).toBeNull();
    expect(container.querySelector('[data-testid="host-remote-access-role-desktop"]')).toBeNull();
    expect(container.textContent).toContain("Full Access");
    expect(fixture.patch).not.toHaveBeenCalled();
    fixture.config = {
      features: { remoteAccess: { desktop: { enabled: true, minimumRole: "developer" } } },
    };
    await act(async () => root.render(policy()));
    expect(container.querySelector('[data-testid="viewer-desktop-grants"]')).toBeNull();
  });

  it("places desktop controls together and denies the retired Viewer role", async () => {
    fixture.config = {
      features: { remoteAccess: { desktop: { enabled: true, minimumRole: "viewer" } } },
    };
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["desktop"]}
          variant="remote-desktop"
        />,
      ),
    );
    const row = container.querySelector('[data-testid="host-remote-access-desktop"]');
    expect(row?.textContent).toContain("Allow remote viewing");
    expect(row?.textContent).not.toContain("Who can view");
    expect(row?.textContent).toContain("Full Access");
    expect(row?.textContent).not.toContain("On · viewer or higher");
    expect(container.querySelector('[data-testid="viewer-desktop-grants"]')).toBeNull();
    expect(container.querySelector('[data-testid="host-remote-access-role-desktop"]')).toBeNull();
    expect(fixture.patch).not.toHaveBeenCalled();
    fixture.owner = false;
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["desktop"]}
          variant="remote-desktop"
        />,
      ),
    );
    expect(row?.textContent).toContain("Only people with Full Access can change this.");
    expect(
      container.querySelector<HTMLButtonElement>(
        '[data-testid="host-remote-access-enabled-desktop"]',
      )?.disabled,
    ).toBe(true);
    fixture.owner = true;
    fixture.config = {
      features: { remoteAccess: { desktop: { enabled: false, minimumRole: "viewer" } } },
    };
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["desktop"]}
          variant="remote-desktop"
        />,
      ),
    );
    expect(container.querySelector('[data-testid="viewer-desktop-grants"]')).toBeNull();
  });

  it("reads a stored Developer threshold as Full Access without writing", async () => {
    fixture.config = {
      features: { remoteAccess: { desktop: { enabled: true, minimumRole: "developer" } } },
    };
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["desktop"]}
          variant="remote-desktop"
        />,
      ),
    );
    const row = container.querySelector('[data-testid="host-remote-access-desktop"]');
    expect(row?.textContent).toContain("Allow remote viewing");
    expect(row?.textContent).toContain("Full Access");
    expect(row?.textContent).not.toContain("Developer");
    expect(
      row?.querySelector('[data-testid="host-remote-access-owner-only-desktop-switch"]'),
    ).toBeNull();
    expect(container.querySelector('[data-testid="host-remote-access-role-desktop"]')).toBeNull();
    expect(fixture.patch).not.toHaveBeenCalled();
  });

  it("rewrites a stored Developer threshold as Owner when the owner next saves it", async () => {
    fixture.config = {
      features: { remoteAccess: { desktop: { enabled: true, minimumRole: "developer" } } },
    };
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["desktop"]}
          variant="remote-desktop"
        />,
      ),
    );
    await act(async () =>
      container
        .querySelector<HTMLElement>('[data-testid="host-remote-access-enabled-desktop"]')
        ?.click(),
    );
    expect(fixture.patch).toHaveBeenCalledWith({
      features: { remoteAccess: { desktop: { enabled: false, minimumRole: "owner" } } },
    });
  });

  it("labels an Owner policy plainly and never offers Developer for a new choice", async () => {
    fixture.config = {
      features: { remoteAccess: { desktop: { enabled: true, minimumRole: "owner" } } },
    };
    await act(async () =>
      root.render(
        <HostRemoteAccessPolicy
          serverId="host"
          hostLabel="Studio Mac"
          capabilities={["desktop"]}
          variant="remote-desktop"
        />,
      ),
    );
    const row = container.querySelector('[data-testid="host-remote-access-desktop"]');
    expect(row?.textContent).toContain("Full Access");
    expect(row?.textContent).not.toContain("Developer");
    expect(container.querySelector('[data-testid="host-remote-access-role-desktop"]')).toBeNull();
    expect(fixture.patch).not.toHaveBeenCalled();
  });
});
