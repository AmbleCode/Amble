import ambleVersion from "../../../../amble-version.json" with { type: "json" };

/** Exact build target, kept in sync by the existing Amble release-version workflow. */
export const TARGET_VERSION = ambleVersion.version;
export const TARGET_PLATFORMS = ["macos", "windows"] as const;

/** Operator observations; A/B name the lending source and borrowing execution computer. */
export const DEVELOPER_LENDING_CASES = [
  [
    "lending-granted-A-on-B",
    "As a Developer of A, use a granted A model in B's approved project; verify A ran inference and B ran project tools.",
  ],
  [
    "lending-unlisted-A-on-B",
    "As a Developer of A, request an unlisted A model from B; verify host denial without inference.",
  ],
  [
    "lending-concurrent-A-on-B",
    "Keep the principal's concurrent allowance busy across sessions, then request another A model from B; verify REMOTE_MODEL_BUSY.",
  ],
  [
    "lending-daily-A-on-B",
    "Exhaust the principal's daily allowance on A, then request from B; verify REMOTE_MODEL_LIMIT_REACHED for a capable client.",
  ],
  [
    "lending-grant-removal-A-on-B",
    "Remove the A model grant during an in-flight B turn; verify cancellation and no further source output.",
  ],
  [
    "lending-revocation-A-on-B",
    "Remove the Developer pairing on A during an in-flight B turn; verify cancellation and later denial.",
  ],
  [
    "lending-granted-B-on-A",
    "As a Developer of B, use a granted B model in A's approved project; verify B ran inference and A ran project tools.",
  ],
  [
    "lending-unlisted-B-on-A",
    "As a Developer of B, request an unlisted B model from A; verify host denial without inference.",
  ],
  [
    "lending-concurrent-B-on-A",
    "Keep the principal's concurrent allowance busy across sessions, then request another B model from A; verify REMOTE_MODEL_BUSY.",
  ],
  [
    "lending-daily-B-on-A",
    "Exhaust the principal's daily allowance on B, then request from A; verify REMOTE_MODEL_LIMIT_REACHED for a capable client.",
  ],
  [
    "lending-grant-removal-B-on-A",
    "Remove the B model grant during an in-flight A turn; verify cancellation and no further source output.",
  ],
  [
    "lending-revocation-B-on-A",
    "Remove the Developer pairing on B during an in-flight A turn; verify cancellation and later denial.",
  ],
] as const;

export type CheckStatus = "pass" | "fail" | "blocked" | "not-supported" | "not-run";
export type RouteKind =
  | "directTcp"
  | "directSocket"
  | "directPipe"
  | "remoteSsh"
  | "relay"
  | "unknown";
export type AcceptanceStage =
  | "fixture"
  | "route"
  | "source"
  | "challenge"
  | "create"
  | "running"
  | "cancel"
  | "fetch"
  | "verify"
  | "complete";

let fallbackReportSequence = 0;

/** A local correlation ID, never an authenticated host identity. */
export function generateTwoMachineReportId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return uuid;
  fallbackReportSequence += 1;
  return `report-${Date.now().toString(36)}-${fallbackReportSequence.toString(36).padStart(8, "0")}`;
}

export interface MachinePreflight {
  alias: "A" | "B";
  /** Opaque authenticated daemon identity, never an address or credential. */
  hostId?: string;
  online: boolean;
  version: string | null;
  platform: "windows" | "macos" | "linux" | "unknown";
  route: RouteKind;
  workspaceCount: number | null;
  availableProviderCount: number | null;
  desktopAdvertised: boolean;
  remoteModelsAdvertised: boolean;
  /** Operator supplied from the installed artifact and OS, never inferred from handshake. */
  architecture?: "arm64" | "x64" | "x86" | null;
  artifactSha256?: string | null;
}

export interface AcceptanceCheck {
  id: string;
  /** Opaque ID for this report attempt, including operator-only observations. */
  attemptId?: string;
  status: CheckStatus;
  code: string;
  recordedAt?: string;
  evidence?: string[];
  executionMachine?: "A" | "B";
  /** Saved provider binding, not independent proof of a source-side invocation. */
  configuredModelSourceMachine?: "A" | "B";
  configuredSourceProvider?: string;
  provider?: string;
  model?: string;
  routeScenario?: "directTcp" | "relay";
  resultKind?: "turn-marker" | "project-file-marker" | "unverified";
  /** Opaque operator reference to device logs kept outside this redacted report. */
  evidenceRef?: string;
  executionHostId?: string;
  configuredSourceHostId?: string;
  workspaceId?: string;
  agentId?: string;
  runId?: string;
  lastConfirmedStage?: AcceptanceStage;
  observedRouteBefore?: RouteKind;
  observedRouteAfter?: RouteKind;
}

