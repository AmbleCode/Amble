import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { RetainedPanelActivity } from "@/components/retained-panel";
import type {
  SongComputerRequest,
  SongComputerStatus,
  SongComputerTarget as BotsComputerTarget,
} from "@getpaseo/protocol/song-computer";
import { BotsComputerAutomationPanel } from "./automation-panel";
import { BotsComputerActionCard, botsComputerCardModel } from "./timeline-card";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (text: string) => text }) }));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (
        styles: Record<string, unknown> | ((theme: typeof lightTheme) => Record<string, unknown>),
      ) => (typeof styles === "function" ? styles(lightTheme) : styles),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: typeof lightTheme, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: typeof lightTheme, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(lightTheme, { breakpoint: "md" }),
          ...uniProps?.(lightTheme, { breakpoint: "md" }),
        });
      },
  };
});
const browserId = "11111111-1111-4111-8111-111111111111";
const target: BotsComputerTarget = {
  serverId: "host",
  agentId: "agent",
  dotId: "Researcher",
  workspaceId: "workspace",
};
const makePorts = (
  request: (serverId: string, request: SongComputerRequest) => Promise<SongComputerStatus>,
) => ({ supports: () => true, request });
const snapshot = (enabled = false): SongComputerStatus => ({
  target,
  grant: enabled
    ? { ...target, browserId, revision: 1, bindingRevision: 1, enabled, updatedAt: 1000 }
    : null,
  browserToolsEnabled: true,
  journal: [],
});
test.each([1440, 390])(
  "explicit specialist browser permission, redacted journal and inline result at %ipx",
  async (width) => {
    await page.viewport(width, 1000);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const open = vi.fn();
    const request = vi.fn(
      async (_serverId: string, input: SongComputerRequest): Promise<SongComputerStatus> => {
        if (input.action === "grant")
          return {
            ...snapshot(true),
            journal: Array.from({ length: 40 }, (_, index) => ({
              ...target,
              id: `action-${index}`,
              action: "snapshot",
              actor: "agent",
              status: "succeeded",
              createdAt: index + 1000,
              updatedAt: index + 1000,
            })),
          };
        return snapshot();
      },
    );
    const ports = makePorts(request);
    try {
      await act(async () =>
        root.render(
          <>
            <BotsComputerAutomationPanel target={target} browserId={browserId} ports={ports} />
            <BotsComputerActionCard
              toolName="mcp__lyre__computer_snapshot"
              status="running"
              onOpenComputer={open}
            />
          </>,
        ),
      );
      expect(request).not.toHaveBeenCalled();
      await page
        .getByRole("button", { name: "Refresh browser permission and activity", exact: true })
        .click();
      await expect
        .element(page.getByText("Browser automation not permitted", { exact: true }))
        .toBeVisible();
      await page
        .getByRole("button", { name: "Allow automation of selected tab", exact: true })
        .click();
      expect(request).toHaveBeenLastCalledWith("host", {
        ...target,
        action: "grant",
        browserId,
        expectedRevision: 0,
      });
      await expect
        .element(
          page.getByText("Browser automation permitted for this conversation", { exact: true }),
        )
        .toBeVisible();
      const journal = container.querySelector('[data-testid="song-computer-journal"]')!;
      expect(journal.scrollHeight).toBeGreaterThan(journal.clientHeight);
      journal.scrollTop = journal.scrollHeight;
      expect(journal.scrollTop).toBeGreaterThan(0);
      await page.getByRole("button", { name: "Open computer", exact: true }).click();
      expect(open).toHaveBeenCalledOnce();
      await page.getByRole("button", { name: "Revoke browser automation", exact: true }).click();
      expect(request).toHaveBeenLastCalledWith("host", {
        ...target,
        action: "revoke",
        expectedRevision: 1,
      });
      await expect
        .element(page.getByText("Browser automation not permitted", { exact: true }))
        .toBeVisible();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);
test("hidden retained permission reads cannot grant a reopened target", async () => {
  let resolve!: (value: SongComputerStatus) => void;
  const old = new Promise<SongComputerStatus>((done) => {
    resolve = done;
  });
  const request = vi
    .fn()
    .mockImplementationOnce(() => old)
    .mockImplementation(async () => snapshot());
  const ports = makePorts(request);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = async (active: boolean) =>
    act(async () =>
      root.render(
        <RetainedPanelActivity active={active}>
          <BotsComputerAutomationPanel target={target} browserId={browserId} ports={ports} />
        </RetainedPanelActivity>,
      ),
    );
  try {
    await render(true);
    await page
      .getByRole("button", { name: "Refresh browser permission and activity", exact: true })
      .click();
    await render(false);
    await render(true);
    await act(async () => {
      resolve(snapshot(true));
      await old;
    });
    expect(container.textContent).not.toContain(
      "Browser automation permitted for this conversation",
    );
    await page
      .getByRole("button", { name: "Refresh browser permission and activity", exact: true })
      .click();
    await expect
      .element(page.getByText("Browser automation not permitted", { exact: true }))
      .toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
test("canonical computer-card statuses never claim a result from an unrelated tool", () => {
  expect(botsComputerCardModel("read_file", "completed")).toBeNull();
  expect(botsComputerCardModel("music_browser_click", "canceled")?.state).toBe("Interrupted");
  expect(botsComputerCardModel("music_browser_type", "failed")?.state).toBe("Needs attention");
  expect(botsComputerCardModel("music_browser_snapshot", "running")?.result).toBeNull();
  expect(
    botsComputerCardModel("music_browser_click", "completed", {
      type: "unknown",
      input: {},
      output: { structuredContent: { code: "SONG_COMPUTER_PAUSED" } },
    })?.state,
  ).toBe("Interrupted");
});
test("host-browser source grants through grant_host_browser, revokes by exact revision and explains an unavailable browser", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  let fail = true;
  const request = vi.fn(
    async (_serverId: string, input: SongComputerRequest): Promise<SongComputerStatus> => {
      if (input.action === "grant_host_browser") {
        if (fail) throw new Error("SONG_COMPUTER_HOST_BROWSER_UNAVAILABLE");
        return snapshot(true);
      }
      return input.action === "revoke" ? snapshot() : snapshot();
    },
  );
  try {
    await act(async () =>
      root.render(
        <BotsComputerAutomationPanel
          target={target}
          browserId={null}
          hostBrowser
          ports={makePorts(request)}
        />,
      ),
    );
    await page
      .getByRole("button", { name: "Refresh browser permission and activity", exact: true })
      .click();
    const allow = page.getByRole("button", {
      name: "musicBots.hostBrowserAllow",
      exact: true,
    });
    await allow.click();
    expect(request).toHaveBeenLastCalledWith("host", {
      ...target,
      action: "grant_host_browser",
      expectedRevision: 0,
    });
    // The mocked translator returns keys, so the key proves the specific message was chosen.
    await expect
      .element(page.getByText("musicBots.hostBrowserUnavailable", { exact: false }))
      .toBeVisible();
    fail = false;
    await allow.click();
    await expect
      .element(
        page.getByText("Browser automation permitted for this conversation", { exact: true }),
      )
      .toBeVisible();
    await page.getByRole("button", { name: "Revoke browser automation", exact: true }).click();
    expect(request).toHaveBeenLastCalledWith("host", {
      ...target,
      action: "revoke",
      expectedRevision: 1,
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
