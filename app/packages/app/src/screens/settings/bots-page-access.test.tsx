/** @vitest-environment jsdom */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useHostPermissionsCache } from "@/runtime/host-permissions-cache";
import { renderAmbleHostSection } from "@/features/host-presence/host-settings/host-section-content";
import { useSessionStore } from "@/stores/session-store";

const page = vi.hoisted(() => ({ admin: null as boolean | null }));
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
  BotsSettingsPage: (props: { admin: boolean }) => {
    page.admin = props.admin;
    return <div data-testid="bots-settings-page" />;
  },
}));
// The other pages this section router can show are not under test.
vi.mock("@/screens/settings/ai-agents-page", () => ({
  HostAiAgentsPage: () => null,
  aiAgentsTabForHostSection: () => null,
}));
vi.mock("@/screens/settings/amble-host-pages", () => ({}));
vi.mock("@/screens/settings/permissions-page", () => ({}));
vi.mock("@/screens/settings/workspaces-page", () => ({}));
vi.mock("@/screens/settings/experiments-availability", () => ({}));
vi.mock("@/screens/settings/task-groups", () => ({}));
vi.mock("@/screens/settings/explore", () => ({}));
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
  page.admin = null;
  sessions.setState({ sessions: {} });
  useHostPermissionsCache.setState({ entries: {}, clockFloor: undefined });
});
afterEach(cleanup);

test.each([
  ["a Viewer", [] as string[]],
  ["a grant without computer administration", ["workspace.read", "daemon.read"]],
])("the page opens without the computer's admin settings for %s", (_name, permissions) => {
  handshake(permissions);
  const view = render(<>{link()}</>);
  expect(view.queryByTestId("bots-settings-page")).not.toBeNull();
  expect(page.admin).toBe(false);
});

test("admin settings stay closed while the grant is unknown", () => {
  render(<>{link()}</>);
  expect(page.admin).toBe(false);
});

test("the Owner gets the admin settings, and loses them when the grant is lowered", () => {
  handshake(["daemon.manage"]);
  render(<>{link()}</>);
  expect(page.admin).toBe(true);
  act(() => handshake([]));
  expect(page.admin).toBe(false);
});
