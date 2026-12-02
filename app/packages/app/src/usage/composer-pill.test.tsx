/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { beforeAll, afterEach, expect, it, vi } from "vitest";
import type { ContextWindowMeterProps } from "@/components/context-window-meter";
import type { AppSettings, ComposerIndicatorMode } from "@/hooks/use-settings";
import { i18n } from "@/i18n/i18next";
import { DEFAULT_APP_SETTINGS } from "@/hooks/use-settings/storage";

const fixture = vi.hoisted(() => ({
  mode: "context-and-usage" as ComposerIndicatorMode,
  windows: {} as Record<string, string>,
  update: vi.fn(),
  meter: null as ContextWindowMeterProps | null,
}));
const usageQuery = vi.hoisted(() =>
  vi.fn(() => ({
    kind: "ready",
    reports: [
      {
        sourceId: "codex",
        sourceLabel: "Codex",
        report: {
          status: "available",
          windows: [
            { id: "weekly", label: "Weekly", usedPct: 12 },
            { id: "five_hour", label: "5-hour", usedPct: 93 },
          ],
        },
      },
    ],
  })),
);
vi.mock("./queries", () => ({ useAgentUsageDetails: usageQuery }));
vi.mock("@/hooks/use-settings", () => ({
  useAppSettings: () => ({
    settings: { composerIndicatorMode: fixture.mode, usage: { composerWindows: fixture.windows } },
    updateSettings: fixture.update,
  }),
}));
vi.mock("@/components/context-window-meter", () => ({
  ContextWindowMeter: (props: ContextWindowMeterProps) => {
    fixture.meter = props;
    return <div data-testid="meter-props">{JSON.stringify(props)}</div>;
  },
}));

import { UsageComposerPill } from "./composer-pill";

const contextFixture = { maxTokens: 100, usedTokens: 25 };

beforeAll(async () => {
  await i18n.changeLanguage("en");
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  fixture.windows = {};
  fixture.update.mockReset();
});

for (const mode of ["context-and-usage", "context", "usage"] as const) {
  it(`tracks ${mode} and reads weekly account usage only when displayed`, () => {
    fixture.mode = mode;
    const view = render(
      <UsageComposerPill
        serverId="selected-host"
        agentId="active-agent"
        context={contextFixture}
      />,
    );
    const props = JSON.parse(
      view.getByTestId("meter-props").textContent!,
    ) as ContextWindowMeterProps;
    expect(props.indicatorMode).toBe(mode);
    expect(props.accountUsage?.percentage).toBe(mode === "context" ? null : 12);
    expect(props.usedTokens).toBe(25);
    expect(usageQuery).toHaveBeenCalledWith("selected-host", "active-agent", mode !== "context");
  });
}

it("shows no hosted request counter beside the context meter", () => {
  fixture.mode = "context";
  const view = render(
    <UsageComposerPill serverId="host" agentId="agent" context={contextFixture} />,
  );
  expect(view.queryByTestId("free-ai-requests-remaining")).toBeNull();
  expect(view.getByTestId("meter-props")).toBeTruthy();
});

it("selects a window without changing pins, display, host, other sources or usage-only mode", () => {
  fixture.mode = "context";
  const view = render(
    <UsageComposerPill serverId="host" agentId="agent" context={contextFixture} />,
  );
  fixture.meter?.tracking?.selectWindow("codex", "five_hour");
  const update = fixture.update.mock.calls[0][0] as (current: AppSettings) => Partial<AppSettings>;
  const current: AppSettings = {
    ...DEFAULT_APP_SETTINGS,
    composerIndicatorMode: "context",
    usage: {
      displayAs: "remaining",
      pins: [{ sourceId: "claude", windowId: "weekly" }],
      composerWindows: { claude: "session" },
      serverId: "saved-host",
      cardOrder: [],
      cardVisibility: {},
    },
  };
  expect(update(current)).toEqual({
    composerIndicatorMode: "context-and-usage",
    usage: { ...current.usage, composerWindows: { claude: "session", codex: "five_hour" } },
  });
  expect(update({ ...current, composerIndicatorMode: "usage" }).composerIndicatorMode).toBe(
    "usage",
  );
  fixture.mode = "context-and-usage";
  fixture.windows = { codex: "five_hour" };
  view.rerender(<UsageComposerPill serverId="host" agentId="agent" context={contextFixture} />);
  expect(fixture.meter?.accountUsage?.percentage).toBe(93);
  expect(fixture.meter?.usedTokens).toBe(25);
  fixture.meter?.tracking?.selectContext();
  expect(fixture.update).toHaveBeenLastCalledWith({ composerIndicatorMode: "context" });
});
