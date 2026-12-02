import { expect, test } from "vitest";
import { openRuntimeInspection } from "./index.js";
const time = "2026-10-08T12:00:00.000Z";
test("projects native evidence without external paths, raw content or credentials", () => {
  const model = openRuntimeInspection("C:\\work\\app", () => time, ["tools", "https://secret"]);
  model.observeThreadResponse(
    {
      instructionSources: [
        "C:\\work\\app\\AGENTS.md",
        "C:\\secret\\customer.md",
        "C:\\work\\app-other\\secret.md",
      ],
      developerInstructions: "credential",
    },
    "root",
  );
  expect(model.snapshot("root")?.instructions).toEqual({
    status: "reported",
    sources: [
      { scope: "project", label: "AGENTS.md" },
      { scope: "external", label: "Outside workspace" },
    ],
  });
  expect(JSON.stringify(model.snapshot("root"))).not.toMatch(
    /secret|customer|credential|app-other/,
  );
  expect(model.snapshot("other")).toBeUndefined();
  expect(model.snapshot("root")?.configuredTools).toEqual(["tools"]);
  model.observeEngine("codex-cli/0.159.2 (C:/private/customer)");
  expect(model.snapshot("root")?.engineVersion).toBe("0.159.2");
  expect(JSON.stringify(model.snapshot("root"))).not.toContain("customer");
  model.observeEngine("unknown/private");
  expect(model.snapshot("root")?.engineVersion).toBeUndefined();
});
test("missing, malformed and oversized manifests are unknown, reported empty is distinct", () => {
  const model = openRuntimeInspection("/app", () => time);
  for (const response of [
    {},
    { instructionSources: [null] },
    { instructionSources: Array(101).fill("/app/AGENTS.md") },
  ]) {
    model.observeThreadResponse(response, "root");
    expect(model.snapshot("root")?.instructions.status).toBe("unknown");
  }
  model.observeThreadResponse({ instructionSources: [] }, "root");
  expect(model.snapshot("root")?.instructions).toEqual({ status: "reported", sources: [] });
});
test("records historical success and failure only from completed native MCP calls", () => {
  const model = openRuntimeInspection("/app", () => time);
  model.observeToolItem(
    { type: "mcpToolCall", id: "pending", server: "tools", status: "inProgress" },
    "root",
  );
  expect(model.snapshot("root")).toBeUndefined();
  model.observeToolItem(
    {
      type: "mcpToolCall",
      id: "success",
      server: "tools",
      status: "completed",
      result: { content: "secret result" },
    },
    "root",
  );
  expect(model.snapshot("root")?.tools).toEqual([
    { name: "tools", outcome: "succeeded", observedAt: time },
  ]);
  model.observeToolItem(
    {
      type: "mcpToolCall",
      id: "failure",
      server: "tools",
      status: "completed",
      result: { isError: true, content: "secret" },
    },
    "root",
  );
  expect(model.snapshot("root")?.tools[0].outcome).toBe("failed");
  model.observeToolItem(
    { type: "mcpToolCall", id: "failure", server: "tools", status: "completed", result: {} },
    "root",
  );
  expect(model.snapshot("root")?.tools[0].outcome).toBe("failed");
  model.observeToolItem(
    {
      type: "mcpToolCall",
      id: "unsafe",
      server: "https://secret",
      status: "failed",
      error: "token",
    },
    "root",
  );
  expect(JSON.stringify(model.snapshot("root"))).not.toMatch(/secret|token|https/);
});
test("new sessions and disposal cannot inherit previous tool observations", () => {
  const model = openRuntimeInspection("/app", () => time);
  model.observeToolItem(
    { type: "mcpToolCall", id: "one", server: "tools", status: "failed" },
    "root",
  );
  const snapshot = model.snapshot("root")!;
  snapshot.tools.length = 0;
  expect(model.snapshot("root")?.tools).toHaveLength(1);
  model.observeThreadResponse({}, "new");
  expect(model.snapshot("root")).toBeUndefined();
  expect(model.snapshot("new")?.tools).toEqual([]);
  model.clear();
  expect(model.snapshot("new")).toBeUndefined();
});
test("caps tool observations and rejects traversal/control characters in source labels", () => {
  const model = openRuntimeInspection("/app", () => time);
  model.observeThreadResponse(
    { instructionSources: ["/app/../private/key", "/app/key\nsecret", "/app/normal.md"] },
    "root",
  );
  for (let i = 0; i < 60; i++)
    model.observeToolItem(
      { type: "mcpToolCall", id: String(i), server: `tools${i}`, status: "failed" },
      "root",
    );
  expect(model.snapshot("root")?.tools).toHaveLength(50);
  expect(JSON.stringify(model.snapshot("root"))).not.toMatch(/private|key|secret/);
});
