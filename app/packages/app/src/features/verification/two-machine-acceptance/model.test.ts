import { describe, expect, it } from "vitest";
import ambleVersion from "../../../../amble-version.json";
import {
  DEVELOPER_LENDING_CASES,
  TARGET_VERSION,
  buildTwoMachinePreflight,
  exportRedactedTwoMachineReport,
  recordMachineIdentity,
  recordTwoMachineCheck,
} from "./model";

describe("two-machine preflight", () => {
  it("qualifies the packaged Amble release", () => {
    expect(TARGET_VERSION).toBe(ambleVersion.version);
  });
  it("keeps lending observations manual and old versions blocked without exporting private content", () => {
    const machine = {
      alias: "A" as const,
      online: true,
      version: "0.1.3",
      platform: "macos" as const,
      route: "relay" as const,
      workspaceCount: 1,
      availableProviderCount: 1,
      desktopAdvertised: true,
      remoteModelsAdvertised: true,
    };
    let report = buildTwoMachinePreflight({
      recordedAt: "2026-09-29T12:00:00.000Z",
      machines: [
        machine,
        { ...machine, alias: "B" as const, version: TARGET_VERSION, platform: "windows" as const },
      ],
    });
    expect(report.checks.find((check) => check.id === "version-A")?.status).toBe("blocked");
    for (const [id] of DEVELOPER_LENDING_CASES)
      expect(report.checks.find((check) => check.id === id)?.status).toBe("not-run");
    report = recordTwoMachineCheck(report, {
      id: "lending-granted-A-on-B",
      status: "pass",
      code: "OPERATOR_ATTESTED_PASS",
      recordedAt: "2026-09-29T12:01:00.000Z",
      evidenceRef: "QA-LENDING-1",
      prompt: "private prompt",
      output: "private output",
    } as never);
    const exported = exportRedactedTwoMachineReport(report);
    expect(exported).toContain('"evidenceRef": "QA-LENDING-1"');
    expect(exported).not.toMatch(/private prompt|private output/);
    expect(report.checks.find((check) => check.id === "version-A")?.status).toBe("blocked");
  });
  it("exports bounded opaque correlation and stage without paths, marker answers or credentials", () => {
    const machine = {
      alias: "A" as const,
      hostId: "srv_mac-1",
      online: true,
      version: "0.1.3-test.5",
      platform: "macos" as const,
      route: "directTcp" as const,
      workspaceCount: 1,
      availableProviderCount: 1,
      desktopAdvertised: true,
      remoteModelsAdvertised: true,
    };
    let report = buildTwoMachinePreflight({
      recordedAt: "2026-09-24T01:00:00.000Z",
      machines: [machine, { ...machine, alias: "B", hostId: "srv_win-1", platform: "windows" }],
    });
    report = recordTwoMachineCheck(report, {
      id: "dispatch-A-to-B",
      status: "blocked",
      code: "AGENT_TIMEOUT",
      recordedAt: "2026-09-24T01:01:00.000Z",
      executionHostId: "srv_win-1",
      configuredSourceHostId: "srv_mac-1",
      workspaceId: "wks_disposable-1",
      agentId: "agent-opaque-1",
      runId: "run-opaque-1",
      lastConfirmedStage: "running",
      observedRouteBefore: "directTcp",
      observedRouteAfter: "relay",
      evidenceRef: "evidence-1",
      markerAnswer: "TOP-SECRET",
      cwd: "/private/user/path",
    } as never);
    const exported = exportRedactedTwoMachineReport(report);
    expect(exported).toContain('"executionHostId": "srv_win-1"');
    expect(exported).toContain('"workspaceId": "wks_disposable-1"');
    expect(exported).toContain('"agentId": "agent-opaque-1"');
    expect(exported).toContain('"lastConfirmedStage": "running"');
    expect(exported).toContain('"observedRouteBefore": "directTcp"');
    expect(exported).toContain('"observedRouteAfter": "relay"');
    expect(exported).not.toMatch(/TOP-SECRET|private\/user\/path/);
  });
  it("assigns distinct stable attempt IDs and keeps only safe controller version metadata", () => {
    const machine = {
      alias: "A" as const,
      online: true,
      version: "0.1.3-test.5",
      platform: "macos" as const,
      route: "relay" as const,
      workspaceCount: 1,
      availableProviderCount: 1,
      desktopAdvertised: true,
      remoteModelsAdvertised: true,
    };
    let report = buildTwoMachinePreflight({
      reportId: "123e4567-e89b-42d3-a456-426614174000",
      recordedAt: "2026-09-24T01:00:00.000Z",
      controllerAppVersion: "0.1.3.5",
      machines: [machine, { ...machine, alias: "B", platform: "windows" }],
    });
    for (let index = 0; index < 2; index++)
      report = recordTwoMachineCheck(report, {
        id: "queue-attachment-A-to-B",
        status: "blocked",
        code: "OPERATOR_BLOCKED",
        recordedAt: `2026-09-24T01:0${index}:00.000Z`,
        attemptId: "attempt-untrusted-secret",
        evidenceRef: "QA-QUEUE-1",
      });
    const exported = JSON.parse(exportRedactedTwoMachineReport(report));
    expect(exported.reportId).toBe("123e4567-e89b-42d3-a456-426614174000");
    expect(exported.controllerAppVersion).toBe("0.1.3.5");
    expect(exported.machines.map((entry: { version: string }) => entry.version)).toEqual([
      "0.1.3-test.5",
      "0.1.3-test.5",
    ]);
    const attempts = exported.attempts.filter(
      (entry: { id: string }) => entry.id === "queue-attachment-A-to-B",
    );
    expect(attempts).toHaveLength(2);
    expect(attempts.map((entry: { attemptId: string }) => entry.attemptId)).toEqual([
      "attempt-1",
      "attempt-2",
    ]);
    expect(
      exported.checks.find((entry: { id: string }) => entry.id === "queue-attachment-A-to-B")
        ?.attemptId,
    ).toBe(attempts[1].attemptId);
    expect(JSON.stringify(exported)).not.toContain("untrusted-secret");

    const oldReport = { ...report, controllerAppVersion: undefined, reportId: undefined };
    expect(JSON.parse(exportRedactedTwoMachineReport(oldReport)).controllerAppVersion).toBeNull();
    expect(JSON.parse(exportRedactedTwoMachineReport(oldReport)).reportId).toBeNull();
    const unsafeReport = { ...report, controllerAppVersion: "secret/token" };
    expect(
      JSON.parse(exportRedactedTwoMachineReport(unsafeReport)).controllerAppVersion,
    ).toBeNull();
    expect(
      JSON.parse(exportRedactedTwoMachineReport({ ...report, reportId: "secret/token" })).reportId,
    ).toBeNull();
  });
  it("uses one correlation ID for a run's base and route-specific rows", () => {
    const machine = {
      alias: "A" as const,
      online: true,
      version: "0.1.3.5",
      platform: "macos" as const,
      route: "directTcp" as const,
      workspaceCount: 1,
      availableProviderCount: 1,
      desktopAdvertised: true,
      remoteModelsAdvertised: true,
    };
    let report = buildTwoMachinePreflight({
      recordedAt: "2026-09-24T01:00:00.000Z",
      machines: [machine, { ...machine, alias: "B", platform: "windows" }],
    });
    const update = {
      status: "pass" as const,
      code: "AGENT_RESULT_VERIFIED",
      recordedAt: "2026-09-24T01:01:00.000Z",
      runId: "run-one",
    };
    report = recordTwoMachineCheck(report, { ...update, id: "dispatch-A-to-B-directTcp" });
    report = recordTwoMachineCheck(report, { ...update, id: "dispatch-A-to-B" });
    const exported = JSON.parse(exportRedactedTwoMachineReport(report));
    expect(exported.attempts.map((entry: { attemptId: string }) => entry.attemptId)).toEqual([
      "attempt-1",
      "attempt-1",
    ]);
    expect(
      exported.checks.find((entry: { id: string }) => entry.id === "dispatch-A-to-B")?.attemptId,
    ).toBe("attempt-1");
  });
  it.each([
    [ambleVersion.version, true, "pass"],
    [ambleVersion.version, false, "blocked"],
    [`${ambleVersion.version}-test.1`, true, "blocked"],
    ["0.1.5", true, "blocked"],
    ["0.1.4", true, "blocked"],
    ["0.1.3.5", true, "blocked"],
    ["0.1.3-test.5", true, "blocked"],
    ["0.1.3-test.6", true, "blocked"],
    ["0.1.3", true, "blocked"],
    [null, true, "blocked"],
  ] as const)("checks canonical desktop version %s online=%s", (version, online, expected) => {
    const machine = {
      alias: "A" as const,
      online,
      version,
      platform: "windows" as const,
      route: "directTcp" as const,
      workspaceCount: 1,
      availableProviderCount: 1,
      desktopAdvertised: true,
      remoteModelsAdvertised: true,
    };
    const report = buildTwoMachinePreflight({
      recordedAt: "2026-09-23T00:00:00.000Z",
      machines: [machine, { ...machine, alias: "B", platform: "macos" }],
    });
    expect(report.checks.find((check) => check.id === "version-A")?.status).toBe(expected);
    expect(report.machines[0].version).toBe(version);
  });
  it("requires an online Mac and Windows pair and leaves build identity for operator evidence", () => {
    const machine = {
      alias: "A" as const,
      online: true,
      version: "0.1.3.5",
      platform: "macos" as const,
      route: "directTcp" as const,
      workspaceCount: 1,
      availableProviderCount: 1,
      desktopAdvertised: true,
      remoteModelsAdvertised: true,
    };
    const report = buildTwoMachinePreflight({
      recordedAt: "2026-09-22T00:00:00.000Z",
      machines: [machine, { ...machine, alias: "B", platform: "windows" }],
    });
    expect(report.checks.find((check) => check.id === "macos-windows-pair")?.status).toBe("pass");
    expect(report.checks.find((check) => check.id === "installed-artifact-identity")?.status).toBe(
      "not-run",
    );
    expect(report.checks.find((check) => check.id === "platform-permissions")?.status).toBe(
      "not-run",
    );
  });

  it("does not pass a saved version when its host is offline", () => {
    const machine = {
      alias: "A" as const,
      online: false,
      version: "0.1.3.5",
      platform: "windows" as const,
      route: "unknown" as const,
      workspaceCount: null,
      availableProviderCount: null,
      desktopAdvertised: true,
      remoteModelsAdvertised: true,
    };
    const report = buildTwoMachinePreflight({
      recordedAt: "2026-09-22T00:00:00.000Z",
      machines: [machine, { ...machine, alias: "B" }],
    });
    expect(report.checks.find((check) => check.id === "version-A")?.status).toBe("blocked");
  });

  it("keeps live scenarios unverified and exports no endpoints, paths or raw host fields", () => {
    const report = buildTwoMachinePreflight({
      recordedAt: "2026-09-22T00:00:00.000Z",
      machines: [
        {
          alias: "A",
          online: true,
          version: ambleVersion.version,
          platform: "windows",
          route: "directTcp",
          workspaceCount: 1,
          availableProviderCount: 2,
          desktopAdvertised: true,
          remoteModelsAdvertised: true,
          endpoint: "192.168.1.8:6768",
          cwd: "C:\\private\\repo",
        } as never,
        {
          alias: "B",
          online: true,
          version: "0.1.3",
          platform: "linux",
          route: "relay",
          workspaceCount: 0,
          availableProviderCount: 1,
          desktopAdvertised: false,
          remoteModelsAdvertised: false,
          token: "secret-token",
        } as never,
      ],
    });
    expect(report.checks.find((check) => check.id === "version-A")?.status).toBe("pass");
    expect(report.checks.find((check) => check.id === "version-B")?.status).toBe("blocked");
    expect(report.checks.find((check) => check.id === "desktop-A-to-B")?.status).toBe(
      "not-supported",
    );
    expect(report.checks.find((check) => check.id === "desktop-B-to-A")?.status).toBe("not-run");
    for (const id of [
      "lan-route-owner-A-to-B",
      "lan-route-owner-B-to-A",
      "lan-route-developer-A-to-B",
      "lan-route-developer-B-to-A",
    ]) {
      expect(report.checks.find((check) => check.id === id)).toEqual({
        id,
        status: "not-run",
        code: "LIVE_TEST_REQUIRED",
      });
    }
    const exported = exportRedactedTwoMachineReport(report);
    expect(exported).not.toMatch(/192\.168|private|secret-token/);
    expect(exported).toContain('"route": "relay"');
  });

  it("retains timestamped live outcomes but removes raw evidence and invalid case ids", () => {
    const machine = {
      alias: "A" as const,
      online: true,
      version: "0.1.3.5",
      platform: "macos" as const,
      route: "directTcp" as const,
      workspaceCount: 1,
      availableProviderCount: 1,
      desktopAdvertised: true,
      remoteModelsAdvertised: true,
    };
    let report = buildTwoMachinePreflight({
      recordedAt: "2026-09-22T00:00:00.000Z",
      machines: [machine, { ...machine, alias: "B", platform: "windows" }],
    });
    report = recordTwoMachineCheck(report, {
      id: "dispatch-A-to-B",
      status: "pass",
      code: "AGENT_RESULT_VERIFIED",
      recordedAt: "2026-09-22T00:05:00.000Z",
      evidence: ["AGENT_COMPLETED", "C:\\secret\\project", "token=private"],
    });
    report = recordTwoMachineCheck(report, {
      id: "invented-case",
      status: "pass",
      code: "UNKNOWN",
      recordedAt: "2026-09-22T00:05:00.000Z",
    });
    const exported = exportRedactedTwoMachineReport(report);
    expect(exported).toContain('"code": "AGENT_RESULT_VERIFIED"');
    expect(exported).toContain('"recordedAt": "2026-09-22T00:05:00.000Z"');
    expect(exported).not.toMatch(/secret|private|invented-case/);
  });

  it("exports a configured source and constrained operator evidence reference without implying invocation", () => {
    const machine = {
      alias: "A" as const,
      online: true,
      version: "0.1.3.5",
      platform: "macos" as const,
      route: "relay" as const,
      workspaceCount: 1,
      availableProviderCount: 1,
      desktopAdvertised: true,
      remoteModelsAdvertised: true,
    };
    let report = buildTwoMachinePreflight({
      recordedAt: "2026-09-22T00:00:00Z",
      machines: [machine, { ...machine, alias: "B", platform: "windows" }],
    });
    report = recordTwoMachineCheck(report, {
      id: "remote-model-A-on-B-relay",
      status: "pass",
      code: "AGENT_RESULT_VERIFIED",
      recordedAt: "2026-09-22T00:01:00Z",
      configuredModelSourceMachine: "A",
      configuredSourceProvider: "codex",
      resultKind: "project-file-marker",
      evidence: ["MODEL_SOURCE_BINDING_OBSERVED"],
    });
    report = recordTwoMachineCheck(report, {
      id: "model-source-invocation-A-on-B",
      status: "pass",
      code: "OPERATOR_ATTESTED_PASS",
      recordedAt: "2026-09-22T00:02:00Z",
      evidence: ["OPERATOR_ATTESTED", "raw token"],
      evidenceRef: "QA-AB-20260922",
    });
    const exported = JSON.parse(exportRedactedTwoMachineReport(report));
    expect(
      exported.checks.find((check: { id: string }) => check.id === "remote-model-A-on-B-relay"),
    ).toMatchObject({
      configuredModelSourceMachine: "A",
      configuredSourceProvider: "codex",
      resultKind: "project-file-marker",
    });
    expect(
      exported.checks.find(
        (check: { id: string }) => check.id === "model-source-invocation-A-on-B",
      ),
    ).toMatchObject({ evidenceRef: "QA-AB-20260922", evidence: ["OPERATOR_ATTESTED"] });
    expect(JSON.stringify(exported)).not.toContain("raw token");
  });

  it("omits path-shaped model ids and unsafe evidence references from the redacted export", () => {
    const machine = {
      alias: "A" as const,
      online: true,
      version: "0.1.3.5",
      platform: "macos" as const,
      route: "relay" as const,
      workspaceCount: 1,
      availableProviderCount: 1,
      desktopAdvertised: true,
      remoteModelsAdvertised: true,
    };
    const report = recordTwoMachineCheck(
      buildTwoMachinePreflight({
        recordedAt: "2026-09-22T00:00:00Z",
        machines: [machine, { ...machine, alias: "B", platform: "windows" }],
      }),
      {
        id: "dispatch-A-to-B",
        status: "pass",
        code: "AGENT_RESULT_VERIFIED",
        recordedAt: "2026-09-22T00:01:00Z",
        model: "/Users/name/private-model",
        evidenceRef: "C:/private/logs",
      },
    );
    const exported = exportRedactedTwoMachineReport(report);
    expect(exported).not.toContain("private");
    expect(JSON.parse(exported).attempts[0].model).toBeUndefined();
  });

  it("records only operator-supplied full artifact hashes and known CPU architectures", () => {
    const machine = {
      alias: "A" as const,
      online: true,
      version: "0.1.3.5",
      platform: "macos" as const,
      route: "directTcp" as const,
      workspaceCount: 1,
      availableProviderCount: 1,
      desktopAdvertised: true,
      remoteModelsAdvertised: true,
    };
    const baseline = buildTwoMachinePreflight({
      recordedAt: "2026-09-22T00:00:00Z",
      machines: [machine, { ...machine, alias: "B", platform: "windows" }],
    });
    const invalid = recordMachineIdentity(baseline, "A", {
      architecture: "unknown" as never,
      artifactSha256: "fake-hash",
    });
    expect(invalid.machines[0].architecture).toBeNull();
    expect(invalid.machines[0].artifactSha256).toBeNull();
    const hash = "A".repeat(64);
    const valid = recordMachineIdentity(baseline, "A", {
      architecture: "arm64",
      artifactSha256: hash,
    });
    expect(JSON.parse(exportRedactedTwoMachineReport(valid)).machines[0]).toMatchObject({
      architecture: "arm64",
      artifactSha256: hash.toLowerCase(),
    });
  });

  it("keeps direct TCP and relay task outcomes as separate checks", () => {
    const machine = {
      alias: "A" as const,
      online: true,
      version: "0.1.3.5",
      platform: "macos" as const,
      route: "directTcp" as const,
      workspaceCount: 1,
      availableProviderCount: 1,
      desktopAdvertised: true,
      remoteModelsAdvertised: true,
    };
    const baseline = buildTwoMachinePreflight({
      recordedAt: "2026-09-22T00:00:00Z",
      machines: [machine, { ...machine, alias: "B", platform: "windows" }],
    });
    const direct = recordTwoMachineCheck(baseline, {
      id: "dispatch-A-to-B-directTcp",
      status: "pass",
      code: "AGENT_RESULT_VERIFIED",
      evidence: ["AGENT_COMPLETED"],
      routeScenario: "directTcp",
      recordedAt: "2026-09-22T00:01:00Z",
    });
    const both = recordTwoMachineCheck(direct, {
      id: "dispatch-A-to-B-relay",
      status: "blocked",
      code: "ROUTE_UNVERIFIED",
      evidence: ["HOST_CHANGED"],
      routeScenario: "relay",
      recordedAt: "2026-09-22T00:02:00Z",
    });
    const exported = JSON.parse(exportRedactedTwoMachineReport(both));
    expect(
      exported.checks.find((check: { id: string }) => check.id === "dispatch-A-to-B-directTcp"),
    ).toMatchObject({ status: "pass", routeScenario: "directTcp" });
    expect(
      exported.checks.find((check: { id: string }) => check.id === "dispatch-A-to-B-relay"),
    ).toMatchObject({ status: "blocked", routeScenario: "relay" });
    const repeated = recordTwoMachineCheck(both, {
      id: "dispatch-A-to-B-directTcp",
      status: "pass",
      code: "AGENT_RESULT_VERIFIED",
      evidence: ["AGENT_COMPLETED"],
      routeScenario: "directTcp",
      provider: "codex",
      model: "second-model",
      recordedAt: "2026-09-22T00:03:00Z",
      resultKind: "turn-marker",
    });
    const history = JSON.parse(exportRedactedTwoMachineReport(repeated)).attempts;
    expect(history.map((attempt: { id: string }) => attempt.id)).toEqual([
      "dispatch-A-to-B-directTcp",
      "dispatch-A-to-B-relay",
      "dispatch-A-to-B-directTcp",
    ]);
    expect(history[2].model).toBe("second-model");
    expect(history[2].resultKind).toBe("turn-marker");
  });

  it("omits empty identifier fields instead of exporting empty values", () => {
    const machine = {
      alias: "A" as const,
      online: true,
      version: "0.1.3.5",
      platform: "macos" as const,
      route: "directTcp" as const,
      workspaceCount: 1,
      availableProviderCount: 1,
      desktopAdvertised: true,
      remoteModelsAdvertised: true,
    };
    const baseline = buildTwoMachinePreflight({
      recordedAt: "2026-09-22T00:00:00Z",
      machines: [machine, { ...machine, alias: "B" as const, platform: "windows" as const }],
    });
    // Every caller-supplied identifier-shaped field carries an empty string. An
    // unproven value must leave its key absent, never present-and-blank, so a reader
    // cannot mistake an empty export for an observed-but-empty one.
    // `attemptId` is deliberately excluded: the host owns that correlation id and
    // replaces any caller value, so its behavior is asserted separately below.
    const optionalKeys = [
      "executionMachine",
      "configuredModelSourceMachine",
      "provider",
      "configuredSourceProvider",
      "model",
      "routeScenario",
      "resultKind",
      "evidenceRef",
      "executionHostId",
      "configuredSourceHostId",
      "workspaceId",
      "agentId",
      "runId",
      "lastConfirmedStage",
      "observedRouteBefore",
      "observedRouteAfter",
    ] as const;
    const blanks = Object.fromEntries(optionalKeys.map((key) => [key, ""]));
    const emptied = recordTwoMachineCheck(baseline, {
      id: "dispatch-A-to-B",
      status: "pass",
      code: "AGENT_RESULT_VERIFIED",
      evidence: ["AGENT_COMPLETED"],
      recordedAt: "2026-09-22T00:01:00Z",
      attemptId: "attempt-untrusted-secret",
      ...blanks,
    } as never);
    const attempt = JSON.parse(exportRedactedTwoMachineReport(emptied)).attempts[0];
    for (const key of optionalKeys) expect(key in attempt, `${key} must be absent`).toBe(false);
    // Only the always-present keys survive, in their fixed order. The host-assigned
    // correlation id replaces the untrusted caller value rather than echoing it.
    expect(Object.keys(attempt)).toEqual([
      "id",
      "attemptId",
      "status",
      "code",
      "recordedAt",
      "evidence",
    ]);
    expect(attempt.id).toBe("dispatch-A-to-B");
    expect(attempt.attemptId).toBe("attempt-1");
    expect(attempt.status).toBe("pass");
    expect(attempt.code).toBe("AGENT_RESULT_VERIFIED");
    expect(attempt.evidence).toEqual(["AGENT_COMPLETED"]);
    expect(JSON.stringify(emptied)).not.toContain("untrusted-secret");

    // The same fields still export when they carry a valid value, so the assertions
    // above cannot pass by dropping these keys unconditionally.
    const populated = recordTwoMachineCheck(baseline, {
      id: "dispatch-A-to-B",
      status: "pass",
      code: "AGENT_RESULT_VERIFIED",
      evidence: ["AGENT_COMPLETED"],
      recordedAt: "2026-09-22T00:02:00Z",
      provider: "codex",
      model: "gpt-5",
      executionMachine: "A",
      routeScenario: "directTcp",
      resultKind: "turn-marker",
      lastConfirmedStage: "complete",
      observedRouteBefore: "directTcp",
      observedRouteAfter: "relay",
    });
    const filled = JSON.parse(exportRedactedTwoMachineReport(populated)).attempts[0];
    expect(filled).toMatchObject({
      provider: "codex",
      model: "gpt-5",
      executionMachine: "A",
      routeScenario: "directTcp",
      resultKind: "turn-marker",
      lastConfirmedStage: "complete",
      observedRouteBefore: "directTcp",
      observedRouteAfter: "relay",
    });
    expect(JSON.stringify(filled)).not.toContain('""');
  });
});
