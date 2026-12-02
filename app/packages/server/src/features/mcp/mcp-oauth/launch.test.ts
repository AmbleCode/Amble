import { describe, expect, it } from "vitest";
import { withOauthHeaders } from "./launch.js";

const registry = {
  docs: { type: "http" as const, url: "https://mcp.example.com/v1" },
  manual: {
    type: "http" as const,
    url: "https://mcp.example.com/v2",
    headers: { authorization: "Bearer typed-by-owner" },
  },
  local: { type: "stdio" as const, command: "node" },
  stale: { type: "sse" as const, url: "https://mcp.example.com/sse" },
};

describe("withOauthHeaders", () => {
  it("adds a Bearer header to connected remote servers only", async () => {
    const asked: { name: string; url: string }[][] = [];
    const result = await withOauthHeaders(registry, {
      authorizationHeaders: async (servers) => {
        asked.push([...servers]);
        return { docs: "Bearer abc", manual: "Bearer other", local: "Bearer no" };
      },
    });
    // The URL travels with the name so the token source can refuse a re-pointed entry.
    expect(asked).toEqual([
      [
        { name: "docs", url: "https://mcp.example.com/v1" },
        { name: "stale", url: "https://mcp.example.com/sse" },
      ],
    ]);
    expect(result.docs).toEqual({ ...registry.docs, headers: { Authorization: "Bearer abc" } });
    expect(result.manual).toBe(registry.manual);
    expect(result.local).toBe(registry.local);
    expect(result.stale).toBe(registry.stale);
  });

  it("does not mutate the saved registry", async () => {
    await withOauthHeaders(registry, {
      authorizationHeaders: async () => ({ docs: "Bearer abc" }),
    });
    expect("headers" in registry.docs).toBe(false);
  });

  it("returns the same registry when nothing is remote", async () => {
    const local = { local: { type: "stdio" as const, command: "node" } };
    expect(
      await withOauthHeaders(local, {
        authorizationHeaders: async () => {
          throw new Error("must not be asked");
        },
      }),
    ).toBe(local);
  });

  it("reconciles the token store against the registry before attaching headers", async () => {
    const reconciled: unknown[] = [];
    await withOauthHeaders(registry, {
      reconcile: async (servers) => {
        reconciled.push(servers);
        return false;
      },
      authorizationHeaders: async () => ({}),
    });
    expect(reconciled).toEqual([registry]);
  });

  it("asks with the saved URL for each remote server", async () => {
    const asked: { name: string; url: string }[] = [];
    await withOauthHeaders(
      { docs: { type: "http", url: "https://mcp.example.com/other" } },
      {
        authorizationHeaders: async (servers) => {
          asked.push(...servers);
          return {};
        },
      },
    );
    expect(asked).toEqual([{ name: "docs", url: "https://mcp.example.com/other" }]);
  });
});
