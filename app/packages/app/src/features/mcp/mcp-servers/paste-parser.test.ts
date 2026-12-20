// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";

import { parsePastedMcpConfig, validPasteItems } from "./paste-parser";

describe("parsePastedMcpConfig", () => {
  test("reads a full mcpServers file as written by Claude Desktop and Cursor", () => {
    const result = parsePastedMcpConfig(
      JSON.stringify({
        mcpServers: {
          github: { command: "npx", args: ["-y", "server-github"], env: { TOKEN: "x" } },
        },
      }),
    );

    expect(result).toEqual({
      ok: true,
      items: [
        {
          name: "github",
          config: {
            type: "stdio",
            command: "npx",
            args: ["-y", "server-github"],
            env: { TOKEN: "x" },
          },
          issue: null,
          conflicts: false,
        },
      ],
    });
  });

  test("reads a bare name map with no mcpServers wrapper", () => {
    const result = parsePastedMcpConfig(JSON.stringify({ github: { command: "npx" } }));

    expect(result.ok && result.items[0]?.config).toEqual({ type: "stdio", command: "npx" });
  });

  test("infers http for a url entry that omits type", () => {
    const result = parsePastedMcpConfig(
      JSON.stringify({ remote: { url: "https://mcp.example.com" } }),
    );

    expect(result.ok && result.items[0]?.config).toEqual({
      type: "http",
      url: "https://mcp.example.com",
    });
  });

  test("honours an explicit sse transport", () => {
    const result = parsePastedMcpConfig(
      JSON.stringify({ remote: { type: "sse", url: "https://mcp.example.com" } }),
    );

    expect(result.ok && result.items[0]?.config?.type).toBe("sse");
  });

  test.each(["amble", "lyre", "paseo"])(
    "reports reserved name %s instead of adding a server that breaks tool injection",
    (name) => {
      const result = parsePastedMcpConfig(JSON.stringify({ [name]: { command: "npx" } }));

      expect(result.ok && result.items[0]).toEqual({
        name,
        config: null,
        issue: "nameReserved",
        conflicts: false,
      });
    },
  );

  test("reports a missing command rather than importing a server that cannot start", () => {
    const result = parsePastedMcpConfig(JSON.stringify({ broken: { args: ["-y"] } }));

    expect(result.ok && result.items[0]?.issue).toBe("missingCommand");
  });

  test("reports a missing url for an entry that declares the http transport", () => {
    const result = parsePastedMcpConfig(JSON.stringify({ broken: { type: "http" } }));

    expect(result.ok && result.items[0]?.issue).toBe("missingUrl");
  });

  test("flags a name that already exists so replacing it is a decision", () => {
    const result = parsePastedMcpConfig(JSON.stringify({ github: { command: "npx" } }), {
      existingNames: ["github"],
    });

    expect(result.ok && result.items[0]?.conflicts).toBe(true);
  });

  test("keeps the valid entries when a sibling is invalid", () => {
    const result = parsePastedMcpConfig(
      JSON.stringify({ good: { command: "npx" }, bad: { type: "http" } }),
    );

    expect(result.ok && validPasteItems(result.items).map((item) => item.name)).toEqual(["good"]);
  });

  test("rejects text that is not json", () => {
    expect(parsePastedMcpConfig("not json")).toEqual({ ok: false, issue: "invalidJson" });
  });

  test("rejects an empty textarea", () => {
    expect(parsePastedMcpConfig("   ")).toEqual({ ok: false, issue: "invalidJson" });
  });

  test("rejects a json array, which is not a tool map", () => {
    expect(parsePastedMcpConfig("[1,2]")).toEqual({ ok: false, issue: "notAnObject" });
  });

  test("reports an object with no servers rather than importing nothing silently", () => {
    expect(parsePastedMcpConfig(JSON.stringify({ mcpServers: {} }))).toEqual({
      ok: false,
      issue: "noServers",
    });
  });

  test("preserves a valid tool filter and rejects a malformed one", () => {
    const good = parsePastedMcpConfig(
      JSON.stringify({
        github: { command: "npx", toolFilter: { include: ["search_*"], exclude: ["delete_*"] } },
      }),
    );
    expect(good.ok && good.items[0]?.config).toMatchObject({
      toolFilter: { include: ["search_*"], exclude: ["delete_*"] },
    });
    const bad = parsePastedMcpConfig(
      JSON.stringify({ github: { command: "npx", toolFilter: { include: ["bad pattern"] } } }),
    );
    expect(bad.ok && bad.items[0]?.issue).toBe("unknownShape");
  });

  test("rejects a name the host would not accept", () => {
    const result = parsePastedMcpConfig(JSON.stringify({ "has space": { command: "npx" } }));

    expect(result.ok && result.items[0]?.issue).toBe("unknownShape");
  });
});
