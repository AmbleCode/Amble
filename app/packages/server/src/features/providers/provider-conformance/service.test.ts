import { describe, expect, it, vi } from "vitest";
import {
  createProviderConformanceService,
  type ProviderConformancePorts,
  type ProviderRuntimeBinding,
} from "./index.js";
import { conformanceFixture } from "./fixtures.js";

function fixture() {
  const f = conformanceFixture("codex");
  let current = true;
  const runtime: ProviderRuntimeBinding = {
    identity: f.runtime,
    token: {},
    current: () => current,
    evidence: [],
    diagnostics: ["tools"],
    diagnose: vi.fn(async () => [{ ...f.evidence, origin: "installed-diagnostic" as const }]),
  };
  const ports: ProviderConformancePorts = {
    authorize: vi.fn(async () => true),
    current: () => current,
    source: vi.fn(async () => ({ ...f.source })),
    runtime: vi.fn(async () => runtime),
  };
  return {
    ...f,
    runtime,
    ports,
    revoke: () => {
      current = false;
    },
    service: createProviderConformanceService(ports),
  };
}
describe("explicit provider diagnostics through installed owners", () => {
  it("keeps the exact original native proof through asynchronous admission and final synchronous egress", async () => {
    const f = fixture();
    let originalCurrent = true;
    f.runtime.current = () => originalCurrent;
    const report = await f.service.diagnose(f.scope, "tools", f.runtime.identity);
    await f.service.assertResponseCurrent(report);
    expect(f.service.responseCurrent(report)).toBe(true);
    f.ports.runtime = async () => ({ ...f.runtime, current: () => true });
    originalCurrent = false;
    expect(f.service.responseCurrent(report)).toBe(false);
    await expect(f.service.assertResponseCurrent(report)).rejects.toThrow(
      "PROVIDER_CONFORMANCE_ACCESS_CHANGED",
    );
    expect(f.service.responseCurrent(structuredClone(report))).toBe(false);
    f.service.dispose();
  });
  it("inspection never runs a diagnostic; explicit supported action uses exact installed identity", async () => {
    const f = fixture();
    const inspected = await f.service.inspect(f.scope);
    expect(f.runtime.diagnose).not.toHaveBeenCalled();
    expect(inspected.capabilities.find((item) => item.capability === "tools")?.observed).toBe(
      "unknown",
    );
    const report = await f.service.diagnose(f.scope, "tools", f.runtime.identity);
    expect(f.runtime.diagnose).toHaveBeenCalledOnce();
    expect(report.capabilities.find((item) => item.capability === "tools")).toMatchObject({
      observed: "supported",
      freshness: "current",
    });
    await f.service.assertResponseCurrent(report);
  });
  it("unsupported installed API and absent loaded session stay unavailable", async () => {
    const f = fixture();
    f.runtime.diagnose = undefined;
    await expect(f.service.diagnose(f.scope, "tools", f.runtime.identity)).rejects.toThrow(
      "PROVIDER_CONFORMANCE_DIAGNOSTIC_UNSUPPORTED",
    );
    f.ports.runtime = async () => null;
    const report = await f.service.inspect(f.scope);
    expect(report.diagnostic).toBe("PROVIDER_CONFORMANCE_ACTIVE_SESSION_REQUIRED");
    expect(
      report.capabilities.every((item) => item.observed === "unknown" && !item.diagnosticAvailable),
    ).toBe(true);
  });
  it("denies before runtime/source lookup and rejects a changed reviewed runtime", async () => {
    const f = fixture();
    f.ports.authorize = async () => false;
    await expect(f.service.inspect(f.scope)).rejects.toThrow("PROVIDER_CONFORMANCE_DENIED");
    expect(f.ports.runtime).not.toHaveBeenCalled();
    expect(f.ports.source).not.toHaveBeenCalled();
    f.ports.authorize = async () => true;
    await expect(
      f.service.diagnose(f.scope, "tools", { ...f.runtime.identity, version: "old" }),
    ).rejects.toThrow("PROVIDER_CONFORMANCE_RUNTIME_CHANGED");
    expect(f.runtime.diagnose).not.toHaveBeenCalled();
  });
  it("revocation during a native diagnostic prevents all outgoing metadata", async () => {
    const f = fixture();
    f.runtime.diagnose = async () => {
      f.revoke();
      return [f.evidence];
    };
    await expect(f.service.diagnose(f.scope, "tools", f.runtime.identity)).rejects.toThrow(
      "PROVIDER_CONFORMANCE_ACCESS_CHANGED",
    );
  });
  it("source and loaded-runtime changes invalidate outgoing proofs", async () => {
    const f = fixture(),
      report = await f.service.inspect(f.scope);
    f.ports.source = async () => ({ ...f.source, revision: "changed" });
    await expect(f.service.assertResponseCurrent(report)).rejects.toThrow(
      "PROVIDER_CONFORMANCE_SOURCE_CHANGED",
    );
    f.ports.source = async () => f.source;
    f.ports.runtime = async () => ({ ...f.runtime, token: {} });
    await expect(f.service.assertResponseCurrent(report)).rejects.toThrow(
      "PROVIDER_CONFORMANCE_RUNTIME_CHANGED",
    );
    await expect(f.service.assertResponseCurrent(structuredClone(report))).rejects.toThrow(
      "PROVIDER_CONFORMANCE_UNBOUND_RESULT",
    );
  });
  it("refuses a changed source before native diagnostic dispatch", async () => {
    const f = fixture();
    let reads = 0;
    f.ports.source = async () => ({
      ...f.source,
      revision: ++reads === 1 ? f.source.revision : "changed",
    });
    await expect(f.service.diagnose(f.scope, "tools", f.runtime.identity)).rejects.toThrow(
      "PROVIDER_CONFORMANCE_SOURCE_CHANGED",
    );
    expect(f.runtime.diagnose).not.toHaveBeenCalled();
  });
  it("does not expose raw native/source errors or accept altered proof metadata", async () => {
    const f = fixture();
    f.runtime.diagnose = async () => {
      throw new Error("secret endpoint and credentials");
    };
    await expect(f.service.diagnose(f.scope, "tools", f.runtime.identity)).rejects.toThrow(
      "PROVIDER_CONFORMANCE_DIAGNOSTIC_UNAVAILABLE",
    );
    const report = await f.service.inspect(f.scope);
    report.scope.projectId = "other";
    await expect(f.service.assertResponseCurrent(report)).rejects.toThrow(
      "PROVIDER_CONFORMANCE_UNBOUND_RESULT",
    );
    f.ports.source = async () => {
      throw new Error("private source path");
    };
    await expect(f.service.inspect(f.scope)).rejects.toThrow(
      "PROVIDER_CONFORMANCE_SOURCE_UNAVAILABLE",
    );
  });
  it("disposal aborts its own pending diagnostic and rejects its late result", async () => {
    const f = fixture();
    let release!: () => void, signal: AbortSignal | undefined;
    const started = new Promise<void>((resolve) => {
      f.runtime.diagnose = async (_capability, _current, nextSignal) => {
        signal = nextSignal;
        resolve();
        await new Promise<void>((done) => {
          release = done;
        });
        return [];
      };
    });
    const result = f.service.diagnose(f.scope, "tools", f.runtime.identity);
    await started;
    f.service.dispose();
    expect(signal?.aborted).toBe(true);
    release();
    await expect(result).rejects.toThrow("PROVIDER_CONFORMANCE_ACCESS_CHANGED");
  });
});
