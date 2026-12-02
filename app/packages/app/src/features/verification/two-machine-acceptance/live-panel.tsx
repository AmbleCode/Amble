/* oxlint-disable react-perf/jsx-no-new-function-as-prop -- Dynamic fixture and case rows bind their own selected alias and case id. */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { DropdownTrigger } from "@/components/ui/dropdown-trigger";
import { EditingTextInput as TextInput } from "@/components/ui/text-input";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  buildHostFixture,
  listFixtureWorkspaces,
  sourceModelReady,
  type HostFixture,
  type ModelChoice,
} from "./fixture";
import { MARKER_FILE_NAME, prepareFileChallenge } from "./file-challenge";
import {
  DEVELOPER_LENDING_CASES,
  recordMachineIdentity,
  recordTwoMachineCheck,
  type AcceptanceCheck,
  type AcceptanceStage,
  type CheckStatus,
  type TwoMachineReport,
  TARGET_VERSION,
} from "./model";
import {
  cancelAndVerifyAgent,
  runAgentCase,
  runDuplicateCase,
  type AgentCaseSelection,
} from "./runner";
import { observedExecutionRoute } from "./route";

const AUTO_CASES = [
  { id: "dispatch-A-to-B", execution: "B", modelSource: null },
  { id: "dispatch-B-to-A", execution: "A", modelSource: null },
  { id: "remote-model-A-on-B", execution: "B", modelSource: "A" },
  { id: "remote-model-B-on-A", execution: "A", modelSource: "B" },
  { id: "duplicate-A-to-B", execution: "B", modelSource: null },
  { id: "duplicate-B-to-A", execution: "A", modelSource: null },
  { id: "cancel-A-to-B", execution: "B", modelSource: null },
  { id: "cancel-B-to-A", execution: "A", modelSource: null },
] as const;

const MANUAL_CASES = [
  [
    "pairing-A-to-B",
    "Pair and reconnect A to B without deleting saved connections; verify intended grant.",
  ],
  [
    "pairing-B-to-A",
    "Pair and reconnect B to A without deleting saved connections; verify intended grant.",
  ],
  [
    "app-preview-A-to-B",
    "Share a disposable app from A; open and interact with it on B through authenticated client delivery.",
  ],
  [
    "app-preview-B-to-A",
    "Share a disposable app from B; open and interact with it on A through authenticated client delivery.",
  ],
  [
    "app-preview-reconnect-revoke",
    "Reconnect the app preview, then revoke sharing; verify interaction ends.",
  ],
  ["desktop-A-to-B", "Start, view, use authorized input, stop, reconnect and revoke on B from A."],
  ["desktop-B-to-A", "Start, view, use authorized input, stop, reconnect and revoke on A from B."],
  [
    "lan-route-owner-A-to-B",
    "Reconnect as owner A to B; observe directTcp after authenticated admission.",
  ],
  [
    "lan-route-owner-B-to-A",
    "Reconnect as owner B to A; observe directTcp after authenticated admission.",
  ],
  [
    "lan-route-developer-A-to-B",
    "Reconnect as project-scoped developer A to B; verify allowed and denied operations.",
  ],
  [
    "lan-route-developer-B-to-A",
    "Reconnect as project-scoped developer B to A; verify allowed and denied operations.",
  ],
  [
    "lan-relay-reconnect",
    "Make LAN unavailable; observe relay fallback, then directTcp after LAN returns.",
  ],
  [
    "desktop-input-revocation",
    "Revoke access during input; verify session closes and further input is denied.",
  ],
  [
    "app-only-denial",
    "Attempt agent/source/desktop access from app-only viewer; verify host denial.",
  ],
  [
    "unapproved-project-denial",
    "Attempt an unapproved project from developer access; verify host denial.",
  ],
  ["offline-peer", "Disconnect peer during active work; verify bounded failure and recovery."],
  ["expired-authentication", "Use an expired authenticated session; verify denial and recovery."],
  [
    "stale-selection",
    "Switch selected host during an in-flight read; verify old result is discarded.",
  ],
  [
    "model-combinations",
    "Run additional approved provider/model combinations; record actual source and result.",
  ],
  [
    "result-reconnect-A-to-B",
    "Disconnect and reconnect A during a B task; verify result arrives once.",
  ],
  [
    "result-reconnect-B-to-A",
    "Disconnect and reconnect B during an A task; verify result arrives once.",
  ],
  [
    "progress-result-A-to-B",
    "Observe B owning a running task started from A, visible progress, then one final result on A.",
  ],
  [
    "progress-result-B-to-A",
    "Observe A owning a running task started from B, visible progress, then one final result on B.",
  ],
  [
    "queue-attachment-A-to-B",
    "While sender client A is offline but host A stays online, append a queued task with a small disposable attachment for B; verify the earlier queue remains and B receives exactly one authorized result after A reconnects.",
  ],
  [
    "queue-attachment-B-to-A",
    "While sender client B is offline but host B stays online, append a queued task with a small disposable attachment for A; verify the earlier queue remains and A receives exactly one authorized result after B reconnects.",
  ],
  [
    "model-source-invocation-A-on-B",
    "For a remote-model case on B, inspect A-side provider activity at the recorded time and verify the configured provider/model was actually invoked.",
  ],
  [
    "model-source-invocation-B-on-A",
    "For a remote-model case on A, inspect B-side provider activity at the recorded time and verify the configured provider/model was actually invoked.",
  ],
  [
    "revoked-access",
    "Revoke the device grant and verify running sessions end and later agent requests are denied.",
  ],
  [
    "unavailable-model",
    "Make a selected model unavailable; verify no false success or fallback claim.",
  ],
  [
    "out-of-box-operation",
    "On clean installed devices, confirm Amble supplies required components itself; only Docker containers may require Docker. Record sign-in and OS prompts separately.",
  ],
  [
    "platform-permissions",
    "Record macOS screen/input permission and Windows desktop target/input readiness.",
  ],
  ...DEVELOPER_LENDING_CASES,
] as const;

