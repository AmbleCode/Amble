// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCheckoutDiffQuery } from "@/git/use-diff-query";

const fixture = vi.hoisted(() => ({
  supported: true,
  connected: true,
  active: true,
  fetched: false,
  context: { branch: "feature", revision: "a".repeat(64) } as object | undefined,
  route: vi.fn(),
}));
vi.mock("@/git/diff-sharing", () => ({ shareCheckoutDiff: vi.fn() }));
vi.mock("@/components/retained-panel", () => ({ useRetainedPanelActive: () => fixture.active }));
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeIsConnected: () => fixture.connected }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: { serverInfo: { features: { checkoutComparisonBase: fixture.supported } } },
      },
    }),
}));
vi.mock("@/data/push-router", () => ({
  checkoutDiffPushRoute: (route: unknown) => {
    fixture.route(route);
    return {};
  },
}));
vi.mock("@/data/query", () => ({
  useReplicaQuery: () => ({
    isFetchedAfterMount: fixture.fetched,
    data: {
      cwd: "/repo",
      files: [{ path: "selected.ts", hunks: [] }],
      error: null,
      reviewContext: fixture.context,
    },
  }),
}));

const input = {
  serverId: "host",
  cwd: "/repo",
  mode: "base" as const,
  baseRef: "main",
  comparisonBaseRef: "refs/heads/a",
};
beforeEach(() => {
  fixture.supported = true;
  fixture.connected = true;
  fixture.active = true;
  fixture.fetched = false;
  fixture.context = { branch: "feature", revision: "a".repeat(64) };
  fixture.route.mockClear();
});
describe("cached comparison review authority", () => {
  it("retains cached files but withholds context until the current subscription updates", () => {
    const { result, rerender } = renderHook(() => useCheckoutDiffQuery(input));
    expect(result.current.files[0]?.path).toBe("selected.ts");
    expect(result.current.reviewContext).toBeUndefined();
    fixture.fetched = true;
    fixture.context = undefined; // Router clears old authority at registration.
    rerender();
    expect(result.current.reviewContext).toBeUndefined();
    fixture.context = { branch: "feature", revision: "b".repeat(64) };
    rerender();
    expect(result.current.reviewContext).toEqual(fixture.context);
  });
  it("does not confer authority on cached A after B or while reconnecting/hidden", () => {
    const { result, rerender } = renderHook(
      ({ ref }) => useCheckoutDiffQuery({ ...input, comparisonBaseRef: ref }),
      {
        initialProps: { ref: "refs/heads/a" },
      },
    );
    fixture.fetched = true;
    rerender({ ref: "refs/heads/a" });
    expect(result.current.reviewContext).toBeDefined();
    fixture.fetched = false;
    rerender({ ref: "refs/heads/b" });
    rerender({ ref: "refs/heads/a" });
    expect(result.current.reviewContext).toBeUndefined();
    fixture.fetched = true;
    fixture.connected = false;
    rerender({ ref: "refs/heads/a" });
    expect(result.current.reviewContext).toBeUndefined();
    fixture.connected = true;
    fixture.active = false;
    rerender({ ref: "refs/heads/a" });
    expect(result.current.reviewContext).toBeUndefined();
  });
  it("sends zero override fields to old peers and never displays default data under the saved ref", () => {
    fixture.supported = false;
    const { result } = renderHook(() => useCheckoutDiffQuery(input));
    expect(result.current.files).toEqual([]);
    expect(result.current.reviewContext).toBeUndefined();
    expect(fixture.route).toHaveBeenLastCalledWith(
      expect.objectContaining({
        enabled: false,
        compare: { mode: "base", baseRef: "main", ignoreWhitespace: false },
      }),
    );
  });
});
