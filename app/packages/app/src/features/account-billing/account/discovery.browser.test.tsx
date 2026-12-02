import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { AccountBridge } from "@/desktop/host";
import type { HostDirectoryStatus } from "@getpaseo/protocol/host-directory";
import { AccountDiscoverySection } from "./discovery";
const fixture = vi.hoisted(() => ({ mode: "dark" }));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [
    {
      serverId: "saved-computer",
      connections: [
        {
          id: "relay",
          type: "relay",
          relayEndpoint: "saved.example.test:443",
          daemonPublicKeyB64: "B".repeat(42) + "A=",
        },
      ],
    },
  ],
}));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@/hooks/use-is-local-daemon", () => ({ useLocalDaemonServerId: () => null }));
vi.mock("react-native-svg", async () => {
  const { createElement } = await import("react");
  const host =
    (tag: string) =>
    ({ children, ...props }: { children?: React.ReactNode } & Record<string, unknown>) =>
      createElement(tag, props, children);
  return { default: host("svg"), Svg: host("svg"), Path: host("path"), Rect: host("rect") };
});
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
const userId = "11111111-1111-4111-8111-111111111111";
function makeBridge(directory: NonNullable<AccountBridge["directory"]>): AccountBridge {
  return { request: vi.fn(), directory };
}

test.each([320, 1024])(
  "a joining computer appears without pressing Refresh at %ipx",
  async (width) => {
    await page.viewport(width, 900);
    fixture.mode = "dark";
    const container = document.createElement("div");
    Object.assign(container.style, { padding: "16px", background: "#151a19" });
    document.body.append(container);
    const root = createRoot(container);
    const available: HostDirectoryStatus = {
      phase: "available",
      userId,
      code: null,
      entries: [
        {
          offer: {
            serverId: "new-computer",
            hostname: "New Office Computer",
            platform: "windows",
            daemonPublicKeyB64: "A".repeat(43) + "=",
            relayEndpoint: "relay.example.test:443",
            relayUseTls: true,
          },
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        },
      ],
    };
    const directory = vi
      .fn<NonNullable<AccountBridge["directory"]>>(async () => available)
      .mockResolvedValueOnce({ ...available, entries: [] });
    const onPair = vi.fn();
    try {
      await act(async () =>
        root.render(
          <AccountDiscoverySection
            bridge={makeBridge(directory)}
            accountIdentity={userId}
            onPair={onPair}
            selectedHostIds={new Set()}
            onToggleHost={vi.fn()}
          />,
        ),
      );
      expect(container.textContent).not.toContain("New Office Computer");
      await expect
        .poll(() => container.textContent, { timeout: 3500 })
        .toContain("New Office Computer");
      expect(onPair).not.toHaveBeenCalled();
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/discovery-joining-${width}.png`,
        element: container,
      });
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);
test.each([320, 1024])(
  "account discovery status, changed keys and failures fit %ipx",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1000);
    document.body.style.margin = "0";
    const container = document.createElement("div");
    Object.assign(container.style, {
      width: `${width}px`,
      boxSizing: "border-box",
      padding: "16px",
    });
    document.body.append(container);
    const root = createRoot(container);
    const directory = vi.fn<NonNullable<AccountBridge["directory"]>>(
      async () =>
        ({
          phase: "available",
          userId,
          code: null,
          entries: ["saved-computer", "long-computer-" + "a".repeat(186)].map(
            (serverId, index) => ({
              offer: {
                serverId,
                daemonPublicKeyB64: "A".repeat(43) + "=",
                relayEndpoint: "relay.example.test:443",
                relayUseTls: true,
                platform: (["macos", "linux"] as const)[index],
              },
              expiresAt: new Date(Date.now() + 90000).toISOString(),
            }),
          ),
        }) satisfies HostDirectoryStatus,
    );
    const bridge = makeBridge(directory);
    function verifyLayout() {
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      const bounds = container.getBoundingClientRect();
      for (const button of container.querySelectorAll<HTMLElement>(
        '[role="button"], [role="checkbox"]',
      )) {
        const rect = button.getBoundingClientRect();
        expect(rect.height).toBeGreaterThanOrEqual(32);
        expect(rect.left).toBeGreaterThanOrEqual(bounds.left);
        expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
        expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth + 1);
      }
    }
    function verifyPlatformMarks() {
      const marks = [...container.querySelectorAll("svg path")].map((path) =>
        path.getAttribute("d"),
      );
      expect(marks.some((d) => d?.startsWith("M12.152"))).toBe(true);
      expect(marks.some((d) => d?.startsWith("M12.504"))).toBe(true);
    }
    try {
      for (const mode of ["dark", "light"]) {
        fixture.mode = mode;
        container.style.backgroundColor = mode === "dark" ? "#151a19" : "#ffffff";
        await act(async () =>
          root.render(
            <AccountDiscoverySection key={mode} bridge={bridge} accountIdentity={userId} />,
          ),
        );
        expect(container.textContent).toContain("Key changed");
        expect(container.textContent).toContain("Pair a computer from Devices to use it.");
        expect(container.textContent).not.toMatch(/Connected|Ready/);
        verifyLayout();
        verifyPlatformMarks();
        await page.screenshot({
          path: `../../../../.vitest-screenshots/discovery-${mode}-${width}.png`,
          element: container,
        });
        directory.mockRejectedValueOnce(new Error("private service response"));
        const refresh = container.querySelector<HTMLElement>('[aria-label="Refresh computers"]')!;
        await act(async () => refresh.click());
        expect(container.textContent).toContain("Account discovery is unavailable");
        expect(container.textContent).not.toContain("private service response");
        verifyLayout();

        await act(async () =>
          root.render(
            <AccountDiscoverySection
              key={`${mode}-selectable`}
              bridge={bridge}
              accountIdentity={userId}
              selectedHostIds={new Set(["long-computer-" + "a".repeat(186)])}
              onToggleHost={vi.fn()}
            />,
          ),
        );
        expect(container.textContent).toContain("Select Computers To Pair With");
        expect(container.textContent).not.toContain(
          "Select the computers to pair to automatically.",
        );
        verifyLayout();
        await page.screenshot({
          path: `../../../../.vitest-screenshots/discovery-selection-${mode}-${width}.png`,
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