export interface TwoMachineReport {
  schema: 1;
  targetVersion: typeof TARGET_VERSION;
  /** Opaque identity for one preflight/report; absent on older exports. */
  reportId?: string | null;
  recordedAt: string;
  /** Version of this controller app; peer app versions are not in server-info. */
  controllerAppVersion?: string | null;
  machines: [MachinePreflight, MachinePreflight];
  checks: AcceptanceCheck[];
  /** Bounded history preserves repeated model combinations and route runs. */
  attempts: AcceptanceCheck[];
}

/** Case evidence is deliberately a fixed vocabulary; raw host responses never enter the export. */
const EVIDENCE_CODES = new Set([
  "AGENT_COMPLETED",
  "RESULT_MARKER_OBSERVED",
  "EXECUTION_HOST_OBSERVED",
  "MODEL_SOURCE_BINDING_OBSERVED",
  "OPERATOR_ATTESTED",
  "OPERATOR_CLASSIFIED",
  "PROJECT_WORKSPACE_SELECTED",
  "PROJECT_FILE_READ_VERIFIED",
  "CANCEL_CONFIRMED",
  "ROUTE_DIRECT_TCP_OBSERVED",
  "ROUTE_RELAY_OBSERVED",
  "OPERATOR_DEVICE_EVIDENCE",
  "HOST_DISCONNECTED",
  "HOST_CHANGED",
  "MODEL_UNAVAILABLE",
  "TIMEOUT",
  "AGENT_ERROR",
  "RESULT_MISSING",
  "DISPATCH_REJECTED",
  "USER_STOPPED",
  "CASE_NOT_AUTOMATED",
  "FEATURE_NOT_ADVERTISED",
  "DUPLICATE_REJECTED",
]);

/**
 * The redacted export omits every field it cannot prove. These narrow helpers keep each
 * per-field decision in one place so `sanitizeCheck` stays a plain field list: a value is
 * either admitted under its exact key or left absent, never defaulted or coerced.
 */
function safeIdentifier(value: string | undefined) {
  return value && /^[a-zA-Z0-9._+-]{1,100}$/u.test(value) && !value.includes("..")
    ? value
    : undefined;
}

/** Omits the key entirely when the value is absent, so an unproven field stays unproven. */
function optionalField<K extends keyof AcceptanceCheck>(
  value: AcceptanceCheck[K],
  key: K,
): Partial<Pick<AcceptanceCheck, K>> {
  return value === undefined ? {} : ({ [key]: value } as Partial<Pick<AcceptanceCheck, K>>);
}

function matchingPattern(value: string | undefined, pattern: RegExp) {
  return value !== undefined && pattern.test(value) ? value : undefined;
}

function acceptedMember<T extends string>(value: T | undefined, allowed: readonly T[]) {
  return value !== undefined && allowed.includes(value) ? value : undefined;
}

const MACHINE_ALIASES = ["A", "B"] as const;
const ROUTE_SCENARIOS = ["directTcp", "relay"] as const;
const RESULT_KINDS = ["turn-marker", "project-file-marker", "unverified"] as const;
const ACCEPTANCE_STAGES: readonly AcceptanceStage[] = [
  "fixture",
  "route",
  "source",
  "challenge",
  "create",
  "running",
  "cancel",
  "fetch",
  "verify",
  "complete",
];

function checkedRoute(value: RouteKind | undefined) {
  return value !== undefined && ROUTES.has(value) ? value : undefined;
}

