import { QueryClient } from "@tanstack/react-query";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { describe, expect, it, vi } from "vitest";
import { daemonConfigQueryKey } from "@/data/daemon-config";
import { readHeldProviderIds } from "./held-provider-ids";

vi.mock("@/data/providers-snapshot", () => ({
  fetchProvidersSnapshot: async () => ({ entries: [{ provider: "listed" }] }),
}));

describe("the IDs a host holds", () => {
  it("asks the host rather than trusting what the app cached", async () => {
    const config = { providers: { "added-elsewhere": { extends: "claude" } } };
    const client = { getDaemonConfig: async () => ({ config }) } as unknown as DaemonClient;
    const queryClient = new QueryClient();
    queryClient.setQueryData(daemonConfigQueryKey("host"), { providers: {} });

    const held = await readHeldProviderIds({ client, queryClient, serverId: "host" });

    expect([...held].sort()).toEqual(["added-elsewhere", "listed"]);
    expect(queryClient.getQueryData(daemonConfigQueryKey("host"))).toEqual(config);
  });
});
