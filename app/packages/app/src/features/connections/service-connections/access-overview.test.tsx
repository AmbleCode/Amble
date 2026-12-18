/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { AgentApps } from "@/features/connections/connectors";
import { AccessOverview } from "./access-overview";
import type { AccessStarters } from "./use-access-overview";

const fixture = vi.hoisted(() => ({
  starters: null as AccessStarters | null,
  online: true,
}));

vi.mock("./use-access-overview", () => ({
  useAccessOverview: () => ({
    starters: fixture.starters,
    limitsSenders: true,
    online: fixture.online,
    refresh: () => undefined,
  }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/features/connections/connectors", () => ({
  connectorPermissionKinds: () => [],
  connectorText: (_t: unknown, key: string) => key,
  permissionTextKey: (kind: string) => kind,
}));
vi.mock("@/features/events-and-schedules/event-triggers", () => ({
  describeEventTrigger: () => ({}),
}));
vi.mock("@/features/chat-agents/channel-agent", () => ({
  channelPlatformName: (platform: string) => platform,
}));
vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => false }));
vi.mock("@/components/ui/button", () => ({ Button: () => null }));
vi.mock("@/components/ui/status-badge", () => ({ StatusBadge: () => null }));
vi.mock("@/components/settings", () => ({
  SettingsSection: ({ children }: { children?: React.ReactNode }) => <section>{children}</section>,
  SettingsCard: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  SettingsRow: ({ label }: { label: string }) => <p>{label}</p>,
}));

const EVERYTHING_READ: AccessStarters = {
  triggers: [],
  slack: [],
  chat: [],
  a2a: { enabled: false, peers: [] },
};
const agentApps = (notice: AgentApps["notice"]) => ({ rows: [], notice }) as unknown as AgentApps;
const rows = (container: HTMLElement) =>
  [...container.querySelectorAll("p")].map((row) =>
    row.textContent?.replace("serviceConnections.overview.", ""),
  );

afterEach(() => {
  cleanup();
  fixture.online = true;
});

describe("the access overview", () => {
  test("says nothing is connected or can start an agent once every list was read", () => {
    fixture.starters = EVERYTHING_READ;
    const { container } = render(
      <AccessOverview serverId="s" connections={[]} agentApps={agentApps(null)} />,
    );
    expect(rows(container)).toEqual(["noneConnected", "noStarters", "howTo"]);
  });

  test("claims neither while a list is unread", () => {
    fixture.starters = { ...EVERYTHING_READ, slack: null };
    const { container } = render(
      <AccessOverview serverId="s" connections={null} agentApps={agentApps(null)} />,
    );
    expect(rows(container)).toEqual(["connectedUnread", "unread", "howTo"]);
  });

  test("treats a missing agent app list as unread", () => {
    fixture.starters = null;
    const { container } = render(
      <AccessOverview serverId="s" connections={[]} agentApps={agentApps({ text: "offline" })} />,
    );
    expect(rows(container)).toEqual(["connectedUnread", "loading"]);
  });

  test("shows nothing for a computer that is offline", () => {
    fixture.online = false;
    fixture.starters = null;
    const { container } = render(
      <AccessOverview serverId="s" connections={[]} agentApps={agentApps(null)} />,
    );
    expect(container.textContent).toBe("");
  });
});
