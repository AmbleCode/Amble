import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  useTestEvidenceStore,
  testEvidenceKey,
  readTestEvidence,
  removeTestEvidence,
  startTestEvidence,
  evidenceFreshness,
  changedContentFingerprint,
  type TestEvidenceClient,
  type TestEvidence,
  type TestFailure,
} from "@/features/verification/project-tests";
import type { ReviewScope, ReviewClient } from "./model";
import type { VerificationRun } from "@/features/verification/verification-runs";
import { styles } from "./styles";

export interface ReviewTestResult {
  result: TestEvidence;
  freshness: "current" | "stale" | "unknown";
  checkedAt: string | null;
}
export function selectReviewTestEvidence(
  latest: ReviewTestResult | null,
  selected: VerificationRun | null,
  requested: boolean,
): ReviewTestResult | null {
  if (!requested) return latest;
  if (!selected?.result) return null;
  return { result: selected.result, freshness: "unknown", checkedAt: null };
}
export function repairDraft(evidence: ReviewTestResult, selected: readonly string[]): string {
  const failures = evidence.result.failures.filter((f) => selected.includes(f.id));
  if (!failures.length) throw new Error("REVIEW_FAILURE_SELECTION_EMPTY");
  return [
    "Investigate these selected test failures and propose a repair. Re-run the relevant tests after any changes.",
    ...(evidence.result.selection ? [`Recorded check: ${evidence.result.selection}`] : []),
    `Command: ${testCommand(evidence.result)}; reporter: ${evidence.result.reporter}; exit status: ${evidence.result.exitCode ?? "unknown"}.`,
    `Evidence: ${evidence.freshness}; finished: ${evidence.result.finishedAt ?? "not reported"}.`,
    `Tested revision: ${evidence.result.before?.revision ?? "unknown"}; content identity: ${evidence.result.before?.content ?? "unknown"}.`,
    ...failures.map((f) => `- ${f.label}${f.file ? ` (${f.file})` : ""}`),
    "Full failure output remains in the Tests terminal. This draft has not been sent.",
  ].join("\n");
}
function evidenceClient(client: ReviewClient | null): TestEvidenceClient | null {
  const candidate = client as (ReviewClient & Partial<TestEvidenceClient>) | null;
  return candidate &&
    typeof candidate.readFile === "function" &&
    typeof candidate.createTerminal === "function" &&
    typeof candidate.deleteFileEntry === "function"
    ? (candidate as TestEvidenceClient)
    : null;
}

export async function withTerminalOutcome(
  gateway: Pick<TestEvidenceClient, "listTerminals">,
  cwd: string,
  workspaceId: ReviewScope["workspaceId"],
  terminalId: string,
  result: TestEvidence | null,
  readAgain: () => Promise<TestEvidence | null>,
): Promise<TestEvidence | null> {
  if (result?.status !== "running" || typeof gateway.listTerminals !== "function") return result;
  try {
    const terminals = await gateway.listTerminals(cwd, undefined, { workspaceId });
    if (terminals.terminals.some((terminal) => terminal.id === terminalId)) return result;
    // The run can finish between the receipt read and the terminal list. The receipt is written
    // before the terminal closes, so read it again before calling the outcome unknown.
    const settled = await readAgain();
    if (settled?.status !== "running") return settled;
    // Missing terminal is an unknown UI outcome, never an invented success or saved finish.
    return { ...result, status: "unknown", finishedAt: new Date().toISOString() };
  } catch {
    return null;
  }
}