function sanitizeCheck(update: AcceptanceCheck & { recordedAt: string }): AcceptanceCheck {
  const evidence = (update.evidence ?? []).filter((code) => EVIDENCE_CODES.has(code));
  return {
    id: update.id,
    ...optionalField(matchingPattern(update.attemptId, /^attempt-[1-9][0-9]{0,12}$/u), "attemptId"),
    status: update.status,
    code: /^[A-Z0-9_]{1,64}$/u.test(update.code) ? update.code : "UNVERIFIED",
    recordedAt: /^[0-9TZ:.-]{10,30}$/u.test(update.recordedAt) ? update.recordedAt : "",
    evidence,
    ...optionalField(acceptedMember(update.executionMachine, MACHINE_ALIASES), "executionMachine"),
    ...optionalField(
      acceptedMember(update.configuredModelSourceMachine, MACHINE_ALIASES),
      "configuredModelSourceMachine",
    ),
    ...optionalField(safeIdentifier(update.provider), "provider"),
    ...optionalField(safeIdentifier(update.configuredSourceProvider), "configuredSourceProvider"),
    ...optionalField(safeIdentifier(update.model), "model"),
    ...optionalField(acceptedMember(update.routeScenario, ROUTE_SCENARIOS), "routeScenario"),
    ...optionalField(acceptedMember(update.resultKind, RESULT_KINDS), "resultKind"),
    ...optionalField(matchingPattern(update.evidenceRef, /^[A-Za-z0-9._-]{8,48}$/u), "evidenceRef"),
    ...optionalField(safeIdentifier(update.executionHostId), "executionHostId"),
    ...optionalField(safeIdentifier(update.configuredSourceHostId), "configuredSourceHostId"),
    ...optionalField(safeIdentifier(update.workspaceId), "workspaceId"),
    ...optionalField(safeIdentifier(update.agentId), "agentId"),
    ...optionalField(safeIdentifier(update.runId), "runId"),
    ...optionalField(
      acceptedMember(update.lastConfirmedStage, ACCEPTANCE_STAGES),
      "lastConfirmedStage",
    ),
    ...optionalField(checkedRoute(update.observedRouteBefore), "observedRouteBefore"),
    ...optionalField(checkedRoute(update.observedRouteAfter), "observedRouteAfter"),
  };
}

export function recordTwoMachineCheck(
  report: TwoMachineReport,
  update: AcceptanceCheck & { recordedAt: string },
): TwoMachineReport {
  if (!report.checks.some((check) => check.id === update.id)) return report;
  const previousAttempt = report.attempts.at(-1);
  const previous = previousAttempt?.attemptId;
  const previousSequence = previous && /^attempt-([1-9][0-9]{0,12})$/u.exec(previous)?.[1];
  const sequence = previousSequence ? Number(previousSequence) + 1 : report.attempts.length + 1;
  const sameRun =
    previousAttempt?.runId &&
    update.runId &&
    previousAttempt.runId === update.runId &&
    previousAttempt.recordedAt === update.recordedAt;
  const sanitized = sanitizeCheck({
    ...update,
    // A base case and its route-specific row describe one physical run. Never
    // accept an untrusted caller-supplied ID, but reuse our own ID for that run.
    attemptId: sameRun && previous ? previous : `attempt-${sequence}`,
  });
  return {
    ...report,
    checks: report.checks.map((check) => (check.id === update.id ? sanitized : check)),
    attempts: [...report.attempts, sanitized].slice(-100),
  };
}

const ROUTES = new Set<RouteKind>([
  "directTcp",
  "directSocket",
  "directPipe",
  "remoteSsh",
  "relay",
  "unknown",
]);
const PLATFORMS = new Set<MachinePreflight["platform"]>(["windows", "macos", "linux", "unknown"]);

function sanitizeMachine(input: MachinePreflight): MachinePreflight {
  return {
    alias: input.alias,
    ...(input.hostId &&
    /^[a-zA-Z0-9._+-]{1,100}$/u.test(input.hostId) &&
    !input.hostId.includes("..")
      ? { hostId: input.hostId }
      : {}),
    online: input.online === true,
    version: input.version && /^[a-zA-Z0-9.+-]{1,40}$/u.test(input.version) ? input.version : null,
    platform: PLATFORMS.has(input.platform) ? input.platform : "unknown",
    route: ROUTES.has(input.route) ? input.route : "unknown",
    workspaceCount:
      Number.isInteger(input.workspaceCount) && input.workspaceCount! >= 0
        ? input.workspaceCount
        : null,
    availableProviderCount:
      Number.isInteger(input.availableProviderCount) && input.availableProviderCount! >= 0
        ? input.availableProviderCount
        : null,
    desktopAdvertised: input.desktopAdvertised === true,
    remoteModelsAdvertised: input.remoteModelsAdvertised === true,
    architecture:
      input.architecture === "arm64" || input.architecture === "x64" || input.architecture === "x86"
        ? input.architecture
        : null,
    artifactSha256:
      input.artifactSha256 && /^[a-fA-F0-9]{64}$/u.test(input.artifactSha256)
        ? input.artifactSha256.toLowerCase()
        : null,
  };
}

