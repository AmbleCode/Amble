import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { fetchInfiniteQueryOptions } from "./query";

describe("paginated fetch policy", () => {
  it("overrides replica defaults so reopening history revalidates without previous-host rows", () => {
    const client = new QueryClient({
      defaultOptions: {
        queries: { staleTime: Infinity, refetchOnMount: false, refetchOnReconnect: false },
      },
    });
    const options = client.defaultQueryOptions(
      fetchInfiniteQueryOptions({
        queryKey: ["archived", "host-a"],
        queryFn: async () => ({ entries: [] }),
        initialPageParam: null,
        getNextPageParam: () => null,
        staleTimeMs: 0,
      }),
    );
    expect(options.staleTime).toBe(0);
    expect(options.refetchOnMount).toBe("always");
    expect(options.refetchOnReconnect).toBe(true);
    expect(options.placeholderData).toBeUndefined();
    expect(options.meta?.serverDataPolicy).toEqual({ class: "fetch", dataShape: "list" });
    client.clear();
  });

  it("rejects unbounded stale times", () => {
    expect(() =>
      fetchInfiniteQueryOptions({
        queryKey: ["archived"],
        initialPageParam: null,
        getNextPageParam: () => null,
        staleTimeMs: Infinity,
      }),
    ).toThrow("Fetch queries must declare a finite staleTimeMs.");
  });
});
