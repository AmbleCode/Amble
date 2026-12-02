import { describe, expect, it } from "vitest";
import {
  createManagerResourceAdmission,
  createManagerResourceDiscovery,
  assertManagerResourceCurrent,
} from "./resources.js";
import { captureManagerAuthority } from "./authority.js";
import type { ProviderSnapshotEntry } from "../../../server/agent/agent-sdk-types.js";

function fixture() {
  const entry: ProviderSnapshotEntry = {
    provider: "claude",
    status: "ready",
    enabled: true,
    modes: [{ id: "normal", label: "Normal" }],
    models: Array.from({ length: 105 }, (_, index) => ({
      provider: "claude",
      id: `model-${index}`,
      label: `Model ${index}`,
      thinkingOptions: [{ id: "high", label: "High" }],
    })),
  };
  let allowed = true;
  const ports = {
    entries: () => [entry],
    maxConcurrentWorkers: () => null,
    allowsModel: () => allowed,
    isRemote: () => false,
  };
  const authority = captureManagerAuthority(
    {
      principal: () => ({
        permissions: ["workspace.read", "workspace.write"],
        developer: { projectIds: ["project"] },
      }),
    },
    { principalId: "device", origin: "user", requestId: "approve" },
  );
  return {
    entry,
    ports,
    authority,
    revokeModel: () => {
      allowed = false;
    },
  };
}

describe("configured Manager resource admission", () => {
  it("selects capable coordinators before bounding discovery without hiding specialist resources", async () => {
    const f = fixture();
    const codex: ProviderSnapshotEntry = {
      ...f.entry,
      provider: "codex",
      models: [{ provider: "codex", id: "configured", label: "Configured" }],
    };
    const discover = createManagerResourceDiscovery({
      ...f.ports,
      entries: () => [f.entry, codex],
    });
    const all = await discover({ kind: "host" }, f.authority);
    expect(all.resources).toHaveLength(100);
    expect(all.resources.some((resource) => resource.provider === "codex")).toBe(false);
    const coordinators = await discover({ kind: "host" }, f.authority, ["codex"]);
    expect(coordinators.resources).toContainEqual({ provider: "codex", model: "configured" });
  });
  it("admits an exact configured override outside the bounded discovery page", async () => {
    const f = fixture();
    const scope = { kind: "host" as const };
    const page = await createManagerResourceDiscovery(f.ports)(scope, f.authority);
    expect(page.resources).toHaveLength(100);
    expect(page.incomplete).toBe(true);
    const selected = {
      provider: "claude",
      model: "model-104",
      modeId: "normal",
      thinkingOptionId: "high",
    };
    expect(page.resources).not.toContainEqual(selected);
    await expect(
      createManagerResourceAdmission(f.ports)(selected, scope, f.authority),
    ).resolves.toBeUndefined();
    f.revokeModel();
    await expect(
      createManagerResourceAdmission(f.ports)(selected, scope, f.authority),
    ).rejects.toThrow("MANAGER_PROVIDER_UNSUPPORTED");
  });
  it.each([{ modeId: "invented" }, { thinkingOptionId: "invented" }, { model: "unknown" }])(
    "refuses an unavailable configured selection %j",
    async (change) => {
      const f = fixture();
      await expect(
        createManagerResourceAdmission(f.ports)(
          { provider: "claude", model: "model-0", ...change },
          { kind: "host" },
          f.authority,
        ),
      ).rejects.toThrow("MANAGER_PROVIDER_UNSUPPORTED");
    },
  );
  it("rechecks current provider availability", async () => {
    const f = fixture();
    f.entry.enabled = false;
    await expect(
      createManagerResourceAdmission(f.ports)(
        { provider: "claude", model: "model-0" },
        { kind: "host" },
        f.authority,
      ),
    ).rejects.toThrow("MANAGER_PROVIDER_UNSUPPORTED");
  });
  it("retains configured-resource denial at a synchronous final fence", async () => {
    const f = fixture();
    const selection = { provider: "claude", model: "model-0" };
    await createManagerResourceAdmission(f.ports)(selection, { kind: "host" }, f.authority);
    f.entry.enabled = false;
    expect(() => assertManagerResourceCurrent(f.ports, selection, f.authority)).toThrow(
      "MANAGER_PROVIDER_UNSUPPORTED",
    );
  });
});