function clientStable(serverId: string, fixture: HostFixture): boolean {
  const current = getHostRuntimeStore().getSnapshot(serverId);
  return (
    current?.client === fixture.client &&
    current.clientGeneration === fixture.generation &&
    current.connectionStatus === "online"
  );
}

function configuredSourceReady(
  serverId: string | null,
  fixture: HostFixture | null | undefined,
  selectedModel: ModelChoice,
): boolean {
  return (
    !!serverId &&
    !!fixture &&
    clientStable(serverId, fixture) &&
    sourceModelReady(selectedModel, fixture)
  );
}

function resultDetails(input: {
  execution: "A" | "B";
  modelSource: "A" | "B" | null;
  selectedModel: ModelChoice;
  routeScenario: "directTcp" | "relay";
  status: CheckStatus;
  hasChallenge: boolean;
}): Partial<AcceptanceCheck> {
  let resultKind: AcceptanceCheck["resultKind"] = "unverified";
  if (input.status === "pass") {
    resultKind = input.hasChallenge ? "project-file-marker" : "turn-marker";
  }
  return {
    executionMachine: input.execution,
    ...(input.modelSource ? { configuredModelSourceMachine: input.modelSource } : {}),
    ...(input.selectedModel.sourceProvider
      ? { configuredSourceProvider: input.selectedModel.sourceProvider }
      : {}),
    provider: input.selectedModel.provider,
    model: input.selectedModel.model,
    routeScenario: input.routeScenario,
    resultKind,
  };
}

function autoCaseButtonLabel(id: string, running: string | null): string {
  if (running === id) return "Running…";
  return id.startsWith("cancel-") ? "Start cancellation turn" : "Run case";
}

async function loadFixture(serverId: string): Promise<HostFixture> {
  const snapshot = getHostRuntimeStore().getSnapshot(serverId);
  const client = snapshot?.connectionStatus === "online" ? snapshot.client : null;
  if (!client || !snapshot) throw new Error("HOST_OFFLINE");
  const generation = snapshot.clientGeneration;
  const [workspaces, providers, config] = await Promise.all([
    listFixtureWorkspaces(client),
    client.getProvidersSnapshot(),
    client.getDaemonConfig().catch(() => null),
  ]);
  const current = getHostRuntimeStore().getSnapshot(serverId);
  if (
    current?.client !== client ||
    current.clientGeneration !== generation ||
    current.connectionStatus !== "online"
  ) {
    throw new Error("HOST_CHANGED");
  }
  return buildHostFixture({ client, generation, workspaces, providers, config });
}

