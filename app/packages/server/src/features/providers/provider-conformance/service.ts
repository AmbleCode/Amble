import { sameEvidenceSource, sameRunScope } from "../../verification/run-evidence/index.js";
import type { RunEvidenceScope, RunEvidenceSource } from "../../verification/run-evidence/index.js";
import {
  providerCapabilities,
  ProviderConformanceError,
  type ProviderCapability,
  type ProviderConformancePorts,
  type ProviderConformanceReport,
  type ProviderRuntimeBinding,
  type ProviderRuntimeIdentity,
} from "./contracts.js";
import {
  instructionTransportEvidence,
  qualifyProviderCapabilities,
  sameProviderRuntime,
} from "./qualification.js";

export function createProviderConformanceService(ports: ProviderConformancePorts) {
  let disposed = false;
  const pending = new Set<AbortController>();
  const proofs = new WeakMap<
    ProviderConformanceReport,
    {
      scope: RunEvidenceScope;
      source: RunEvidenceSource;
      runtime: ProviderRuntimeBinding | null;
      identity: ProviderRuntimeIdentity | null;
    }
  >();
  const guard = (scope: RunEvidenceScope, runtime?: ProviderRuntimeBinding | null) => {
    if (disposed || !ports.current(scope) || (runtime && !runtime.current()))
      throw new ProviderConformanceError("PROVIDER_CONFORMANCE_ACCESS_CHANGED");
  };
  const authorize = async (scope: RunEvidenceScope, runtime?: ProviderRuntimeBinding | null) => {
    guard(scope, runtime);
    let allowed: boolean;
    try {
      allowed = await ports.authorize(scope);
    } catch {
      throw new ProviderConformanceError("PROVIDER_CONFORMANCE_AUTHORIZATION_UNAVAILABLE");
    }
    if (!allowed) throw new ProviderConformanceError("PROVIDER_CONFORMANCE_DENIED");
    guard(scope, runtime);
  };
  const readSource = async (scope: RunEvidenceScope) => {
    try {
      return { ...(await ports.source(scope)) };
    } catch {
      throw new ProviderConformanceError("PROVIDER_CONFORMANCE_SOURCE_UNAVAILABLE");
    }
  };
  const readRuntime = async (scope: RunEvidenceScope) => {
    try {
      return await ports.runtime(scope);
    } catch {
      throw new ProviderConformanceError("PROVIDER_CONFORMANCE_RUNTIME_UNAVAILABLE");
    }
  };
  const diagnoseRuntime = async (
    scope: RunEvidenceScope,
    source: RunEvidenceSource,
    runtime: ProviderRuntimeBinding | null,
    diagnostic: { capability: ProviderCapability; expected: ProviderRuntimeIdentity },
  ) => {
    if (
      !runtime ||
      runtime.identity.version === null ||
      !runtime.diagnose ||
      !runtime.diagnostics.includes(diagnostic.capability)
    )
      throw new ProviderConformanceError("PROVIDER_CONFORMANCE_DIAGNOSTIC_UNSUPPORTED");
    if (!sameProviderRuntime(runtime.identity, diagnostic.expected))
      throw new ProviderConformanceError("PROVIDER_CONFORMANCE_RUNTIME_CHANGED");
    const controller = new AbortController();
    if (pending.size >= 4) throw new ProviderConformanceError("PROVIDER_CONFORMANCE_BUSY");
    pending.add(controller);
    try {
      // Current host and loaded-session authority precedes the existing read-only API.
      await authorize(scope, runtime);
      const dispatchSource = await readSource(scope);
      await authorize(scope, runtime);
      if (!sameEvidenceSource(source, dispatchSource))
        throw new ProviderConformanceError("PROVIDER_CONFORMANCE_SOURCE_CHANGED");
      const observed = await runtime.diagnose(
        diagnostic.capability,
        () => guard(scope, runtime),
        controller.signal,
      );
      await authorize(scope, runtime);
      if (observed.length > 32)
        throw new ProviderConformanceError("PROVIDER_CONFORMANCE_LIMIT_EXCEEDED");
      if (
        observed.some(
          (item) =>
            item.capability !== diagnostic.capability || item.origin !== "installed-diagnostic",
        )
      )
        throw new ProviderConformanceError("PROVIDER_CONFORMANCE_DIAGNOSTIC_UNQUALIFIED");
      return observed;
    } catch (error) {
      if (error instanceof ProviderConformanceError) throw error;
      throw new ProviderConformanceError("PROVIDER_CONFORMANCE_DIAGNOSTIC_UNAVAILABLE");
    } finally {
      pending.delete(controller);
    }
  };
  const read = async (
    request: RunEvidenceScope,
    diagnostic?: { capability: ProviderCapability; expected: ProviderRuntimeIdentity },
  ) => {
    const scope = { ...request };
    await authorize(scope);
    const source = await readSource(scope);
    await authorize(scope);
    const runtime = await readRuntime(scope);
    await authorize(scope, runtime);
    let evidence = runtime ? [...runtime.evidence] : [];
    if (runtime?.instructions)
      evidence.push(
        ...instructionTransportEvidence(scope, source, runtime.identity, runtime.instructions),
      );
    if (evidence.length > 128)
      throw new ProviderConformanceError("PROVIDER_CONFORMANCE_LIMIT_EXCEEDED");
    if (diagnostic)
      evidence = [...evidence, ...(await diagnoseRuntime(scope, source, runtime, diagnostic))];
    const finalSource = await readSource(scope);
    await authorize(scope, runtime);
    if (!sameEvidenceSource(source, finalSource))
      throw new ProviderConformanceError("PROVIDER_CONFORMANCE_SOURCE_CHANGED");
    const report: ProviderConformanceReport = {
      version: 1,
      scope,
      source,
      runtime: runtime ? { ...runtime.identity } : null,
      observedAt: (ports.now?.() ?? new Date()).toISOString(),
      capabilities: runtime
        ? qualifyProviderCapabilities(
            scope,
            source,
            runtime.identity,
            evidence,
            runtime.diagnose ? runtime.diagnostics : [],
          )
        : providerCapabilities.map((capability) => ({
            capability,
            configured: "unknown",
            delivered: "unknown",
            observed: "unknown",
            freshness: "missing",
            evidence: [],
            diagnosticAvailable: false,
            blocker: "PROVIDER_CONFORMANCE_ACTIVE_SESSION_REQUIRED",
          })),
      diagnostic: runtime ? null : "PROVIDER_CONFORMANCE_ACTIVE_SESSION_REQUIRED",
    };
    proofs.set(report, {
      scope: { ...scope },
      source: { ...source },
      runtime,
      identity: runtime ? { ...runtime.identity } : null,
    });
    return report;
  };
  const proofFor = (report: ProviderConformanceReport) => {
    const proof = proofs.get(report);
    if (
      !proof ||
      !sameRunScope(report.scope, proof.scope) ||
      !sameEvidenceSource(report.source, proof.source) ||
      Boolean(report.runtime) !== Boolean(proof.identity) ||
      (report.runtime && proof.identity && !sameProviderRuntime(report.runtime, proof.identity))
    )
      throw new ProviderConformanceError("PROVIDER_CONFORMANCE_UNBOUND_RESULT");
    guard(proof.scope, proof.runtime);
    return proof;
  };
  return {
    inspect: (scope: RunEvidenceScope) => read(scope),
    diagnose: (
      scope: RunEvidenceScope,
      capability: ProviderCapability,
      expected: ProviderRuntimeIdentity,
    ) => read(scope, { capability, expected }),
    async assertResponseCurrent(report: ProviderConformanceReport) {
      const proof = proofFor(report);
      await authorize(proof.scope, proof.runtime);
      const [source, runtime] = await Promise.all([
        readSource(proof.scope),
        readRuntime(proof.scope),
      ]);
      await authorize(proof.scope, proof.runtime);
      if (!sameEvidenceSource(source, proof.source))
        throw new ProviderConformanceError("PROVIDER_CONFORMANCE_SOURCE_CHANGED");
      if (
        (proof.runtime?.token ?? null) !== (runtime?.token ?? null) ||
        (proof.identity && runtime && !sameProviderRuntime(proof.identity, runtime.identity))
      )
        throw new ProviderConformanceError("PROVIDER_CONFORMANCE_RUNTIME_CHANGED");
      proofFor(report);
    },
    /** Synchronous runtime/selection/native-read proof; caller retains final source fencing. */
    responseCurrent(report: ProviderConformanceReport) {
      try {
        proofFor(report);
        return true;
      } catch {
        return false;
      }
    },
    dispose() {
      disposed = true;
      for (const controller of pending) controller.abort();
      pending.clear();
    },
  };
}
