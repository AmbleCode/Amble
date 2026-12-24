import { afterEach, expect, test, vi } from "vitest";
import { createToolDiagnosticsService } from "./service.js";
import { diagnosticFixture } from "./fixture.js";
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((close) => close()));
});
async function setup() {
  const fixture = await diagnosticFixture();
  cleanups.push(fixture.close);
  let allowed = true;
  let config = fixture.config;
  const service = createToolDiagnosticsService({
    allowed: () => allowed,
    server: (name) => (name === "saved" ? config : undefined),
  });
  return {
    fixture,
    service,
    revoke() {
      allowed = false;
    },
    edit() {
      config = { ...config, headers: { Authorization: "new-fixture-private" } };
    },
  };
}
test("explicit review has no network; SDK probe discovers names only and selected schema never calls tools", async () => {
  const f = await setup();
  const review = f.service.review("saved");
  expect(f.fixture.methods).toEqual([]);
  await expect(f.service.probe("saved", review.revision, false)).rejects.toMatchObject({
    code: "TOOL_DIAGNOSTICS_UNREVIEWED",
  });
  const report = await f.service.probe("saved", review.revision, true);
  expect(report).toMatchObject({
    status: "reachable",
    toolCount: 1,
    partial: false,
    provenance: "amble-sdk-initialize-tools-list",
  });
  expect(JSON.stringify(report)).not.toContain("inputSchema");
  expect(JSON.stringify(report)).not.toContain("fixture-private");
  const schema = f.service.schema("saved", report.revision, report.probeId!, report.tools[0]!.name);
  expect(JSON.parse(schema.schemaJson)).toMatchObject({
    properties: { count: { type: "number" } },
  });
  expect(f.fixture.methods).not.toContain("tools/call");
  f.service.dispose();
});
test("HTTP authentication failure and transport outage recover without returning raw errors", async () => {
  const f = await setup();
  const review = f.service.review("saved");
  for (const [mode, status] of [
    ["auth", "authentication-failed"],
    ["transport", "transport-failed"],
    ["ok", "reachable"],
  ] as const) {
    f.fixture.mode(mode);
    const result = await f.service.probe("saved", review.revision, true);
    expect(result.status).toBe(status);
    expect(JSON.stringify(result)).not.toContain("DO-NOT-RETURN");
    expect(JSON.stringify(result)).not.toContain("fixture-private");
  }
});

