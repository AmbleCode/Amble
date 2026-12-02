import { expect, test, vi } from "vitest";
import { openToolDiagnostics, type ToolDiagnosticsClient } from "./model";
const review = {
  serverName: "saved",
  revision: "revision",
  transport: "http" as const,
  provenance: "saved-host-registry" as const,
};
function fixture() {
  const client: ToolDiagnosticsClient = {
    reviewToolConnection: vi.fn(async () => review),
    testToolConnection: vi.fn<ToolDiagnosticsClient["testToolConnection"]>(async () => ({
      ...review,
      observedAt: new Date().toISOString(),
      probeId: "probe",
      status: "reachable",
      tools: [{ name: "totals" }],
      toolCount: 1,
      partial: false,
      provenance: "amble-sdk-initialize-tools-list",
    })),
    readToolSchema: vi.fn<ToolDiagnosticsClient["readToolSchema"]>(async () => ({
      serverName: "saved",
      probeId: "probe",
      revision: "revision",
      toolName: "totals",
      schemaJson: '{"type":"object"}',
      provenance: "selected-tools-list-schema",
    })),
  };
  return { client, model: openToolDiagnostics(client) };
}
test("selection alone is inert; explicit review then test, schema requires selected discovered name", async () => {
  const f = fixture();
  f.model.select("saved");
  expect(f.client.reviewToolConnection).not.toHaveBeenCalled();
  await f.model.probe();
  expect(f.client.testToolConnection).not.toHaveBeenCalled();
  await f.model.review();
  await f.model.probe();
  expect(f.model.getState().report?.status).toBe("reachable");
  expect(f.client.readToolSchema).not.toHaveBeenCalled();
  await f.model.readSchema("unknown");
  expect(f.client.readToolSchema).not.toHaveBeenCalled();
  await f.model.readSchema("totals");
  expect(f.model.getState().schema?.toolName).toBe("totals");
});

test("restored selections retain their display without restoring results or starting requests", async () => {
  const f = fixture();
  const restored = openToolDiagnostics(f.client, {
    selected: "saved",
    agentId: "conversation",
    agentTitle: "A long conversation title",
  });
  expect(restored.getState()).toMatchObject({
    selected: "saved",
    agentId: "conversation",
    agentTitle: "A long conversation title",
    review: null,
    report: null,
    schema: null,
    pending: false,
  });
  expect(f.client.reviewToolConnection).not.toHaveBeenCalled();
  expect(f.client.testToolConnection).not.toHaveBeenCalled();
  await restored.review();
  expect(f.client.reviewToolConnection).toHaveBeenCalledWith(
    "saved",
    "conversation",
    expect.any(AbortSignal),
  );
  restored.selectAgent();
  expect(restored.getState()).toMatchObject({
    agentId: undefined,
    agentTitle: undefined,
    review: null,
  });
  restored.close();
});
test.each(["select", "selectAgent", "invalidate", "close"] as const)(
  "%s cancels pending request and fences late output",
  async (operation) => {
    const f = fixture();
    let finish!: (value: typeof review) => void;
    let signal: AbortSignal | undefined;
    f.client.reviewToolConnection = vi.fn<ToolDiagnosticsClient["reviewToolConnection"]>(
      (_name, _agent, input) => {
        signal = input;
        return new Promise<typeof review>((resolve) => {
          finish = resolve;
        });
      },
    );
    f.model.select("saved");
    const pending = f.model.review();
    if (operation === "select") f.model.select("other");
    else if (operation === "selectAgent") f.model.selectAgent("other");
    else f.model[operation]();
    expect(signal?.aborted).toBe(true);
    finish(review);
    await pending;
    expect(f.model.getState().review).toBeNull();
  },
);
test("duplicate pending operation is refused and failures expose allowlisted codes only", async () => {
  const f = fixture();
  let reject!: (error: unknown) => void;
  f.client.reviewToolConnection = vi.fn<ToolDiagnosticsClient["reviewToolConnection"]>(
    () =>
      new Promise<typeof review>((_resolve, fail) => {
        reject = fail;
      }),
  );
  f.model.select("saved");
  const pending = f.model.review();
  await f.model.review();
  expect(f.client.reviewToolConnection).toHaveBeenCalledTimes(1);
  reject(new Error("secret-http-raw-body"));
  await pending;
  expect(f.model.getState()).toMatchObject({ pending: false, error: "TOOL_DIAGNOSTICS_UNKNOWN" });
});
