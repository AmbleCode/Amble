import { expect, test, vi } from "vitest";
import { createAgentPublishService } from "./service.js";
import type { AgentPublishAccess, AgentPublishOperations } from "./contracts.js";

const selection = { target: "web", provider: "vercel" } as const;
function fixture(options: { maxPreparations?: number; preparationTtlMs?: number } = {}) {
  let time = 1_000;
  const access: AgentPublishAccess = {
    agentId: "agent",
    workspaceId: "workspace",
    projectId: "project",
    cwd: "/project",
    scopeId: "original-scope",
    authorize: vi.fn(async () => true),
  };
  const operations: AgentPublishOperations = {
    inspect: vi.fn(async () => ({
      readiness: "unknown" as const,
      details: { nested: { value: "original" } },
      limitations: [],
    })),
  };
  const service = createAgentPublishService({ operations, now: () => time, ...options });
  return {
    access,
    operations,
    service,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

test("freezes choices without an approval or executable API; returned mutations cannot alter recovery", async () => {
  const { access, service } = fixture();
  const prepared = await service.prepare(access, { requestId: "r1", selection });
  expect(prepared).toMatchObject({
    executable: false,
    status: "requires-owner-review",
    code: "AGENT_PUBLISH_APPROVAL_UNAVAILABLE",
    selection,
  });
  expect(service).not.toHaveProperty("run");
  expect(service).not.toHaveProperty("approve");
  prepared.inspection.details.nested = "modified";
  expect(
    (await service.get(access, { preparationId: prepared.preparationId })).inspection.details
      .nested,
  ).toEqual({ value: "original" });
});

test("deduplicates concurrent same-request preparations and rejects changed choices", async () => {
  const { access, operations, service } = fixture();
  const [first, second] = await Promise.all([
    service.prepare(access, { requestId: "r1", selection }),
    service.prepare(access, { requestId: "r1", selection }),
  ]);
  expect(first.preparationId).toBe(second.preparationId);
  expect(operations.inspect).toHaveBeenCalledTimes(1);
  await expect(
    service.prepare(access, { requestId: "r1", selection: { target: "web", provider: "netlify" } }),
  ).rejects.toMatchObject({ code: "AGENT_PUBLISH_REQUEST_CONFLICT" });
});

test.each([
  { confirm: true },
  { cwd: "/outside" },
  { allowProjectCode: true },
  { command: "upload" },
])("rejects extra model authority before operations: %j", async (extra) => {
  const { access, operations, service } = fixture();
  await expect(
    service.prepare(access, { requestId: "r1", selection, ...extra }),
  ).rejects.toMatchObject({ code: "AGENT_PUBLISH_INVALID" });
  expect(operations.inspect).not.toHaveBeenCalled();
});

test("denies missing or revoked authority, including revocation while an inspection completes", async () => {
  const { access, operations, service } = fixture();
  await expect(service.inspect(null, {})).rejects.toMatchObject({ code: "AGENT_PUBLISH_DENIED" });
  let allowed = true;
  access.authorize = async () => allowed;
  operations.inspect = async () => {
    allowed = false;
    return { readiness: "ready", details: {}, limitations: [] };
  };
  await expect(service.prepare(access, { requestId: "r1", selection })).rejects.toMatchObject({
    code: "AGENT_PUBLISH_DENIED",
  });
  await expect(service.inspect(access, {})).rejects.toMatchObject({ code: "AGENT_PUBLISH_DENIED" });
});

test.each(["agentId", "workspaceId", "projectId", "cwd", "scopeId"] as const)(
  "isolates recovered preparations by %s",
  async (field) => {
    const { access, service } = fixture();
    const prepared = await service.prepare(access, { requestId: "r1", selection });
    await expect(
      service.get({ ...access, [field]: "other" }, { preparationId: prepared.preparationId }),
    ).rejects.toMatchObject({ code: "AGENT_PUBLISH_PREPARATION_MISSING" });
  },
);

test("expiry and disposal cannot authorize or recover stale preparation data", async () => {
  const { access, service, advance } = fixture({ preparationTtlMs: 10 });
  const prepared = await service.prepare(access, { requestId: "r1", selection });
  advance(10);
  await expect(
    service.get(access, { preparationId: prepared.preparationId }),
  ).rejects.toMatchObject({ code: "AGENT_PUBLISH_PREPARATION_EXPIRED" });
  service.dispose();
  await expect(service.prepare(access, { requestId: "r2", selection })).rejects.toMatchObject({
    code: "AGENT_PUBLISH_UNAVAILABLE",
  });
});

test("bounds retained preparations and response bytes", async () => {
  const { access, operations, service } = fixture({ maxPreparations: 1 });
  await service.prepare(access, { requestId: "r1", selection });
  await expect(service.prepare(access, { requestId: "r2", selection })).rejects.toMatchObject({
    code: "AGENT_PUBLISH_LIMIT",
  });
  operations.inspect = async () => ({
    readiness: "unknown",
    details: { oversized: "x".repeat(128 * 1024) },
    limitations: [],
  });
  await expect(service.inspect(access, {})).rejects.toMatchObject({ code: "AGENT_PUBLISH_LIMIT" });
});

test("cancellation denies a preparation without storing a result", async () => {
  const { access, operations, service } = fixture();
  const controller = new AbortController();
  controller.abort();
  await expect(
    service.prepare(access, { requestId: "r1", selection }, controller.signal),
  ).rejects.toMatchObject({ code: "AGENT_PUBLISH_CANCELLED" });
  expect(operations.inspect).not.toHaveBeenCalled();
});

test("nested authority fields, unavailable destinations and legacy bulk-commit source fail schema validation", async () => {
  const { access, service } = fixture();
  for (const selected of [
    { target: "web", provider: "dokploy" },
    { target: "fastlane", actionId: "ios.pilot", parameters: { confirm: true } },
    { target: "mobile", platform: "ios", source: { choice: "push-uncommitted" } },
    {
      target: "mobile",
      platform: "ios",
      source: { choice: "current-tree" },
      androidRelease: { track: "production", releaseStatus: "completed" },
    },
  ])
    await expect(
      service.prepare(access, { requestId: "invalid", selection: selected }),
    ).rejects.toMatchObject({ code: "AGENT_PUBLISH_INVALID" });
});

test("recovery rechecks live authorization and expiry after the final awaited check", async () => {
  const { access, service, advance } = fixture({ preparationTtlMs: 10 });
  const prepared = await service.prepare(access, { requestId: "r1", selection });
  access.authorize = async () => false;
  await expect(
    service.get(access, { preparationId: prepared.preparationId }),
  ).rejects.toMatchObject({ code: "AGENT_PUBLISH_DENIED" });
  let checks = 0;
  access.authorize = async () => {
    if (++checks === 2) advance(10);
    return true;
  };
  await expect(
    service.get(access, { preparationId: prepared.preparationId }),
  ).rejects.toMatchObject({ code: "AGENT_PUBLISH_PREPARATION_EXPIRED" });
});

test("bounds active inspections without starting a third owner operation", async () => {
  const { access, service, operations } = fixture();
  const releases: Array<() => void> = [];
  operations.inspect = async () => {
    await new Promise<void>((resolve) => releases.push(resolve));
    return { readiness: "unknown", details: {}, limitations: [] };
  };
  const first = service.inspect(access, {});
  const second = service.inspect(access, {});
  await expect(service.inspect(access, {})).rejects.toMatchObject({ code: "AGENT_PUBLISH_BUSY" });
  expect(releases).toHaveLength(2);
  for (const release of releases) release();
  await Promise.all([first, second]);
});
