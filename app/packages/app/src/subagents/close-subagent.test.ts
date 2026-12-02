import { describe, expect, it, vi } from "vitest";
import { requestCloseSubagent, type CloseSubagentSnapshot } from "./close-subagent";

const client = {};
const base: CloseSubagentSnapshot = {
  workspaceKey: "remote:workspace",
  target: { kind: "agent", agentId: "child" },
  tabIds: ["child-tab"],
  client,
  releaseOpenTabLabel: false,
};
function fixture(snapshot: CloseSubagentSnapshot | null = base) {
  let current = snapshot;
  const deps = {
    read: () => current,
    releaseOpenTabLabel: vi.fn(async () => {}),
    closeTabs: vi.fn(),
    reportError: vi.fn(),
  };
  return {
    deps,
    change: (next: CloseSubagentSnapshot | null) => {
      current = next;
    },
  };
}
describe("close subagent conversations", () => {
  it("closes exactly the selected workspace's conversation without releasing a root agent label", async () => {
    const { deps } = fixture();
    await requestCloseSubagent(deps);
    expect(deps.closeTabs).toHaveBeenCalledExactlyOnceWith(base);
    expect(deps.releaseOpenTabLabel).not.toHaveBeenCalled();
  });
  it("releases a managed child's open-tab label before layout dismissal", async () => {
    const { deps } = fixture({ ...base, releaseOpenTabLabel: true });
    await requestCloseSubagent(deps);
    expect(deps.releaseOpenTabLabel).toHaveBeenCalledTimes(1);
    expect(deps.releaseOpenTabLabel.mock.invocationCallOrder[0]).toBeLessThan(
      deps.closeTabs.mock.invocationCallOrder[0],
    );
  });
  it("closes provider-native panes using their full parent/child identity", async () => {
    const input = {
      ...base,
      target: { kind: "provider_subagent" as const, parentAgentId: "parent", subagentId: "child" },
    };
    const { deps } = fixture(input);
    await requestCloseSubagent(deps);
    expect(deps.closeTabs).toHaveBeenCalledExactlyOnceWith(input);
    expect(deps.releaseOpenTabLabel).not.toHaveBeenCalled();
  });
  it.each([null, { ...base, tabIds: [] }])("does nothing without an open pane", async (input) => {
    const { deps } = fixture(input);
    await requestCloseSubagent(deps);
    expect(deps.closeTabs).not.toHaveBeenCalled();
  });
  it.each([
    null,
    { ...base, client: {} },
    { ...base, workspaceKey: "other:workspace" },
    { ...base, target: { kind: "agent" as const, agentId: "other" } },
  ])(
    "retires a close when access, client, workspace or target changes during the label write",
    async (input) => {
      const env = fixture({ ...base, releaseOpenTabLabel: true });
      env.deps.releaseOpenTabLabel.mockImplementation(async () => env.change(input));
      await requestCloseSubagent(env.deps);
      expect(env.deps.closeTabs).not.toHaveBeenCalled();
    },
  );
  it("does not close a new pane opened while the label write was pending", async () => {
    const env = fixture({ ...base, releaseOpenTabLabel: true });
    env.deps.releaseOpenTabLabel.mockImplementation(async () =>
      env.change({ ...base, tabIds: ["child-tab", "new-pane"] }),
    );
    await requestCloseSubagent(env.deps);
    expect(env.deps.closeTabs).toHaveBeenCalledWith(
      expect.objectContaining({ tabIds: ["child-tab"] }),
    );
  });
  it("keeps panes open and reports a failed label write for retry", async () => {
    const { deps } = fixture({ ...base, releaseOpenTabLabel: true });
    const error = new Error("access denied");
    deps.releaseOpenTabLabel.mockRejectedValue(error);
    await requestCloseSubagent(deps);
    expect(deps.closeTabs).not.toHaveBeenCalled();
    expect(deps.reportError).toHaveBeenCalledExactlyOnceWith(error);
  });
});
