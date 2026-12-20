// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { describe, expect, test } from "vitest";
import {
  buildVisibleCatalog,
  createLazyToolGateway,
  describeTool,
  normalizeToolCatalog,
  normalizeToolDefinition,
  searchTools,
  type ToolDefinition,
} from "./index.js";

function tool(
  name: string,
  description = `Tool ${name}`,
  extra: Partial<ToolDefinition> = {},
): ToolDefinition {
  return { name, description, ...extra };
}

const sampleTools: ToolDefinition[] = [
  tool("browser_navigate", "Open a URL in the browser", {
    server: "browser",
    keywords: ["navigate", "web", "page"],
    alwaysLoad: true,
  }),
  tool("browser_click", "Click an element on the page", {
    server: "browser",
    keywords: ["click", "web"],
  }),
  tool("schedule_create", "Create a scheduled routine", {
    server: "schedules",
    keywords: ["routine", "cron"],
  }),
  tool("messages_send", "Send a message to a channel", {
    server: "messages",
    keywords: ["notify", "channel"],
  }),
];

describe("tool definition normalization", () => {
  test("trims fields, clones schema, dedupes keywords and rejects invalid shapes", () => {
    const normalized = normalizeToolDefinition({
      name: "  my_tool  ",
      description: "  Does work  ",
      server: "  local  ",
      keywords: ["Alpha", "alpha", " beta "],
      inputSchema: { type: "object", properties: { q: { type: "string" } } },
      alwaysLoad: false,
    });
    expect(normalized).toEqual({
      name: "my_tool",
      description: "Does work",
      server: "local",
      keywords: ["Alpha", "beta"],
      inputSchema: { type: "object", properties: { q: { type: "string" } } },
      alwaysLoad: false,
    });

    expect(() => normalizeToolDefinition({ name: "bad name!", description: "x" })).toThrow(
      /Invalid tool definition/,
    );
    expect(() => normalizeToolDefinition({ name: "ok", description: "x", extra: true })).toThrow();
    expect(() => normalizeToolDefinition({ name: "ok", description: "x".repeat(2001) })).toThrow();
  });

  test("rejects duplicate names in a catalog", () => {
    expect(() => normalizeToolCatalog([tool("a"), tool("a", "different")])).toThrow(
      /Duplicate tool name/,
    );
    expect(() => normalizeToolCatalog("not-an-array")).toThrow(/must be an array/);
  });
});

describe("visible catalog building", () => {
  test("keeps pinned tools visible even over budget and reports overBudget", () => {
    const result = buildVisibleCatalog(sampleTools, { budgetChars: 10, maxVisibleTools: 10 });
    expect(result.visible.map((definition) => definition.name)).toEqual(["browser_navigate"]);
    expect(result.deferred.map((definition) => definition.name)).toEqual([
      "browser_click",
      "schedule_create",
      "messages_send",
    ]);
    expect(result.overBudget).toBe(true);
    expect(result.bytes).toBeGreaterThan(10);
  });

  test("fills in input order under budget and maxVisibleTools", () => {
    const all = buildVisibleCatalog(sampleTools, { budgetChars: 100_000, maxVisibleTools: 40 });
    expect(all.visible.map((definition) => definition.name)).toEqual([
      "browser_navigate",
      "browser_click",
      "schedule_create",
      "messages_send",
    ]);
    expect(all.deferred).toEqual([]);
    expect(all.overBudget).toBe(false);

    const firstThree = buildVisibleCatalog(sampleTools, {
      budgetChars: 100_000,
      maxVisibleTools: 3,
    });
    expect(firstThree.visible.map((definition) => definition.name)).toEqual([
      "browser_navigate",
      "browser_click",
      "schedule_create",
    ]);
    expect(firstThree.deferred.map((definition) => definition.name)).toEqual(["messages_send"]);

    const smallBudget = buildVisibleCatalog(
      [tool("one", "short"), tool("two", "short"), tool("three", "short")],
      {
        budgetChars: JSON.stringify(tool("one", "short")).length,
        maxVisibleTools: 40,
      },
    );
    expect(smallBudget.visible.map((definition) => definition.name)).toEqual(["one"]);
    expect(smallBudget.deferred.map((definition) => definition.name)).toEqual(["two", "three"]);

    const namedPinned = buildVisibleCatalog(sampleTools, {
      alwaysLoadNames: ["messages_send"],
      budgetChars: 10,
      maxVisibleTools: 40,
    });
    expect(namedPinned.visible.map((definition) => definition.name)).toEqual([
      "browser_navigate",
      "messages_send",
    ]);
  });

  test("is deterministic regardless of input repetition", () => {
    const first = buildVisibleCatalog(sampleTools, { budgetChars: 100_000, maxVisibleTools: 40 });
    const second = buildVisibleCatalog(sampleTools, { budgetChars: 100_000, maxVisibleTools: 40 });
    expect(second).toEqual(first);
  });
});

