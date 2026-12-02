import { expect, test } from "vitest";
import { prepareMcpReference } from "./mcp-review";
import { parsePastedMcpConfig } from "@/features/mcp/mcp-servers/paste";
test.each(["lyre", "paseo"])("refuses the internal server alias %s in reviewed imports", (name) => {
  expect(() =>
    prepareMcpReference(JSON.stringify({ mcpServers: { [name]: { command: "node" } } }), "team"),
  ).toThrow("SETUP_IMPORT_INVALID");
});
test("preserves namespace and transport, explicitly lists excluded credential fields", () => {
  const preview = prepareMcpReference(
    JSON.stringify({
      mcpServers: {
        docs: {
          type: "http",
          url: "https://example.test/mcp",
          headers: { Authorization: "Bearer private" },
        },
        local: {
          command: "node",
          args: ["server.js"],
          env: { KEY: "private" },
        },
      },
    }),
    "team",
  );
  expect(preview.excluded).toEqual(["docs: header values", "local: environment values"]);
  expect(preview.text).not.toContain("private");
  const pasted = parsePastedMcpConfig(preview.text);
  expect(pasted.ok).toBe(true);
  if (!pasted.ok) throw new Error("Expected a reusable paste shape");
  expect(pasted.items.every((item) => item.config && !item.issue)).toBe(true);
  expect(pasted.items.find((item) => item.name === "team-docs")?.config?.type).toBe("http");
});
test.each([
  { url: "https://user:password@example.test/mcp" },
  { url: "https://example.test/mcp?token=private" },
  { command: "node", args: ["--api-key", "private"] },
  { command: "node", args: ["sk-123456789012345678901234"] },
])("refuses credential-bearing URL or arguments %j", (config) => {
  expect(() =>
    prepareMcpReference(JSON.stringify({ mcpServers: { test: config } }), "team"),
  ).toThrow("SETUP_IMPORT_CREDENTIALS_DENIED");
});
test("unknown executable settings cannot masquerade as a reusable MCP component", () => {
  expect(() =>
    prepareMcpReference('{"mcpServers":{"test":{"command":"node","hooks":{}}}}', "team"),
  ).toThrow("SETUP_IMPORT_EXECUTABLE_UNSUPPORTED");
});
