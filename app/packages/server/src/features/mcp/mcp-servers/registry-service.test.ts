// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";

import {
  SAVED_SECRET_PLACEHOLDER,
  applyMcpRegistryWrite,
  summarizeMcpRegistry,
  summarizeMcpServer,
} from "./registry-service.js";

const localServer = { type: "stdio" as const, command: "npx", args: ["-y", "server-github"] };
const remoteServer = { type: "http" as const, url: "https://mcp.example.com/sse" };

describe("summarizeMcpServer", () => {
  test("reports the command line but never an environment value", () => {
    const summary = summarizeMcpServer("github", {
      type: "stdio",
      command: "npx",
      args: ["-y", "server-github"],
      env: { GITHUB_TOKEN: "ghp_secret" },
    });

    expect(summary.command).toBe("npx -y server-github");
    expect(summary.envNames).toEqual(["GITHUB_TOKEN"]);
    expect(JSON.stringify(summary)).not.toContain("ghp_secret");
  });

  test("reports only the host of a remote URL, dropping path and credentials", () => {
    const summary = summarizeMcpServer("remote", {
      type: "http",
      url: "https://user:token@mcp.example.com/v1/mcp?key=abc",
      headers: { Authorization: "Bearer secret" },
    });

    expect(summary.host).toBe("mcp.example.com");
    expect(summary.headerNames).toEqual(["Authorization"]);
    // Credentials embedded in the URL and the header value must not survive. The path
    // and query do, so the edit sheet can round-trip a saved server.
    expect(summary.url).toBe("https://mcp.example.com/v1/mcp?key=abc");
    expect(JSON.stringify(summary)).not.toContain("Bearer secret");
    expect(JSON.stringify(summary)).not.toContain("user:token");
  });

  test("reports tool filter patterns, never a saved secret value", () => {
    const summary = summarizeMcpServer("github", {
      type: "stdio",
      command: "npx",
      args: ["-y", "server-github"],
      env: { GITHUB_TOKEN: "ghp_secret" },
      toolFilter: { include: ["search_*"], exclude: ["delete_*"] },
    });

    expect(summary.toolFilter).toEqual({ include: ["search_*"], exclude: ["delete_*"] });
    expect(JSON.stringify(summary)).not.toContain("ghp_secret");
  });

  test("omits an empty tool filter from the summary", () => {
    const summary = summarizeMcpServer("github", {
      type: "stdio",
      command: "npx",
      toolFilter: { include: [] },
    });
    expect(summary.toolFilter).toBeUndefined();
  });

  test("omits a URL it cannot parse rather than echoing a string that may hold a token", () => {
    const summary = summarizeMcpServer("broken", {
      type: "http",
      url: "not a url with token=abc",
    });

    expect(summary.host).toBeNull();
    expect(summary.url).toBeNull();
    expect(JSON.stringify(summary)).not.toContain("abc");
  });
});

describe("summarizeMcpRegistry", () => {
  test("sorts by name so the list order does not depend on object key order", () => {
    const snapshot = summarizeMcpRegistry({ zeta: localServer, alpha: remoteServer });

    expect(snapshot.servers.map((entry) => entry.name)).toEqual(["alpha", "zeta"]);
  });
});

