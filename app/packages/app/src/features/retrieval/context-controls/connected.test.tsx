/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => {
  const agent = (id: string) => ({
    id,
    provider: "codex",
    status: "idle",
    cwd: "/project",
    workspaceId: "workspace",
    pendingPermissions: [],
    labels: {},
  });
  return {
    online: true,
    active: true,
    error: vi.fn(),
    session: {
      agents: new Map([
        ["a", agent("a")],
        ["b", agent("b")],
      ]),
      agentDetails: new Map(),
      agentStreamHead: new Map(),
      agentStreamTail: new Map(),
      pendingPermissions: new Map(),
      serverInfo: { permissions: ["workspace.write"], features: { agentForkContext: true } },
    },
  };
});
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/contexts/toast-context", () => ({ useToast: () => ({ error: fixture.error }) }));
vi.mock("@/components/retained-panel", () => ({ useRetainedPanelActive: () => fixture.active }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeIsConnected: () => fixture.online,
  getHostRuntimeStore: () => ({
    getSnapshot: () => ({ connectionStatus: fixture.online ? "online" : "offline" }),
  }),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: Object.assign(
    (selector: (state: unknown) => unknown) => selector({ sessions: { host: fixture.session } }),
    { getState: () => ({ sessions: { host: fixture.session } }) },
  ),
}));
vi.mock("./panel", () => ({
  ContextControlsPanel: (props: { pending: boolean; onCompact: () => void }) => (
    <button type="button" disabled={props.pending} onClick={props.onCompact}>
      Compact
    </button>
  ),
}));
import { ContextControls } from "./connected";

const commands = [{ name: "compact", kind: "command" }];
afterEach(() => {
  cleanup();
  fixture.online = true;
  fixture.active = true;
  fixture.session.serverInfo.permissions = ["workspace.write"];
  vi.clearAllMocks();
});
it("rendering invokes no operation; compaction suppresses duplicate presses", async () => {
  let resolve!: () => void;
  const compact = vi.fn(
    () =>
      new Promise<void>((done) => {
        resolve = done;
      }),
  );
  const view = render(
    <ContextControls serverId="host" agentId="a" commands={commands} onCompact={compact} />,
  );
  expect(compact).not.toHaveBeenCalled();
  fireEvent.click(view.getByText("Compact"));
  fireEvent.click(view.getByText("Compact"));
  expect(compact).toHaveBeenCalledTimes(1);
  await act(async () => {
    resolve();
  });
});
it("rechecks current access and connection at selection", () => {
  const compact = vi.fn();
  const view = render(
    <ContextControls serverId="host" agentId="a" commands={commands} onCompact={compact} />,
  );
  fixture.session.serverInfo.permissions = [];
  fireEvent.click(view.getByText("Compact"));
  expect(compact).not.toHaveBeenCalled();
  fixture.session.serverInfo.permissions = ["workspace.write"];
  fixture.online = false;
  fireEvent.click(view.getByText("Compact"));
  expect(compact).not.toHaveBeenCalled();
});
it("reports a failure in the same chat and stays quiet after a scope change", async () => {
  let reject!: () => void;
  const compact = vi.fn(
    () =>
      new Promise<void>((_resolve, fail) => {
        reject = () => fail(new Error("fixture"));
      }),
  );
  const view = render(
    <ContextControls serverId="host" agentId="a" commands={commands} onCompact={compact} />,
  );
  await act(async () => {
    fireEvent.click(view.getByText("Compact"));
  });
  await act(async () => {
    reject();
  });
  expect(fixture.error).toHaveBeenCalledTimes(1);

  fixture.error.mockClear();
  let rejectAgain!: () => void;
  const failing = vi.fn(
    () =>
      new Promise<void>((_resolve, fail) => {
        rejectAgain = () => fail(new Error("fixture"));
      }),
  );
  view.rerender(
    <ContextControls serverId="host" agentId="a" commands={commands} onCompact={failing} />,
  );
  await act(async () => {
    fireEvent.click(view.getByText("Compact"));
  });
  view.rerender(
    <ContextControls serverId="host" agentId="b" commands={commands} onCompact={failing} />,
  );
  await act(async () => {
    rejectAgain();
  });
  expect(fixture.error).not.toHaveBeenCalled();
});
