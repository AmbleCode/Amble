// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useCheckoutCommitsQuery } from "@/git/use-commits-query";

const fixture = vi.hoisted(() => ({
  supported: true,
  read: vi.fn(async () => ({ baseRef: "main", commits: [] })),
  options: undefined as
    | undefined
    | { enabled: boolean; queryKey: readonly unknown[]; queryFn: () => Promise<unknown> },
}));
vi.mock("@/components/retained-panel", () => ({ useRetainedPanelActive: () => true }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => ({ listCheckoutCommits: fixture.read }),
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (value: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          serverInfo: {
            features: {
              commitsList: true,
              commitBaseClassification: true,
              checkoutComparisonBase: fixture.supported,
            },
          },
        },
      },
    }),
}));
vi.mock("@/data/query", () => ({
  useFetchQuery: (options: typeof fixture.options) => {
    fixture.options = options;
    return { data: undefined, isPlaceholderData: false, error: null };
  },
}));
beforeEach(() => {
  fixture.supported = true;
  fixture.read.mockClear();
  fixture.options = undefined;
});

it("keeps the default commit request and key unchanged", async () => {
  renderHook(() => useCheckoutCommitsQuery({ serverId: "host", cwd: "/repo" }));
  expect(fixture.options?.queryKey).toEqual(["checkoutCommits", "host", "/repo"]);
  await fixture.options!.queryFn();
  expect(fixture.read).toHaveBeenCalledExactlyOnceWith("/repo");
});
it("uses the same canonical read-only base in the commit request and scoped key", async () => {
  const ref = "refs/remotes/upstream/main";
  renderHook(() =>
    useCheckoutCommitsQuery({ serverId: "host", cwd: "/repo", comparisonBaseRef: ref }),
  );
  expect(fixture.options?.queryKey).toEqual([
    "checkoutCommits",
    "host",
    "/repo",
    "comparisonBase",
    ref,
  ]);
  await fixture.options!.queryFn();
  expect(fixture.read).toHaveBeenCalledExactlyOnceWith("/repo", { comparisonBaseRef: ref });
});
it("does not dispatch unsupported override requests or relabel default commits", () => {
  fixture.supported = false;
  const { result } = renderHook(() =>
    useCheckoutCommitsQuery({
      serverId: "host",
      cwd: "/repo",
      comparisonBaseRef: "refs/heads/remembered",
    }),
  );
  expect(fixture.options?.enabled).toBe(false);
  expect(fixture.read).not.toHaveBeenCalled();
  expect(result.current).toEqual({ status: "unsupported" });
});