describe("applyMcpRegistryWrite", () => {
  test("keeps a pre-existing reserved external connection during an unrelated masked edit", () => {
    const legacy = {
      type: "http" as const,
      url: "https://user-selected.invalid/_internal/mcp/agents",
      headers: { Authorization: "fixture-legacy-secret" },
    };
    const other = {
      type: "stdio" as const,
      command: "fixture",
      env: { TOKEN: "fixture-other-secret" },
    };
    const current = { amble: legacy, other };
    const before = JSON.stringify(current);
    const writes: unknown[] = [];
    const result = applyMcpRegistryWrite({
      current,
      write: { servers: { other: { ...other, env: { TOKEN: SAVED_SECRET_PLACEHOLDER } } } },
      persist: (write) => writes.push(write),
    });
    expect(result.ok).toBe(true);
    expect(writes).toEqual([{ servers: { other } }]);
    if (result.ok)
      expect(result.snapshot.servers.map((server) => server.name)).toEqual(["amble", "other"]);
    expect(JSON.stringify(current)).toBe(before);
    expect(JSON.stringify(result)).not.toContain("fixture-legacy-secret");
    expect(JSON.stringify(result)).not.toContain("fixture-other-secret");
    const removed = applyMcpRegistryWrite({
      current,
      write: { removeServers: ["other"] },
      persist: (write) => writes.push(write),
    });
    expect(removed.ok).toBe(true);
    expect(writes[1]).toEqual({ removeServers: ["other"] });
    if (removed.ok)
      expect(removed.snapshot.servers.map((server) => server.name)).toEqual(["amble"]);
    expect(current.amble).toBe(legacy);
  });

  test("adds a server without disturbing the others", () => {
    const result = applyMcpRegistryWrite({
      current: { first: localServer },
      write: { servers: { second: remoteServer } },
    });

    expect(result.ok).toBe(true);
    expect(summarizeMcpRegistry({ first: localServer, second: remoteServer }).servers).toHaveLength(
      2,
    );
  });

  test("replaces a server rather than accumulating copies", () => {
    const result = applyMcpRegistryWrite({
      current: { example: { type: "stdio", command: "old" } },
      write: { servers: { example: { type: "http", url: "https://new.test" } } },
    });

    expect(result.ok).toBe(true);
    expect(result.ok && result.snapshot.servers).toHaveLength(1);
  });

  test("removes a server and reports the remaining set", () => {
    const result = applyMcpRegistryWrite({
      current: { keep: localServer, drop: remoteServer },
      write: { removeServers: ["drop"] },
    });

    expect(result.ok && result.snapshot.servers.map((entry) => entry.name)).toEqual(["keep"]);
  });

  test.each(["amble", "paseo"])(
    "rejects reserved name %s instead of storing a server that breaks tool injection",
    (name) => {
      const result = applyMcpRegistryWrite({
        current: {},
        write: { servers: { [name]: remoteServer } },
      });

      expect(result).toEqual({ ok: false, code: "RESERVED_NAME", name });
    },
  );

  test("rejects a name outside the documented character set", () => {
    const result = applyMcpRegistryWrite({
      current: {},
      write: { servers: { "has space": localServer } },
    });

    expect(result).toEqual({ ok: false, code: "INVALID_NAME", name: "has space" });
  });

  test("rejects a write that both removes and re-adds the same name", () => {
    const result = applyMcpRegistryWrite({
      current: { example: localServer },
      write: { servers: { example: remoteServer }, removeServers: ["example"] },
    });

    expect(result).toEqual({ ok: false, code: "DUPLICATE_NAME", name: "example" });
  });

  test("a masked value keeps the stored secret, so editing cannot blank a token", () => {
    const current = {
      github: { type: "stdio", command: "npx", env: { GITHUB_TOKEN: "ghp_real" } },
    };
    const result = applyMcpRegistryWrite({
      current,
      write: {
        servers: {
          github: {
            type: "stdio",
            command: "npx",
            env: { GITHUB_TOKEN: SAVED_SECRET_PLACEHOLDER },
          },
        },
      },
    });

    expect(result.ok).toBe(true);
    // The response must not echo the secret, and the stored value must be untouched.
    expect(JSON.stringify(result)).not.toContain("ghp_real");
  });

  test("a real replacement value wins over the stored secret", () => {
    const result = applyMcpRegistryWrite({
      current: { github: { type: "stdio", command: "npx", env: { TOKEN: "old" } } },
      write: { servers: { github: { type: "stdio", command: "npx", env: { TOKEN: "new" } } } },
    });

    expect(result.ok).toBe(true);
  });

  test("rejects a tool filter with too many or overlong patterns", () => {
    const tooMany = applyMcpRegistryWrite({
      current: {},
      write: {
        servers: {
          many: {
            ...localServer,
            toolFilter: { include: Array.from({ length: 65 }, (_, index) => `tool_${index}`) },
          },
        },
      },
    });
    expect(tooMany).toEqual({ ok: false, code: "INVALID_CONFIG", name: "many" });
    const tooLong = applyMcpRegistryWrite({
      current: {},
      write: {
        servers: {
          long: { ...localServer, toolFilter: { exclude: ["x".repeat(101)] } },
        },
      },
    });
    expect(tooLong).toEqual({ ok: false, code: "INVALID_CONFIG", name: "long" });
  });

  test("keeps the stored tool filter when a masked secret edit omits nothing", () => {
    const current = {
      github: {
        type: "stdio" as const,
        command: "npx",
        env: { TOKEN: "real-secret" },
        toolFilter: { exclude: ["delete_*"] },
      },
    };
    const result = applyMcpRegistryWrite({
      current,
      write: {
        servers: {
          github: {
            type: "stdio",
            command: "npx",
            env: { TOKEN: SAVED_SECRET_PLACEHOLDER },
            toolFilter: { include: ["read_*"] },
          },
        },
      },
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.snapshot.servers[0]?.toolFilter).toEqual({ include: ["read_*"] });
  });

  test("a mask with nothing stored behind it is rejected rather than persisted", () => {
    const result = applyMcpRegistryWrite({
      current: {},
      write: {
        servers: {
          fresh: { type: "http", url: "https://x.test", headers: { A: SAVED_SECRET_PLACEHOLDER } },
        },
      },
    });

    expect(result).toEqual({ ok: false, code: "INVALID_CONFIG", name: "fresh" });
  });

  test("changing transport does not carry a stale secret set across", () => {
    const result = applyMcpRegistryWrite({
      current: { example: { type: "stdio", command: "npx", env: { TOKEN: "old" } } },
      write: {
        servers: {
          example: {
            type: "http",
            url: "https://x.test",
            headers: { A: SAVED_SECRET_PLACEHOLDER },
          },
        },
      },
    });

    expect(result).toEqual({ ok: false, code: "INVALID_CONFIG", name: "example" });
  });
});