describe("tool search and describe", () => {
  test("requires every query token and ranks name matches higher", () => {
    const results = searchTools(sampleTools, "clipboard", { limit: 5 });
    expect(results).toEqual([]);

    const page = searchTools(sampleTools, "web", { limit: 5 });
    expect(page.map((result) => result.name)).toEqual(["browser_click", "browser_navigate"]);

    const navigate = searchTools(sampleTools, "navigate", { limit: 5 });
    expect(navigate[0]).toMatchObject({ name: "browser_navigate", server: "browser" });
    expect(navigate[0]?.score).toBeGreaterThan(0);

    const multi = searchTools(sampleTools, "browser click", { limit: 5 });
    expect(multi.map((result) => result.name)).toEqual(["browser_click"]);

    expect(searchTools(sampleTools, "   ", { limit: 5 })).toEqual([]);
    expect(searchTools(sampleTools, "browser", { limit: 0 })).toEqual([]);
  });

  test("breaks score ties by name and respects the limit", () => {
    const ties = searchTools(
      [tool("zeta", "shared token"), tool("alpha", "shared token"), tool("beta", "shared token")],
      "shared",
      { limit: 2 },
    );
    expect(ties.map((result) => result.name)).toEqual(["alpha", "beta"]);
  });

  test("describe returns an exact clone or null", () => {
    const found = describeTool(sampleTools, "browser_click");
    expect(found).toEqual(sampleTools[1]);
    expect(found).not.toBe(sampleTools[1]);
    expect(describeTool(sampleTools, "browser")).toBeNull();
    expect(describeTool(sampleTools, "browser_click ")).toBeNull();
  });
});

describe("lazy tool gateway", () => {
  test("authorizes every call and returns stable failure codes", async () => {
    const calls: Array<{ name: string; args: unknown }> = [];
    const gateway = createLazyToolGateway({
      tools: sampleTools,
      authorize: (name, args) => {
        calls.push({ name, args });
        return name !== "messages_send";
      },
      invoke: (name, args) => ({ name, args }),
    });

    expect(await gateway.call("missing_tool", {})).toEqual({ ok: false, reason: "UNKNOWN_TOOL" });
    expect(calls).toHaveLength(0);

    expect(await gateway.call("messages_send", { channel: "general" })).toEqual({
      ok: false,
      reason: "DENIED",
    });
    expect(calls).toHaveLength(1);

    expect(await gateway.call("browser_click", "not-an-object")).toEqual({
      ok: false,
      reason: "INVALID_ARGS",
    });
    expect(calls).toHaveLength(1);

    await expect(gateway.call("browser_click", { selector: "#submit" })).resolves.toEqual({
      ok: true,
      result: { name: "browser_click", args: { selector: "#submit" } },
    });
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual({ name: "browser_click", args: { selector: "#submit" } });
  });

  test("fails closed when authorize throws and reports missing executor", async () => {
    const throwing = createLazyToolGateway({
      tools: sampleTools,
      authorize: () => {
        throw new Error("boom");
      },
      invoke: () => "should not run",
    });
    await expect(throwing.call("browser_click", {})).resolves.toEqual({
      ok: false,
      reason: "DENIED",
    });

    const noExecutor = createLazyToolGateway({
      tools: sampleTools,
      authorize: () => true,
    });
    await expect(noExecutor.call("browser_click", {})).resolves.toEqual({
      ok: false,
      reason: "NO_EXECUTOR",
    });
  });

  test("only host catalog definitions are used and mutations cannot leak", async () => {
    const seen: unknown[] = [];
    const gateway = createLazyToolGateway({
      tools: sampleTools,
      authorize: (name, args) => {
        seen.push({ ...args });
        return true;
      },
      invoke: (_name, args) => args,
    });

    await expect(gateway.call("browser_click", { nested: { value: 1 } })).resolves.toEqual({
      ok: true,
      result: { nested: { value: 1 } },
    });
    expect(seen).toEqual([{ nested: { value: 1 } }]);

    expect(gateway.visible({ budgetChars: 100_000 }).visible).toHaveLength(4);
    expect(gateway.search("routine").map((result) => result.name)).toEqual(["schedule_create"]);
    expect(gateway.describe("schedule_create")).toEqual(sampleTools[2]);
    expect(gateway.describe("injected")).toBeNull();
  });
});
