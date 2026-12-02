/** @vitest-environment jsdom */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useHostPermissionsCache } from "@/runtime/host-permissions-cache";
import { renderAmbleHostSection } from "@/features/host-presence/host-settings/host-section-content";
import { useSessionStore } from "@/stores/session-store";

const page = vi.hoisted(() => ({ mounted: 0 }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => undefined,
    removeItem: async () => undefined,
  },
}));
vi.mock("@/stores/session-store", async () => {
  const { create } = await import("zustand");
  return { useSessionStore: create(() => ({ sessions: {} })) };
});
vi.mock("@/features/agent-session/bots/settings-page/index", () => ({
  BotsSettingsPage: () => {
    page.mounted += 1;
    return <div data-testid="bots-settings-page" />;
  },
}));
// The other pages this section router can show are not under test.
vi.mock("@/screens/settings/ai-agents-page", () => ({
  HostAiAgentsPage: () => null,
  aiAgentsTabForHostSection: () => null,
}));
vi.mock("@/screens/settings/amble-host-pages", () => ({}));
vi.mock("@/screens/settings/experiments-availability", () => ({}));
vi.mock("@/screens/settings/task-groups", () => ({}));
vi.mock("@/plugins/gallery", () => ({}));

// The stand-in store above holds only what the permission gate reads.
const sessions = useSessionStore as unknown as {
  setState(state: { sessions: Record<string, unknown> }): void;
};
function handshake(permissions: string[]) {
  sessions.setState({
    sessions: { "host-a": { serverInfo: { serverId: "host-a", permissions } } },
  });
}
const link = () => renderAmbleHostSection({ kind: "host", serverId: "host-a", section: "bots" });

beforeEach(() => {
  page.mounted = 0;
  sessions.setState({ sessions: {} });
  useHostPermissionsCache.setState({ entries: {}, clockFloor: undefined });
});
afterEach(cleanup);

test.each([
  ["a Viewer", [] as string[]],
  ["a grant without computer administration", ["workspace.read", "daemon.read"]],
])("a direct link never mounts the Bots page for %s", (_name, permissions) => {
  handshake(permissions);
  const view = render(<>{link()}</>);
  expect(view.queryByTestId("settings-access-denied")).not.toBeNull();
  expect(view.queryByTestId("bots-settings-page")).toBeNull();
  expect(page.mounted).toBe(0);
});

test("a direct link stays closed while the grant is unknown", () => {
  const view = render(<>{link()}</>);
  expect(view.queryByTestId("settings-access-denied")).not.toBeNull();
  expect(page.mounted).toBe(0);
});

test("the Owner gets the page, and loses it when the grant is lowered", () => {
  handshake(["daemon.manage"]);
  const view = render(<>{link()}</>);
  expect(view.queryByTestId("bots-settings-page")).not.toBeNull();
  act(() => handshake([]));
  expect(view.queryByTestId("bots-settings-page")).toBeNull();
  expect(view.queryByTestId("settings-access-denied")).not.toBeNull();
});
