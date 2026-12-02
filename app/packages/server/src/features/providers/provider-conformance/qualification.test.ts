import { describe, expect, it } from "vitest";
import { providerInstructionDelivery } from "../provider-instruction-delivery/index.js";
import { instructionTransportEvidence, qualifyProviderCapabilities } from "./index.js";
import { conformanceFixture, providerConformanceFixtureRuntimes } from "./fixtures.js";

describe.each(providerConformanceFixtureRuntimes)(
  "shared %s adapter contract fixtures",
  (provider) => {
    it("separates configured, delivered and exact observed evidence", () => {
      const f = conformanceFixture(provider);
      const configured = {
        ...f.evidence,
        capability: "instructions" as const,
        stage: "configured" as const,
      };
      const report = qualifyProviderCapabilities(
        f.scope,
        f.source,
        f.runtime,
        [f.evidence, configured],
        ["tools"],
      );
      expect(report.find((item) => item.capability === "tools")).toMatchObject({
        observed: "supported",
        configured: "unknown",
        diagnosticAvailable: true,
      });
      expect(report.find((item) => item.capability === "instructions")).toMatchObject({
        configured: "supported",
        delivered: "unknown",
        observed: "unknown",
      });
      expect(report.find((item) => item.capability === "review")).toMatchObject({
        observed: "unknown",
        freshness: "missing",
      });
    });
    it("does not reuse observations after runtime, policy, source, session or project change", () => {
      const f = conformanceFixture(provider);
      const variants = [
        { ...f.evidence, runtime: { ...f.runtime, version: "other-version" } },
        { ...f.evidence, runtime: { ...f.runtime, sessionId: "other-session" } },
        { ...f.evidence, runtime: { ...f.runtime, configurationRevision: "other-config" } },
        { ...f.evidence, source: { ...f.source, revision: "other-source" } },
        { ...f.evidence, source: { ...f.source, policyRevision: "other-policy" } },
        { ...f.evidence, scope: { ...f.scope, projectId: "other-project" } },
      ];
      for (const evidence of variants) {
        const report = qualifyProviderCapabilities(f.scope, f.source, f.runtime, [evidence], []);
        expect(report.find((item) => item.capability === "tools")).toMatchObject({
          observed: "unknown",
          freshness: "stale",
          evidence: [],
        });
      }
    });
    it("missing version or observed timestamp and conflicting facts stay unknown", () => {
      const f = conformanceFixture(provider);
      const unknownRuntime = { ...f.runtime, version: null };
      expect(
        qualifyProviderCapabilities(
          f.scope,
          f.source,
          unknownRuntime,
          [{ ...f.evidence, runtime: unknownRuntime }],
          ["tools"],
        )[2],
      ).toMatchObject({ observed: "unknown", freshness: "unknown", diagnosticAvailable: false });
      expect(
        qualifyProviderCapabilities(
          f.scope,
          f.source,
          f.runtime,
          [{ ...f.evidence, observedAt: null }],
          [],
        )[2]?.observed,
      ).toBe("unknown");
      expect(
        qualifyProviderCapabilities(
          f.scope,
          f.source,
          f.runtime,
          [f.evidence, { ...f.evidence, status: "unsupported" }],
          [],
        )[2]?.observed,
      ).toBe("unknown");
    });
  },
);
it("instruction configuration or plugin delivery never proves consumption or compaction", () => {
  const f = conformanceFixture("copilot");
  for (const channel of [
    "native-custom-instruction-directory",
    "plugin-session-config",
    "unsupported",
  ] as const) {
    const evidence = instructionTransportEvidence(
      f.scope,
      f.source,
      f.runtime,
      providerInstructionDelivery(channel),
    );
    const report = qualifyProviderCapabilities(f.scope, f.source, f.runtime, evidence, []);
    expect(report.find((item) => item.capability === "instructions")?.observed).toBe("unknown");
    expect(report.find((item) => item.capability === "instruction-consumption")?.observed).toBe(
      "unknown",
    );
    expect(report.find((item) => item.capability === "compaction")?.observed).toBe("unknown");
  }
});