export function recordMachineIdentity(
  report: TwoMachineReport,
  alias: "A" | "B",
  input: { architecture: MachinePreflight["architecture"]; artifactSha256: string },
): TwoMachineReport {
  const machines = report.machines.map((machine) =>
    machine.alias === alias
      ? sanitizeMachine({
          ...machine,
          architecture: input.architecture,
          artifactSha256: input.artifactSha256,
        })
      : machine,
  ) as [MachinePreflight, MachinePreflight];
  return { ...report, machines };
}

function machineChecks(machine: MachinePreflight): AcceptanceCheck[] {
  // Readiness is intentionally limited to the exact packaged build. Keep the
  // authenticated handshake value in the report; unknown, offline and other
  // versions must remain blocked until separately reviewed.
  const versionMatches = machine.online && machine.version === TARGET_VERSION;
  const hasRoute = machine.online && machine.route !== "unknown";
  const hasWorkspace = (machine.workspaceCount ?? 0) > 0;
  const hasProvider = (machine.availableProviderCount ?? 0) > 0;
  return [
    {
      id: `version-${machine.alias}`,
      status: versionMatches ? "pass" : "blocked",
      code: versionMatches ? "VERSION_MATCH" : "VERSION_UNVERIFIED",
    },
    {
      id: `route-${machine.alias}`,
      status: hasRoute ? "pass" : "blocked",
      code: hasRoute ? "ROUTE_OBSERVED" : "ROUTE_UNAVAILABLE",
    },
    {
      id: `workspace-${machine.alias}`,
      status: hasWorkspace ? "pass" : "blocked",
      code: hasWorkspace ? "WORKSPACE_LISTED" : "WORKSPACE_UNVERIFIED",
    },
    {
      id: `providers-${machine.alias}`,
      status: hasProvider ? "pass" : "blocked",
      code: hasProvider ? "PROVIDER_LISTED" : "PROVIDER_UNVERIFIED",
    },
  ];
}

function liveChecks(machines: [MachinePreflight, MachinePreflight]): AcceptanceCheck[] {
  const checks: AcceptanceCheck[] = [];
  for (const [id, supported] of [
    ["desktop-A-to-B", machines[1].desktopAdvertised],
    ["desktop-B-to-A", machines[0].desktopAdvertised],
    [
      "remote-model-A-on-B",
      machines[0].remoteModelsAdvertised && machines[1].remoteModelsAdvertised,
    ],
    [
      "remote-model-B-on-A",
      machines[0].remoteModelsAdvertised && machines[1].remoteModelsAdvertised,
    ],
  ] as const) {
    checks.push({
      id,
      status: supported ? "not-run" : "not-supported",
      code: supported ? "LIVE_TEST_REQUIRED" : "FEATURE_NOT_ADVERTISED",
    });
  }
  for (const id of [
    "dispatch-A-to-B",
    "dispatch-B-to-A",
    "pairing-A-to-B",
    "pairing-B-to-A",
    "app-preview-A-to-B",
    "app-preview-B-to-A",
    "app-preview-reconnect-revoke",
    "duplicate-A-to-B",
    "duplicate-B-to-A",
    "cancel-A-to-B",
    "cancel-B-to-A",
    "result-reconnect-A-to-B",
    "result-reconnect-B-to-A",
    "progress-result-A-to-B",
    "progress-result-B-to-A",
    "queue-attachment-A-to-B",
    "queue-attachment-B-to-A",
    "model-source-invocation-A-on-B",
    "model-source-invocation-B-on-A",
    "model-combinations",
    "lan-route-owner-A-to-B",
    "lan-route-owner-B-to-A",
    "lan-route-developer-A-to-B",
    "lan-route-developer-B-to-A",
    "lan-relay-reconnect",
    "desktop-input-revocation",
    "app-only-denial",
    "unapproved-project-denial",
    "offline-peer",
    "revoked-access",
    "unavailable-model",
    "expired-authentication",
    "stale-selection",
    "out-of-box-operation",
    ...DEVELOPER_LENDING_CASES.map(([caseId]) => caseId),
  ])
    checks.push({ id, status: "not-run", code: "LIVE_TEST_REQUIRED" });
  for (const id of [
    "dispatch-A-to-B",
    "dispatch-B-to-A",
    "remote-model-A-on-B",
    "remote-model-B-on-A",
    "duplicate-A-to-B",
    "duplicate-B-to-A",
    "cancel-A-to-B",
    "cancel-B-to-A",
  ]) {
    for (const route of ["directTcp", "relay"])
      checks.push({ id: `${id}-${route}`, status: "not-run", code: "LIVE_TEST_REQUIRED" });
  }
  return checks;
}

