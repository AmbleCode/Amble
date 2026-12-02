/** @vitest-environment jsdom */
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceDescriptor } from "@/stores/session-store";

const accept = vi.fn();
const refresh = vi.fn(async () => {});
const lookup = vi.fn();
const suppressed = vi.fn(() => false);

vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ acceptWorkspaceSnapshots: accept, refreshDirectories: refresh }),
}));
vi.mock("@/contexts/session-workspace-upserts", () => ({
  shouldSuppressWorkspaceForLocalArchive: () => suppressed(),
}));
vi.mock("@/screens/workspace/workspace-lookup", () => ({
  lookupWorkspaceById: (...args: unknown[]) => lookup(...args),
}));

import { useMissingWorkspaceLookup } from "./use-missing-workspace-lookup";

const workspace = { id: "ws-1", name: "main" } as WorkspaceDescriptor;
const client = {} as never;

function render(enabled = true) {
  return renderHook(
    (props: { enabled: boolean }) =>
      useMissingWorkspaceLookup({
        serverId: "host",
        workspaceId: "ws-1",
        client,
        enabled: props.enabled,
      }),
    { initialProps: { enabled } },
  );
}

beforeEach(() => {
  accept.mockClear();
  refresh.mockClear();
  lookup.mockReset();
  suppressed.mockReturnValue(false);
});
afterEach(cleanup);

describe("useMissingWorkspaceLookup", () => {
  it("stays idle while the workspace is present or the host is not ready", () => {
    const view = render(false);
    expect(view.result.current.state).toBe("idle");
    expect(lookup).not.toHaveBeenCalled();
  });

  it("shows loading, then seeds a workspace the host has by id (stale snapshot after create)", async () => {
    lookup.mockResolvedValue({ kind: "found", workspace });
    const view = render();
    expect(view.result.current.state).toBe("loading");
    await waitFor(() => expect(accept).toHaveBeenCalledWith("host", [workspace]));
    await waitFor(() => expect(view.result.current.state).toBe("settled"));
  });

  it("settles without seeding when the host has no such workspace", async () => {
    lookup.mockResolvedValue({ kind: "notFound" });
    const view = render();
    await waitFor(() => expect(view.result.current.state).toBe("settled"));
    expect(accept).not.toHaveBeenCalled();
  });

  it("does not resurrect a workspace whose archive is pending locally", async () => {
    suppressed.mockReturnValue(true);
    lookup.mockResolvedValue({ kind: "found", workspace });
    const view = render();
    await waitFor(() => expect(view.result.current.state).toBe("settled"));
    expect(accept).not.toHaveBeenCalled();
  });

  it("settles when an older host cannot answer the lookup, and Retry falls back to the directory refresh", async () => {
    lookup.mockResolvedValue({ kind: "unavailable" });
    const view = render();
    await waitFor(() => expect(view.result.current.state).toBe("settled"));
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => {
      view.result.current.retry();
    });
    await waitFor(() => expect(refresh).toHaveBeenCalledWith("host"));
    await waitFor(() => expect(view.result.current.state).toBe("settled"));
  });

  it("looks up once per workspace, not on every render", async () => {
    lookup.mockResolvedValue({ kind: "notFound" });
    const view = render();
    await waitFor(() => expect(view.result.current.state).toBe("settled"));
    view.rerender({ enabled: true });
    expect(lookup).toHaveBeenCalledTimes(1);
  });
});