test("a stopped loopback socket reports transport failure rather than unknown or complete empty discovery", async () => {
  const f = await setup();
  const review = f.service.review("saved");
  await f.fixture.close();
  const report = await f.service.probe("saved", review.revision, true);
  expect(report).toMatchObject({
    status: "transport-failed",
    code: "TOOL_DIAGNOSTICS_TRANSPORT",
    partial: true,
    tools: [],
  });
  expect(JSON.stringify(report)).not.toContain("ECONNREFUSED");
});
test.each(["cycle", "pages", "large"] as const)(
  "%s pagination is bounded and explicitly partial",
  async (mode) => {
    const f = await setup();
    f.fixture.mode(mode);
    const report = await f.service.probe("saved", f.service.review("saved").revision, true);
    expect(report.status).toBe("reachable");
    expect(report.partial).toBe(true);
    expect(report.toolCount).toBeGreaterThan(0);
    expect(report.toolCount).toBeLessThanOrEqual(128);
    expect(
      f.fixture.methods.filter((method) => method === "tools/list").length,
    ).toBeLessThanOrEqual(4);
  },
);
test.each(["revoke", "edit", "dispose", "cancel"] as const)(
  "%s before tool list resolves fences outgoing data",
  async (action) => {
    const f = await setup();
    let entered!: () => void;
    let release!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    f.fixture.beforeList(async () => {
      entered();
      await wait;
    });
    const controller = new AbortController();
    const operation = f.service.probe(
      "saved",
      f.service.review("saved").revision,
      true,
      controller.signal,
    );
    const checked = expect(operation).rejects.toMatchObject({
      code: action === "edit" ? "TOOL_DIAGNOSTICS_CHANGED" : "TOOL_DIAGNOSTICS_DENIED",
    });
    await started;
    if (action === "dispose") f.service.dispose();
    else if (action === "cancel") controller.abort();
    else f[action]();
    release();
    await checked;
  },
);
test("denial precedes lookup; stdio/SSE never spawn; fabricated selection and revision fail", async () => {
  const server = vi.fn(() => ({ type: "stdio" as const, command: "never-run" }));
  const denied = createToolDiagnosticsService({ allowed: () => false, server });
  expect(() => denied.review("bad name")).toThrow("TOOL_DIAGNOSTICS_DENIED");
  expect(server).not.toHaveBeenCalled();
  const service = createToolDiagnosticsService({ allowed: () => true, server });
  const review = service.review("saved");
  expect(await service.probe("saved", review.revision, true)).toMatchObject({
    status: "unsupported",
    code: "TOOL_DIAGNOSTICS_UNSUPPORTED",
    partial: true,
  });
  await expect(service.probe("saved", "fabricated", true)).rejects.toMatchObject({
    code: "TOOL_DIAGNOSTICS_CHANGED",
  });
});
test("credential edits invalidate cached schemas and secret-reflected names are omitted as partial", async () => {
  const f = await setup();
  f.fixture.mode("echo");
  const reflected = await f.service.probe("saved", f.service.review("saved").revision, true);
  expect(reflected).toMatchObject({ tools: [], partial: true });
  f.fixture.mode("ok");
  const report = await f.service.probe("saved", f.service.review("saved").revision, true);
  f.edit();
  expect(() =>
    f.service.schema("saved", report.revision, report.probeId!, report.tools[0]!.name),
  ).toThrow("TOOL_DIAGNOSTICS_CHANGED");
  expect(f.service.current("saved", report.revision)).toBe(false);
});
test("SDK transport explicitly rejects streaming rather than claiming provider unsupported", async () => {
  const f = await setup();
  f.fixture.mode("sse");
  const report = await f.service.probe("saved", f.service.review("saved").revision, true);
  expect(report).toMatchObject({ status: "unsupported", code: "TOOL_DIAGNOSTICS_UNSUPPORTED" });
});
test("launch config and readiness are distinct from SDK authentication and native discovery", async () => {
  const config = {
    type: "http" as const,
    url: "http://localhost:1/mcp",
    headers: { Authorization: "one" },
  };
  let launch = {
    agentId: "agent",
    provider: "codex",
    active: true,
    known: true,
    supportsMcpServers: true,
    config,
  };
  const service = createToolDiagnosticsService({
    allowed: () => true,
    server: () => config,
    launch: () => launch,
  });
  expect(service.review("saved", "agent").launch).toMatchObject({
    status: "matches",
    authentication: "not-established-by-sdk-probe",
    discovery: "native-discovery-not-reported",
  });
  launch = { ...launch, config: { ...config, headers: { Authorization: "other" } } };
  expect(service.review("saved", "agent").launch?.status).toBe("different");
  expect(JSON.stringify(service.review("saved", "agent"))).not.toContain("Authorization");
});

test("four-operation admission bound prevents a fifth connection", async () => {
  const f = await setup();
  let entered = 0;
  let signalEntered!: () => void;
  let release!: () => void;
  const allEntered = new Promise<void>((resolve) => {
    signalEntered = resolve;
  });
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.fixture.beforeList(async () => {
    if (++entered === 4) signalEntered();
    await held;
  });
  const revision = f.service.review("saved").revision;
  const operations = Array.from({ length: 4 }, () => f.service.probe("saved", revision, true));
  await allEntered;
  await expect(f.service.probe("saved", revision, true)).rejects.toMatchObject({
    code: "TOOL_DIAGNOSTICS_LIMIT",
  });
  release();
  expect((await Promise.all(operations)).every((report) => report.status === "reachable")).toBe(
    true,
  );
});

test("stored/unknown conversation without a loaded runtime is unavailable, never inspected or resumed", () => {
  const service = createToolDiagnosticsService({
    allowed: () => true,
    server: () => ({ type: "http", url: "http://localhost:1/mcp" }),
    launch: () => undefined,
  });
  expect(service.review("saved", "retained").launch).toMatchObject({
    status: "unavailable",
    provider: "not-reported",
    authentication: "not-established-by-sdk-probe",
  });
});

test("total eight-second deadline aborts a held response with no late report", async () => {
  const f = await setup();
  let entered!: () => void;
  let release!: () => void;
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.fixture.beforeList(async () => {
    entered();
    await held;
  });
  vi.useFakeTimers();
  try {
    const operation = f.service.probe("saved", f.service.review("saved").revision, true);
    const checked = expect(operation).rejects.toMatchObject({ code: "TOOL_DIAGNOSTICS_LIMIT" });
    await started;
    await vi.advanceTimersByTimeAsync(8001);
    await checked;
  } finally {
    vi.useRealTimers();
    release();
  }
});