export function buildTwoMachinePreflight(input: {
  recordedAt: string;
  machines: [MachinePreflight, MachinePreflight];
  reportId?: string | null;
  controllerAppVersion?: string | null;
}): TwoMachineReport {
  const machines = input.machines.map(sanitizeMachine) as [MachinePreflight, MachinePreflight];
  const platforms = new Set(machines.map((machine) => machine.platform));
  const macWindowsPair =
    machines.every((machine) => machine.online) &&
    TARGET_PLATFORMS.every((platform) => platforms.has(platform));
  return {
    schema: 1,
    targetVersion: TARGET_VERSION,
    reportId:
      input.reportId &&
      (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(input.reportId) ||
        /^report-[a-z0-9]{8,16}-[a-z0-9]{8,16}$/u.test(input.reportId))
        ? input.reportId.toLowerCase()
        : null,
    recordedAt: input.recordedAt,
    controllerAppVersion:
      input.controllerAppVersion && /^[a-zA-Z0-9.+-]{1,40}$/u.test(input.controllerAppVersion)
        ? input.controllerAppVersion
        : null,
    machines,
    attempts: [],
    checks: [
      ...machines.flatMap(machineChecks),
      {
        id: "macos-windows-pair",
        status: macWindowsPair ? "pass" : "blocked",
        code: macWindowsPair ? "PLATFORM_PAIR_OBSERVED" : "PLATFORM_PAIR_UNVERIFIED",
      },
      { id: "installed-artifact-identity", status: "not-run", code: "OPERATOR_EVIDENCE_REQUIRED" },
      { id: "platform-permissions", status: "not-run", code: "OPERATOR_EVIDENCE_REQUIRED" },
      ...liveChecks(machines),
    ],
  };
}

/** Only fields in the fixed report shape are exported; never copy raw host payloads. */
export function exportRedactedTwoMachineReport(report: TwoMachineReport): string {
  const baseline = buildTwoMachinePreflight({
    recordedAt: report.recordedAt,
    machines: report.machines,
    reportId: report.reportId,
    controllerAppVersion: report.controllerAppVersion,
  });
  const byId = new Map(report.checks.map((check) => [check.id, check]));
  const knownIds = new Set(baseline.checks.map((check) => check.id));
  const attempts = (report.attempts ?? [])
    .flatMap((saved) =>
      knownIds.has(saved.id) && saved.recordedAt
        ? [sanitizeCheck({ ...saved, recordedAt: saved.recordedAt })]
        : [],
    )
    .slice(-100);
  return JSON.stringify(
    {
      ...baseline,
      attempts,
      checks: baseline.checks.map((check) => {
        const saved = byId.get(check.id);
        if (!saved || !saved.recordedAt) return check;
        return sanitizeCheck({
          id: check.id,
          attemptId: saved.attemptId,
          status: saved.status,
          code: saved.code,
          recordedAt: saved.recordedAt,
          evidence: saved.evidence,
          executionMachine: saved.executionMachine,
          configuredModelSourceMachine: saved.configuredModelSourceMachine,
          provider: saved.provider,
          configuredSourceProvider: saved.configuredSourceProvider,
          model: saved.model,
          routeScenario: saved.routeScenario,
          resultKind: saved.resultKind,
          evidenceRef: saved.evidenceRef,
          executionHostId: saved.executionHostId,
          configuredSourceHostId: saved.configuredSourceHostId,
          workspaceId: saved.workspaceId,
          agentId: saved.agentId,
          runId: saved.runId,
          lastConfirmedStage: saved.lastConfirmedStage,
          observedRouteBefore: saved.observedRouteBefore,
          observedRouteAfter: saved.observedRouteAfter,
        });
      }),
    },
    null,
    2,
  );
}