function Choice({
  label,
  value,
  options,
  onChange,
  disabled,
  searchable = false,
}: {
  label: string;
  value: string;
  options: readonly { id: string; label: string }[];
  onChange(id: string): void;
  disabled: boolean;
  searchable?: boolean;
}) {
  const [query, setQuery] = useState("");
  const visibleOptions =
    searchable && query.trim()
      ? options.filter((option) => option.label.toLowerCase().includes(query.trim().toLowerCase()))
      : options;
  return (
    <View style={styles.choice}>
      <Text style={styles.label}>{label}</Text>
      {searchable ? (
        <TextInput
          initialValue=""
          onChangeText={setQuery}
          autoCorrect={false}
          autoCapitalize="none"
          placeholder="Filter models"
          accessibilityLabel={`${label} search`}
          style={styles.hashInput}
        />
      ) : null}
      {searchable && query.trim() ? (
        <View>
          {visibleOptions.slice(0, 12).map((option) => (
            <Button
              key={option.id}
              variant="outline"
              size="sm"
              disabled={disabled}
              onPress={() => onChange(option.id)}
              accessibilityLabel={`Select ${option.label}`}
            >
              {option.label}
            </Button>
          ))}
          {visibleOptions.length === 0 ? <Text style={styles.note}>No matching models</Text> : null}
          {visibleOptions.length > 12 ? (
            <Text style={styles.note}>Showing first 12 matches. Refine the search.</Text>
          ) : null}
        </View>
      ) : null}
      <DropdownMenu>
        <DropdownTrigger accessibilityRole="button" accessibilityLabel={label} disabled={disabled}>
          {options.find((option) => option.id === value)?.label ?? "Choose explicitly"}
        </DropdownTrigger>
        <DropdownMenuContent align="start" width={320} scrollable maxHeight={360}>
          {visibleOptions.map((option) => (
            <DropdownMenuItem
              key={option.id}
              selected={option.id === value}
              onSelect={() => onChange(option.id)}
            >
              {option.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
}

export function TwoMachineLivePanel({
  aId,
  bId,
  report,
  onReport,
}: {
  aId: string;
  bId: string;
  report: TwoMachineReport;
  onReport: Dispatch<SetStateAction<TwoMachineReport | null>>;
}) {
  const [fixtures, setFixtures] = useState<Partial<Record<"A" | "B", HostFixture>>>({});
  const [workspace, setWorkspace] = useState<Record<"A" | "B", string>>({ A: "", B: "" });
  const [model, setModel] = useState<Record<"A" | "B", string>>({ A: "", B: "" });
  const [routeScenario, setRouteScenario] = useState<"directTcp" | "relay" | "">("");
  const [approved, setApproved] = useState<Record<"A" | "B", boolean>>({ A: false, B: false });
  const [architecture, setArchitecture] = useState<Record<"A" | "B", string>>({ A: "", B: "" });
  const [artifactHash, setArtifactHash] = useState<Record<"A" | "B", string>>({ A: "", B: "" });
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  const [agentReady, setAgentReady] = useState(false);
  const [message, setMessage] = useState("");
  const [manualEvidenceRef, setManualEvidenceRef] = useState("");
  const epoch = useRef(0);
  const active = useRef<{
    abort: AbortController;
    client: DaemonClient;
    agentId: string | null;
    serverId: string;
    generation: number;
    execution: "A" | "B";
    selection: AgentCaseSelection | null;
    selectedModel: ModelChoice;
    configuredModelSourceMachine: "A" | "B" | null;
    runId: string;
    workspaceId: string;
    lastConfirmedStage: AcceptanceStage;
    observedRouteBefore: "directTcp" | "relay";
  } | null>(null);
  const ids = useMemo(() => ({ A: aId, B: bId }), [aId, bId]);
  const pairReady = ["version-A", "version-B", "macos-windows-pair"].every(
    (id) => report.checks.find((check) => check.id === id)?.status === "pass",
  );

  const stop = useCallback(() => {
    epoch.current += 1;
    const operation = active.current;
    operation?.abort.abort();
    active.current = null;
    setRunning(null);
    setAgentReady(false);
    if (!operation) return;
    const caseId = operation.execution === "B" ? "cancel-A-to-B" : "cancel-B-to-A";
    const details: Partial<AcceptanceCheck> = {
      executionMachine: operation.execution,
      executionHostId: operation.serverId,
      configuredSourceHostId: operation.configuredModelSourceMachine
        ? ids[operation.configuredModelSourceMachine]
        : undefined,
      workspaceId: operation.workspaceId,
      agentId: operation.agentId ?? undefined,
      runId: operation.runId,
      lastConfirmedStage: operation.lastConfirmedStage,
      observedRouteBefore: operation.observedRouteBefore,
      observedRouteAfter:
        observedExecutionRoute(
          getHostRuntimeStore().getSnapshot(operation.serverId),
          operation.client,
          operation.generation,
        ) ?? "unknown",
      provider: operation.selectedModel.provider,
      model: operation.selectedModel.model,
      resultKind: "unverified" as const,
      ...(operation.configuredModelSourceMachine
        ? { configuredModelSourceMachine: operation.configuredModelSourceMachine }
        : {}),
      ...(operation.selectedModel.sourceProvider
        ? { configuredSourceProvider: operation.selectedModel.sourceProvider }
        : {}),
    };
    if (!operation?.agentId) {
      onReport((current) => {
        if (!current) return current;
        const update: AcceptanceCheck & { recordedAt: string } = {
          id: caseId,
          status: "blocked" as const,
          code: "CANCEL_BEFORE_AGENT",
          evidence: ["USER_STOPPED"],
          recordedAt: new Date().toISOString(),
          ...details,
          ...(routeScenario ? { routeScenario } : {}),
        };
        const latest = recordTwoMachineCheck(current, update);
        return routeScenario
          ? recordTwoMachineCheck(latest, { ...update, id: `${caseId}-${routeScenario}` })
          : latest;
      });
      setMessage(
        "Run stopped before the host reported an agent. A late creation will be canceled.",
      );
      return;
    }
    const snapshot = getHostRuntimeStore().getSnapshot(operation.serverId);
    const check =
      snapshot?.client === operation.client &&
      snapshot.clientGeneration === operation.generation &&
      operation.selection
        ? cancelAndVerifyAgent(operation.client, operation.agentId, operation.selection)
        : Promise.resolve({
            status: "blocked" as const,
            code: "HOST_CHANGED",
            evidence: ["HOST_CHANGED"],
            agentId: operation.agentId,
          });
    void check.then((outcome) => {
      const checkedOutcome =
        outcome.status === "pass" &&
        routeScenario &&
        observedExecutionRoute(
          getHostRuntimeStore().getSnapshot(operation.serverId),
          operation.client,
          operation.generation,
        ) !== routeScenario
          ? { status: "blocked" as const, code: "ROUTE_CHANGED", evidence: ["HOST_CHANGED"] }
          : outcome;
      onReport((current) => {
        if (!current) return current;
        const update: AcceptanceCheck & { recordedAt: string } = {
          id: caseId,
          status: checkedOutcome.status,
          code: checkedOutcome.code,
          evidence: checkedOutcome.evidence,
          recordedAt: new Date().toISOString(),
          ...details,
          lastConfirmedStage: checkedOutcome.status === "pass" ? "complete" : "cancel",
          observedRouteAfter:
            observedExecutionRoute(
              getHostRuntimeStore().getSnapshot(operation.serverId),
              operation.client,
              operation.generation,
            ) ?? "unknown",
          ...(routeScenario ? { routeScenario } : {}),
        };
        const latest = recordTwoMachineCheck(current, update);
        return routeScenario
          ? recordTwoMachineCheck(latest, { ...update, id: `${caseId}-${routeScenario}` })
          : latest;
      });
      setMessage(`${caseId}: ${checkedOutcome.status} (${checkedOutcome.code}).`);
      return undefined;
    });
  }, [ids, onReport, routeScenario]);
  useEffect(
    () => () => {
      epoch.current += 1;
      const operation = active.current;
      operation?.abort.abort();
      if (operation?.agentId)
        void operation.client.cancelAgent(operation.agentId).catch(() => undefined);
    },
    [],
  );

  const refresh = useCallback(() => {
    const next = ++epoch.current;
    setLoading(true);
    setMessage("");
    void Promise.allSettled([loadFixture(aId), loadFixture(bId)]).then(([a, b]) => {
      if (next !== epoch.current) return undefined;
      setFixtures({
        ...(a.status === "fulfilled" ? { A: a.value } : {}),
        ...(b.status === "fulfilled" ? { B: b.value } : {}),
      });
      setWorkspace({ A: "", B: "" });
      setModel({ A: "", B: "" });
      setApproved({ A: false, B: false });
      setLoading(false);
      if (a.status !== "fulfilled" || b.status !== "fulfilled")
        setMessage(
          "Some fixture lists were unavailable or the connection changed. Reconnect and refresh.",
        );
      return undefined;
    });
  }, [aId, bId]);
  useEffect(() => {
    refresh();
  }, [refresh]);

  const record = useCallback(
    (
      id: string,
      status: CheckStatus,
      code: string,
      evidence: string[],
      details: Partial<AcceptanceCheck> = {},
    ) => {
      const recordedAt = new Date().toISOString();
      onReport((current) =>
        current
          ? recordTwoMachineCheck(current, { id, status, code, evidence, recordedAt, ...details })
          : current,
      );
    },
    [onReport],
  );

  const recordManual = useCallback(
    (id: string, status: CheckStatus) => {
      const evidenceRef = manualEvidenceRef.trim();
      if (!/^[A-Za-z0-9._-]{8,48}$/u.test(evidenceRef)) {
        setMessage(
          "Enter an 8–48 character opaque evidence record ID before recording an observation.",
        );
        return;
      }
      if (status === "pass" || status === "fail") {
        record(
          id,
          status,
          status === "pass" ? "OPERATOR_ATTESTED_PASS" : "OPERATOR_ATTESTED_FAIL",
          ["OPERATOR_ATTESTED"],
          { evidenceRef },
        );
      } else {
        record(
          id,
          status,
          status === "blocked" ? "OPERATOR_BLOCKED" : "OPERATOR_NOT_SUPPORTED",
          ["OPERATOR_CLASSIFIED"],
          { evidenceRef },
        );
      }
      setMessage(`${id}: ${status} recorded as operator observation.`);
    },
    [manualEvidenceRef, record],
  );

  const saveIdentity = useCallback(
    (alias: "A" | "B") => {
      const arch = architecture[alias];
      const hash = artifactHash[alias].trim();
      const evidenceRef = manualEvidenceRef.trim();
      if (!/^[A-Za-z0-9._-]{8,48}$/u.test(evidenceRef)) {
        setMessage("Enter an 8–48 character opaque evidence record ID for installed identity.");
        return;
      }
      if (
        !(arch === "arm64" || arch === "x64" || arch === "x86") ||
        !/^[a-fA-F0-9]{64}$/u.test(hash)
      ) {
        setMessage(
          "Enter the actual CPU architecture and 64-character SHA-256 of the installed build artifact.",
        );
        return;
      }
      onReport((current) => {
        if (!current) return current;
        const next = recordMachineIdentity(current, alias, {
          architecture: arch,
          artifactSha256: hash,
        });
        return next.machines.every((machine) => machine.architecture && machine.artifactSha256)
          ? recordTwoMachineCheck(next, {
              id: "installed-artifact-identity",
              status: "pass",
              code: "OPERATOR_IDENTITY_RECORDED",
              recordedAt: new Date().toISOString(),
              evidence: ["OPERATOR_DEVICE_EVIDENCE"],
              evidenceRef,
            })
          : next;
      });
      setMessage(`Computer ${alias} installed artifact identity recorded from operator evidence.`);
    },
    [architecture, artifactHash, manualEvidenceRef, onReport],
  );

  const runCase = useCallback(
    (caseId: string) => {
      if (running || loading || !pairReady || !routeScenario) return;
      const scenario = AUTO_CASES.find((candidate) => candidate.id === caseId);
      if (!scenario) return;
      if (
        scenario.modelSource &&
        !report.machines.every((machine) => machine.remoteModelsAdvertised)
      ) {
        record(
          `${caseId}-${routeScenario}`,
          "not-supported",
          "FEATURE_NOT_ADVERTISED",
          ["FEATURE_NOT_ADVERTISED"],
          { routeScenario },
        );
        return;
      }
      const alias = scenario.execution;
      const serverId = ids[alias];
      const fixture = fixtures[alias];
      const selectedWorkspace = fixture?.workspaces.find((entry) => entry.id === workspace[alias]);
      const selectedModel = fixture?.models.find(
        (entry) =>
          `${entry.provider}:${entry.model}` === model[alias] &&
          (scenario.modelSource
            ? entry.sourceServerId === ids[scenario.modelSource]
            : !entry.sourceServerId),
      );
      if (!approved[alias] || !selectedWorkspace || !selectedModel || !fixture) {
        setMessage(
          "Choose an approved disposable workspace and an eligible model on the execution computer.",
        );
        return;
      }
      if (!clientStable(serverId, fixture)) {
        record(caseId, "blocked", "HOST_CHANGED", ["HOST_CHANGED"]);
        return;
      }
      const observedRouteBefore = observedExecutionRoute(
        getHostRuntimeStore().getSnapshot(serverId),
        fixture.client,
        fixture.generation,
      );
      if (observedRouteBefore !== routeScenario) {
        record(`${caseId}-${routeScenario}`, "blocked", "ROUTE_UNVERIFIED", ["HOST_CHANGED"], {
          routeScenario,
          executionHostId: serverId,
          workspaceId: selectedWorkspace.id,
          lastConfirmedStage: "fixture",
          observedRouteBefore: observedRouteBefore ?? "unknown",
        });
        setMessage(
          `The execution connection is not currently ${routeScenario}. Choose the observed route or reconnect before running.`,
        );
        return;
      }
      const sourceFixture = scenario.modelSource ? fixtures[scenario.modelSource] : null;
      const sourceServerId = scenario.modelSource ? ids[scenario.modelSource] : null;
      if (
        scenario.modelSource &&
        !configuredSourceReady(sourceServerId, sourceFixture, selectedModel)
      ) {
        record(
          `${caseId}-${routeScenario}`,
          "blocked",
          "MODEL_SOURCE_UNVERIFIED",
          ["MODEL_UNAVAILABLE"],
          {
            routeScenario,
            executionHostId: serverId,
            configuredSourceHostId: sourceServerId ?? undefined,
            workspaceId: selectedWorkspace.id,
            lastConfirmedStage: "route",
            observedRouteBefore,
          },
        );
        return;
      }
      const next = ++epoch.current;
      const uniqueRunId = `${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 10)}-${next}`;
      let lastConfirmedStage: AcceptanceStage = scenario.modelSource ? "source" : "route";
      const abort = new AbortController();
      active.current = {
        abort,
        client: fixture.client,
        agentId: null,
        serverId,
        generation: fixture.generation,
        execution: alias,
        selection: null,
        selectedModel,
        configuredModelSourceMachine: scenario.modelSource,
        runId: uniqueRunId,
        workspaceId: selectedWorkspace.id,
        lastConfirmedStage,
        observedRouteBefore,
      };
      setRunning(caseId);
      setAgentReady(false);
      setMessage("");
      const isCurrent = () => {
        return (
          epoch.current === next &&
          clientStable(serverId, fixture) &&
          (!sourceFixture || !sourceServerId || clientStable(sourceServerId, sourceFixture))
        );
      };
      void (async () => {
        let challenge: Awaited<ReturnType<typeof prepareFileChallenge>> | undefined;
        if (scenario.modelSource) {
          try {
            challenge = await prepareFileChallenge(
              fixture.client,
              selectedWorkspace.cwd,
              MARKER_FILE_NAME,
            );
            lastConfirmedStage = "challenge";
            if (active.current?.abort === abort) active.current.lastConfirmedStage = "challenge";
          } catch {
            if (epoch.current !== next) return;
            active.current = null;
            setRunning(null);
            setAgentReady(false);
            record(
              `${caseId}-${routeScenario}`,
              "blocked",
              "MARKER_FILE_UNAVAILABLE",
              ["CASE_NOT_AUTOMATED"],
              {
                routeScenario,
                executionHostId: serverId,
                configuredSourceHostId: sourceServerId ?? undefined,
                workspaceId: selectedWorkspace.id,
                runId: uniqueRunId,
                lastConfirmedStage,
                observedRouteBefore,
              },
            );
            setMessage(
              "Remote-model test needs a readable disposable marker file: one line of 24–128 letters, digits, underscores or hyphens.",
            );
            return;
          }
        }
        if (epoch.current !== next) return;
        if (!isCurrent()) {
          active.current = null;
          setRunning(null);
          setAgentReady(false);
          record(`${caseId}-${routeScenario}`, "blocked", "HOST_CHANGED", ["HOST_CHANGED"], {
            routeScenario,
          });
          return;
        }
        const selection: AgentCaseSelection = {
          id: caseId,
          executionServerId: serverId,
          workspaceId: selectedWorkspace.id,
          cwd: selectedWorkspace.cwd,
          provider: selectedModel.provider,
          model: selectedModel.model,
          ...(useSessionStore.getState().sessions[serverId]?.serverInfo?.features
            ?.hostRemoteAccessPolicy === true
            ? { crossHostOrchestration: true as const }
            : {}),
          ...(caseId.startsWith("cancel-") ? { cancelProbe: true } : {}),
          ...(selectedModel.sourceServerId
            ? { modelSourceServerId: selectedModel.sourceServerId }
            : {}),
          ...(challenge ? { fileChallenge: challenge } : {}),
        };
        if (active.current?.abort === abort) active.current.selection = selection;
        const execute = caseId.startsWith("duplicate-") ? runDuplicateCase : runAgentCase;
        const outcome = await execute(selection, fixture.client, {
          signal: abort.signal,
          runId: uniqueRunId,
          isCurrent,
          onAgentCreated: (agentId) => {
            if (active.current?.abort === abort) {
              active.current.agentId = agentId;
              setAgentReady(true);
            }
          },
          onStage: (stage) => {
            lastConfirmedStage = stage;
            if (active.current?.abort === abort) active.current.lastConfirmedStage = stage;
          },
        });
        if (epoch.current !== next) return;
        active.current = null;
        setRunning(null);
        setAgentReady(false);
        if (!isCurrent()) {
          record(`${caseId}-${routeScenario}`, "blocked", "HOST_CHANGED", ["HOST_CHANGED"], {
            routeScenario,
          });
          return;
        }
        const checkedOutcome =
          outcome.status === "pass" &&
          observedExecutionRoute(
            getHostRuntimeStore().getSnapshot(serverId),
            fixture.client,
            fixture.generation,
          ) !== routeScenario
            ? { status: "blocked" as const, code: "ROUTE_CHANGED", evidence: ["HOST_CHANGED"] }
            : outcome;
        const details = resultDetails({
          execution: alias,
          modelSource: scenario.modelSource,
          selectedModel,
          routeScenario,
          status: checkedOutcome.status,
          hasChallenge: !!challenge,
        });
        details.executionHostId = serverId;
        details.configuredSourceHostId = sourceServerId ?? undefined;
        details.workspaceId = selectedWorkspace.id;
        details.agentId = outcome.agentId ?? undefined;
        details.runId = uniqueRunId;
        details.lastConfirmedStage =
          checkedOutcome.status === "pass" ? "complete" : lastConfirmedStage;
        details.observedRouteBefore = observedRouteBefore;
        details.observedRouteAfter =
          observedExecutionRoute(
            getHostRuntimeStore().getSnapshot(serverId),
            fixture.client,
            fixture.generation,
          ) ?? "unknown";
        const routeEvidence =
          routeScenario === "directTcp" ? "ROUTE_DIRECT_TCP_OBSERVED" : "ROUTE_RELAY_OBSERVED";
        const checkedEvidence =
          checkedOutcome.status === "pass"
            ? [...checkedOutcome.evidence, routeEvidence]
            : checkedOutcome.evidence;
        record(
          `${caseId}-${routeScenario}`,
          checkedOutcome.status,
          checkedOutcome.code,
          checkedEvidence,
          details,
        );
        record(caseId, checkedOutcome.status, checkedOutcome.code, checkedEvidence, details);
        setMessage(
          `${caseId} on ${routeScenario}: ${checkedOutcome.status} (${checkedOutcome.code}). Agent details remain on the execution computer.`,
        );
      })();
    },
    [
      approved,
      fixtures,
      ids,
      loading,
      model,
      pairReady,
      record,
      report.machines,
      routeScenario,
      running,
      workspace,
    ],
  );

  return (
    <View style={styles.content} testID="two-machine-live-runner">
      <Text style={styles.label}>Live acceptance</Text>
      <Text style={styles.note}>
        Each agent case makes one no-tools turn in an explicitly approved disposable workspace. A
        pass requires the selected execution host to report a finished agent and its result. Refresh
        fixture lists after connection or model changes.
      </Text>
      {!pairReady ? (
        <Text style={styles.note}>
          Live agent runs require two online {TARGET_VERSION} hosts, one macOS and one Windows.
        </Text>
      ) : null}
      <Button variant="outline" size="sm" disabled={loading || !!running} onPress={refresh}>
        {loading ? "Loading fixtures…" : "Refresh workspaces and models"}
      </Button>
      <View style={styles.group}>
        <Text style={styles.label}>Installed build identity</Text>
        <Text style={styles.note}>
          Read the actual OS and CPU architecture on each device and calculate SHA-256 from the
          installed artifact. These values are operator supplied; the host handshake only reports
          platform and version.
        </Text>
        <TextInput
          initialValue=""
          onChangeText={setManualEvidenceRef}
          autoCorrect={false}
          autoCapitalize="none"
          placeholder="Opaque evidence record ID"
          accessibilityLabel="Evidence record ID for operator observations"
          style={styles.hashInput}
        />
        <Text style={styles.note}>
          Use 8–48 letters, digits, dots, underscores or hyphens. Keep addresses, paths, tokens and
          raw log content in the separate device evidence record. Use this reference for every
          operator observation, including missing fixtures and installed file identity.
        </Text>
        {(["A", "B"] as const).map((alias) => (
          <View key={alias} style={styles.group}>
            <Text style={styles.note}>
              Computer {alias}:{" "}
              {report.machines.find((machine) => machine.alias === alias)?.platform}, host version{" "}
              {report.machines.find((machine) => machine.alias === alias)?.version ?? "unknown"}
            </Text>
            <Text style={styles.label}>Computer {alias} CPU architecture</Text>
            <View style={styles.row}>
              {(["arm64", "x64", "x86"] as const).map((value) => (
                <Button
                  key={value}
                  variant={architecture[alias] === value ? "default" : "outline"}
                  size="sm"
                  disabled={!!running}
                  onPress={() => setArchitecture((current) => ({ ...current, [alias]: value }))}
                  accessibilityLabel={`Computer ${alias} architecture ${value}`}
                  accessibilityState={{ selected: architecture[alias] === value }}
                >
                  {value}
                </Button>
              ))}
            </View>
            <TextInput
              initialValue=""
              onChangeText={(value) =>
                setArtifactHash((current) => ({ ...current, [alias]: value }))
              }
              autoCorrect={false}
              autoCapitalize="none"
              placeholder="Installed artifact SHA-256"
              accessibilityLabel={`Computer ${alias} installed artifact SHA-256`}
              style={styles.hashInput}
            />
            <Button
              variant="outline"
              size="sm"
              disabled={!!running}
              onPress={() => saveIdentity(alias)}
              accessibilityLabel={`Record computer ${alias} installed artifact identity`}
            >
              Record computer {alias} identity
            </Button>
            {report.machines.find((machine) => machine.alias === alias)?.artifactSha256 ? (
              <Text style={styles.note}>
                SHA-256 recorded ·{" "}
                {report.machines.find((machine) => machine.alias === alias)?.architecture}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
      {(["A", "B"] as const).map((alias) => {
        const fixture = fixtures[alias];
        const selected = fixture?.workspaces.find((entry) => entry.id === workspace[alias]);
        return (
          <View key={alias} style={styles.group}>
            <Text style={styles.label}>Computer {alias} execution fixture</Text>
            <Choice
              label={`Computer ${alias} disposable workspace`}
              value={workspace[alias]}
              disabled={!!running}
              options={fixture?.workspaces ?? []}
              onChange={(id) => {
                setWorkspace((current) => ({ ...current, [alias]: id }));
                setApproved((current) => ({ ...current, [alias]: false }));
              }}
            />
            <Button
              variant={approved[alias] ? "default" : "outline"}
              size="sm"
              disabled={!selected || !!running}
              onPress={() => setApproved((current) => ({ ...current, [alias]: !current[alias] }))}
              accessibilityLabel={`Confirm computer ${alias} selected project is disposable and approved`}
            >
              {approved[alias]
                ? "Disposable project approved for this run"
                : "Confirm selected project is disposable and approved"}
            </Button>
            <Choice
              label={`Computer ${alias} provider and model`}
              value={model[alias]}
              disabled={!!running}
              searchable
              options={(fixture?.models ?? []).map((entry) => ({
                id: `${entry.provider}:${entry.model}`,
                label: entry.label,
              }))}
              onChange={(id) => setModel((current) => ({ ...current, [alias]: id }))}
            />
            <Text style={styles.note}>
              For remote-model cases, prepare {MARKER_FILE_NAME} in this disposable workspace with
              one random 24–128 character line. Its content stays out of the report.
            </Text>
          </View>
        );
      })}
      <View style={styles.group}>
        <Text style={styles.label}>Automated result checks</Text>
        <Choice
          label="Route to execution computer"
          value={routeScenario}
          disabled={!!running}
          options={[
            { id: "directTcp", label: "Observed direct TCP on physical LAN" },
            { id: "relay", label: "Observed encrypted relay" },
          ]}
          onChange={(value) =>
            setRouteScenario(value === "directTcp" || value === "relay" ? value : "")
          }
        />
        <Text style={styles.note}>
          Run each case on both routes. The current runtime connection must report the selected
          route before and after execution.
        </Text>
        {AUTO_CASES.map((scenario) => (
          <View key={scenario.id} style={styles.row}>
            <Text style={styles.note}>
              {scenario.id}:{" "}
              {routeScenario
                ? (report.checks.find((check) => check.id === `${scenario.id}-${routeScenario}`)
                    ?.status ?? "not-run")
                : "choose route"}
            </Text>
            <Button
              variant="outline"
              size="sm"
              disabled={!!running || loading || !pairReady || !routeScenario}
              onPress={() => runCase(scenario.id)}
              accessibilityLabel={`Run ${scenario.id} on ${routeScenario || "selected route"}`}
            >
              {autoCaseButtonLabel(scenario.id, running)}
            </Button>
          </View>
        ))}
        {running ? (
          <Button
            variant="outline"
            size="sm"
            onPress={stop}
            accessibilityLabel={`Cancel active ${running} agent`}
          >
            {agentReady ? "Cancel active agent" : "Stop pending run"}
          </Button>
        ) : null}
      </View>
      <View style={styles.group}>
        <Text style={styles.label}>Device and authorization observations</Text>
        <Text style={styles.note}>
          Perform each step on the installed pair. Record pass only after observing the stated
          result. An operator attestation is not API proof; keep redacted device logs or captures in
          the evidence record. Source controls cannot cause route loss, revocation or app-only
          admission safely.
        </Text>
        <Text style={styles.note}>
          Record a reference for pass, fail, blocked and not-supported; explain the exact failure or
          missing fixture there.
        </Text>
        {MANUAL_CASES.map(([id, instruction]) => (
          <View key={id} style={styles.group}>
            <Text style={styles.note}>
              {id}: {instruction}
            </Text>
            <Text style={styles.note}>
              Recorded: {report.checks.find((check) => check.id === id)?.status ?? "not-run"}
            </Text>
            <View style={styles.row}>
              <Button
                variant="outline"
                size="sm"
                onPress={() => recordManual(id, "pass")}
                accessibilityLabel={`Record observed pass for ${id}`}
              >
                Observed pass
              </Button>
              <Button
                variant="outline"
                size="sm"
                onPress={() => recordManual(id, "fail")}
                accessibilityLabel={`Record observed failure for ${id}`}
              >
                Observed fail
              </Button>
              <Button
                variant="outline"
                size="sm"
                onPress={() => recordManual(id, "blocked")}
                accessibilityLabel={`Record blocked for ${id}`}
              >
                Blocked
              </Button>
              <Button
                variant="outline"
                size="sm"
                onPress={() => recordManual(id, "not-supported")}
                accessibilityLabel={`Record not supported for ${id}`}
              >
                Not supported
              </Button>
            </View>
          </View>
        ))}
      </View>
      {message ? (
        <Text style={styles.note} accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  content: { gap: theme.spacing[4] },
  group: {
    gap: theme.spacing[2],
    padding: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  choice: { gap: theme.spacing[1] },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  hashInput: {
    color: theme.colors.foreground,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing[2],
  },
}));