export function useReviewTestEvidence(
  client: ReviewClient | null,
  scope: ReviewScope,
  visible: boolean,
  history?: {
    capture(
      run: import("@/features/verification/project-tests").TestEvidenceRun,
      result: TestEvidence,
    ): Promise<boolean>;
    selected: VerificationRun | null;
    selectedId: string | null;
  },
) {
  const { serverId, cwd, workspaceId } = scope;
  const scopedOwner = useMemo(() => ({ serverId, cwd, workspaceId }), [serverId, cwd, workspaceId]);
  const record = useTestEvidenceStore((state) => state.records[testEvidenceKey(scope)]);
  const run = record?.run;
  const finishedAt = record?.result?.finishedAt;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const active = useRef(0);
  const pending = useRef(false);
  const invalidate = useCallback(() => {
    active.current++;
  }, []);
  const gateway = evidenceClient(client);
  const captureHistory = history?.capture;
  useEffect(() => {
    const generation = ++active.current;
    pending.current = false;
    setBusy(false);
    setError(false);
    let stopped = false,
      reading = false;
    const read = async () => {
      if (!visible || !gateway || !run || reading) return;
      reading = true;
      try {
        if (finishedAt) {
          if (captureHistory) {
            const receipt = await readTestEvidence(gateway, cwd, run);
            if (receipt && !stopped && active.current === generation)
              await captureHistory(run, receipt);
          }
          return;
        }
        const receiptResult = await readTestEvidence(gateway, cwd, run);
        const result = await withTerminalOutcome(
          gateway,
          cwd,
          workspaceId,
          run.terminalId,
          receiptResult,
          () => readTestEvidence(gateway, cwd, run),
        );
        if (stopped || active.current !== generation) return;
        if (result) {
          setError(false);
          useTestEvidenceStore.getState().received(scopedOwner, run.runId, result);
          if (result.finishedAt) {
            useTestEvidenceStore
              .getState()
              .checked(scopedOwner, run.runId, result.after, result.finishedAt);
            // The history owner removes this exact receipt only after durable storage.
          }
          // Current results remain prompt. Only cleanup waits for durable historical metadata.
          // A vanished terminal has an unknown outcome: persist the real receipt, never a synthetic finish time.
          if (captureHistory && receiptResult) await captureHistory(run, receiptResult);
        } else setError(true);
      } finally {
        reading = false;
      }
    };
    void read();
    const timer = visible && run && !finishedAt ? setInterval(() => void read(), 1500) : null;
    return () => {
      stopped = true;
      invalidate();
      if (timer) clearInterval(timer);
    };
  }, [
    gateway,
    cwd,
    workspaceId,
    scopedOwner,
    visible,
    run,
    finishedAt,
    invalidate,
    captureHistory,
  ]);
  useEffect(() => {
    if (!visible || !client || !run || typeof client.observeCheckoutDiff !== "function") return;
    let disposed = false;
    const observe = client.observeCheckoutDiff(cwd, {
      mode: "uncommitted",
    });
    const apply = (payload: Parameters<typeof changedContentFingerprint>[0]) => {
      if (!disposed) {
        const fingerprint = changedContentFingerprint(payload);
        setError(fingerprint === null);
        useTestEvidenceStore.getState().observed(scopedOwner, run.runId, fingerprint);
      }
    };
    const unsubscribe = observe.subscribe({
      snapshot: apply,
      update: (message) => {
        if (message.type === "checkout_diff_update") apply(message.payload);
      },
      error: () => {
        if (!disposed) {
          setError(true);
          useTestEvidenceStore.getState().observed(scopedOwner, run.runId, null);
        }
      },
    });
    void observe.ready.catch(() => {
      if (!disposed) {
        setError(true);
        useTestEvidenceStore.getState().observed(scopedOwner, run.runId, null);
      }
    });
    return () => {
      disposed = true;
      unsubscribe();
      void observe.release().catch(() => {});
    };
  }, [client, cwd, scopedOwner, visible, run]);
  const checkContent = useCallback(async () => {
    if (!client || !gateway || !run || !finishedAt || !visible || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(false);
    const generation = active.current,
      runId = run.runId;
    try {
      const contentRun = await startTestEvidence({
        client: gateway,
        cwd,
        workspaceId,
        runId: randomUUID().replace(/-/g, ""),
        reporter: "npm-exit",
        identityOnly: true,
      });
      for (let attempt = 0; attempt < 20 && generation === active.current; attempt++) {
        const result = await readTestEvidence(gateway, cwd, contentRun);
        if (generation !== active.current) return;
        if (result?.finishedAt) {
          const diff = await client.getCheckoutDiff(cwd, { mode: "uncommitted" }).catch(() => null);
          if (generation !== active.current) return;
          useTestEvidenceStore
            .getState()
            .checked(
              scopedOwner,
              runId,
              result.after,
              result.finishedAt,
              diff ? changedContentFingerprint(diff) : null,
            );
          void removeTestEvidence(gateway, cwd, contentRun).catch(() => {});
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      if (generation === active.current) {
        useTestEvidenceStore.getState().checked(scopedOwner, runId, null);
        setError(true);
      }
    } catch {
      if (generation === active.current) {
        useTestEvidenceStore.getState().checked(scopedOwner, runId, null);
        setError(true);
      }
    } finally {
      if (generation === active.current) {
        pending.current = false;
        setBusy(false);
      }
    }
  }, [client, gateway, run, finishedAt, visible, cwd, workspaceId, scopedOwner]);
  let freshness: ReviewTestResult["freshness"] = record?.result
    ? evidenceFreshness(record.result, record.current)
    : "unknown";
  if (record?.observationUnavailable || !client) freshness = "unknown";
  if (record?.changed) freshness = "stale";
  const latestEvidence: ReviewTestResult | null = record?.result
    ? {
        result: record.result,
        freshness,
        checkedAt: record.checkedAt,
      }
    : null;
  const historical = Boolean(history?.selectedId);
  const evidence = selectReviewTestEvidence(latestEvidence, history?.selected ?? null, historical);
  return {
    evidence,
    historical,
    started: Boolean(record),
    busy,
    error,
    checkContent,
    supported: Boolean(gateway) && !historical,
  };
}
export function ReviewTestEvidence({
  state,
  onRepair,
  disabled,
  showHeading = true,
}: {
  state: ReturnType<typeof useReviewTestEvidence>;
  onRepair?: (text: string) => Promise<void>;
  disabled: boolean;
  showHeading?: boolean;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const [repairing, setRepairing] = useState(false);
  const [feedback, setFeedback] = useState("");
  const generation = useRef(0);
  const evidence = state.evidence;
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  useEffect(() => {
    invalidate();
    setSelected([]);
    setFeedback("");
    setRepairing(false);
    return invalidate;
  }, [evidence?.result.runId, invalidate]);
  const addFailuresToDraft = useCallback(async () => {
    if (!evidence || !selected.length || !onRepair || repairing) return;
    const current = generation.current;
    setRepairing(true);
    try {
      await onRepair(repairDraft(evidence, selected));
      if (current === generation.current) setFeedback("Added to your unsent draft.");
    } catch {
      if (current === generation.current)
        setFeedback("REVIEW_REPAIR_DRAFT_UNAVAILABLE · Unable to add the failures to your draft.");
    } finally {
      if (current === generation.current) setRepairing(false);
    }
  }, [evidence, selected, onRepair, repairing]);
  const pressRepair = useCallback(() => {
    void addFailuresToDraft();
  }, [addFailuresToDraft]);
  const checkContent = state.checkContent;
  const pressContentCheck = useCallback(() => {
    void checkContent();
  }, [checkContent]);
  const toggleFailure = useCallback(
    (id: string) =>
      setSelected((previous) =>
        previous.includes(id)
          ? previous.filter((selectedId) => selectedId !== id)
          : [...previous, id],
      ),
    [],
  );
  return (
    <View style={styles.section} testID="review-test-evidence">
      {showHeading ? <Text style={styles.heading}>Project tests</Text> : null}
      <Text style={styles.body}>
        Runs started from Tests in the app preview toolbar appear here. That button is on desktop
        and tablet screens while a native app preview is open.
      </Text>
      {!evidence ? (
        <Text style={styles.body}>
          {state.started
            ? "Result not reported yet. The Tests terminal may still be running or may have been stopped."
            : "No test run captured on this device for this workspace."}
        </Text>
      ) : (
        <>
          <ReviewOutcomeSummary evidence={evidence} />
          <ReviewContentCheck
            state={state}
            size={size}
            disabled={disabled}
            onPress={pressContentCheck}
          />
          {evidence.result.failures.map((failure) => (
            <ReviewFailureRow
              key={failure.id}
              failure={failure}
              selected={selected.includes(failure.id)}
              size={size}
              disabled={disabled || repairing}
              onToggle={toggleFailure}
            />
          ))}
          {onRepair && evidence.result.failures.length ? (
            <Button
              size={size}
              variant="outline"
              disabled={disabled || repairing || !selected.length}
              onPress={pressRepair}
              testID="review-test-repair"
            >
              {repairing ? "Adding..." : "Add selected failures to draft"}
            </Button>
          ) : null}
        </>
      )}
      {state.error ? (
        <Text style={styles.body}>
          PROJECT_TESTS_EVIDENCE_UNAVAILABLE · Evidence could not be read. Check the Tests terminal;
          no success is inferred.
        </Text>
      ) : null}
      <Text style={styles.body}>
        Up to 20 failures. Full output stays in Tests; HTTP checks do not verify tests.
      </Text>
      {feedback ? (
        <Text style={styles.body} accessibilityLiveRegion="polite">
          {feedback}
        </Text>
      ) : null}
    </View>
  );
}

function ReviewContentCheck({
  state,
  size,
  disabled,
  onPress,
}: {
  state: ReturnType<typeof useReviewTestEvidence>;
  size: "sm" | "md";
  disabled: boolean;
  onPress(): void;
}) {
  return (
    <>
      {state.evidence?.result.finishedAt && !state.historical ? (
        <Button
          size={size}
          variant="outline"
          disabled={disabled || state.busy || !state.supported}
          onPress={onPress}
          testID="review-test-content-check"
        >
          {state.busy ? "Checking content..." : "Check tested content"}
        </Button>
      ) : null}
      {!state.supported && !state.historical ? (
        <Text style={styles.body}>Content recheck unavailable with this connection.</Text>
      ) : null}
    </>
  );
}

function testCommand(result: TestEvidence): string {
  return result.selection ? "project-local Playwright (selected file)" : "npm test";
}
function ReviewOutcomeSummary({ evidence }: { evidence: ReviewTestResult }) {
  return (
    <>
      {evidence.result.selection ? (
        <Text style={styles.body} testID="review-recorded-check">
          Recorded check: {evidence.result.selection}
        </Text>
      ) : null}
      <Text style={styles.body} accessibilityLiveRegion="polite">
        {evidence.result.status} · {testCommand(evidence.result)} · exit{" "}
        {evidence.result.exitCode ?? "unknown"} · {evidence.result.reporter}
      </Text>
      <Text style={styles.body}>
        {evidence.result.counts
          ? `${evidence.result.counts.passed} passed · ${evidence.result.counts.failed} failed · ${evidence.result.counts.skipped} skipped · ${evidence.result.counts.total} total`
          : "Test counts unknown. Process exit status does not establish individual test counts."}
      </Text>
      <Text style={styles.body}>
        Content: {evidence.freshness}
        {evidence.checkedAt ? ` as of ${new Date(evidence.checkedAt).toLocaleString()}` : ""}.
        Refresh after edits. Identity covers tracked and non-ignored project files within the
        recorded bounds; ignored files and external dependencies are excluded.
      </Text>
      <Text style={styles.body}>
        Tested revision: {evidence.result.before?.revision ?? "unknown"}
      </Text>
    </>
  );
}
function ReviewFailureRow({
  failure,
  selected,
  size,
  disabled,
  onToggle,
}: {
  failure: TestFailure;
  selected: boolean;
  size: "sm" | "md";
  disabled: boolean;
  onToggle(id: string): void;
}) {
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  const toggle = useCallback(() => onToggle(failure.id), [onToggle, failure.id]);
  return (
    <View style={styles.resultRow}>
      <Button
        size={size}
        variant="outline"
        disabled={disabled}
        accessibilityState={accessibilityState}
        onPress={toggle}
        accessibilityLabel={`Select ${failure.label}`}
      >
        {selected ? "Selected" : "Select"}
      </Button>
      <Text style={styles.resultName}>
        {failure.label}
        {failure.file ? ` · ${failure.file}` : ""}
      </Text>
    </View>
  );
}
