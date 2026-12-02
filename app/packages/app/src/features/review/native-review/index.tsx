import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  NativeReviewTargetSchema,
  type NativeReviewTarget,
} from "@getpaseo/protocol/native-review";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { NativeReviewFindingsPanel, type NativeReviewFindingsProps } from "./findings";
export type { NativeReviewFindingsProps } from "./findings";

type NativeReviewClient = Pick<DaemonClient, "nativeReview"> &
  Partial<Pick<DaemonClient, "getCheckoutDiff" | "observeCheckoutDiff">>;
interface Props {
  client: NativeReviewClient | null;
  agentId: string | null;
  workspaceId: string;
  cwd: string;
  active: boolean;
  isCurrent(): boolean;
  onStarted(): void;
  size: "sm" | "md";
  report?: unknown;
  onOpenFinding?: NativeReviewFindingsProps["onOpenFinding"];
  onDraftFix?: NativeReviewFindingsProps["onDraftFix"];
}
const nativeReviewErrorCopy = {
  NATIVE_REVIEW_ACCESS_DENIED:
    "NATIVE_REVIEW_ACCESS_DENIED · AI review requires a Full Access connection to this computer.",
  NATIVE_REVIEW_HOST_UNSUPPORTED:
    "NATIVE_REVIEW_HOST_UNSUPPORTED · Update Amble on the connected computer to use AI review.",
  NATIVE_REVIEW_UNAVAILABLE:
    "NATIVE_REVIEW_UNAVAILABLE · Native review is unavailable for this provider or runtime. Use a conversation with native review support.",
  NATIVE_REVIEW_CAPABILITY_UNKNOWN:
    "NATIVE_REVIEW_CAPABILITY_UNKNOWN · Native review support could not be confirmed. Check availability again before starting.",
  NATIVE_REVIEW_BUSY:
    "NATIVE_REVIEW_BUSY · This conversation is busy or waiting for input. Finish that work, then check availability.",
  NATIVE_REVIEW_REFRESH_REQUIRED:
    "NATIVE_REVIEW_REFRESH_REQUIRED · This review check has expired or changed. Check availability again.",
  NATIVE_REVIEW_SCOPE_CHANGED:
    "NATIVE_REVIEW_SCOPE_CHANGED · The selected workspace or conversation changed. Return to the intended conversation and check availability.",
  NATIVE_REVIEW_TARGET_INVALID:
    "NATIVE_REVIEW_TARGET_INVALID · Complete the selected review target with a valid branch or full commit SHA before trying again.",
  NATIVE_REVIEW_TARGET_UNSUPPORTED:
    "NATIVE_REVIEW_TARGET_UNSUPPORTED · This provider cannot review only uncommitted changes. Choose Compare branch or Commit.",
  NATIVE_REVIEW_START_CANCELLED:
    "NATIVE_REVIEW_START_CANCELLED · The review did not start. Check availability before trying again.",
  NATIVE_REVIEW_START_UNKNOWN:
    "NATIVE_REVIEW_START_UNKNOWN · The start was not confirmed. Inspect this conversation and use its Stop control before trying again.",
} as const;
type NativeReviewErrorCode = keyof typeof nativeReviewErrorCopy;
function knownReviewError(value: unknown, fallback: NativeReviewErrorCode): NativeReviewErrorCode {
  const code = value instanceof Error ? value.message : value;
  return typeof code === "string" && Object.hasOwn(nativeReviewErrorCopy, code)
    ? (code as NativeReviewErrorCode)
    : fallback;
}
interface Attempt {
  owner: object;
  phase: "checking" | "ready" | "starting" | "failed";
  token?: string;
  error?: NativeReviewErrorCode;
}

function reviewTarget(kind: NativeReviewTarget["type"], branch: string, sha: string) {
  if (kind === "baseBranch") return { type: kind, branch };
  if (kind === "commit") return { type: kind, sha };
  return { type: kind };
}

function inspectLabel(busy: boolean, expanded: boolean): string {
  if (busy) return "Checking native review...";
  if (expanded) return "Check review availability";
  return "Run AI review";
}

export function NativeReviewPanel({
  client,
  agentId,
  workspaceId,
  cwd,
  active,
  isCurrent,
  onStarted,
  size,
  report,
  onOpenFinding,
  onDraftFix,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const [kind, setKind] = useState<NativeReviewTarget["type"]>("uncommittedChanges");
  const [branch, setBranch] = useState("");
  const [sha, setSha] = useState("");
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const owner = useMemo(
    () => ({ client, agentId, workspaceId, cwd, active, isCurrent }),
    [client, agentId, workspaceId, cwd, active, isCurrent],
  );
  const live = useRef<object | null>(owner);
  live.current = owner;
  const pending = useRef<object | null>(null);
  useEffect(() => {
    live.current = owner;
    return () => {
      if (live.current === owner) live.current = null;
    };
  }, [owner]);
  const current = useCallback(
    () => live.current === owner && active && isCurrent(),
    [owner, active, isCurrent],
  );
  const value = attempt?.owner === owner ? attempt : null;
  const busy = value?.phase === "checking" || value?.phase === "starting";
  const target = NativeReviewTargetSchema.safeParse(reviewTarget(kind, branch, sha));
  const changesAccessibility = useMemo(() => ({ selected: kind === "uncommittedChanges" }), [kind]);
  const branchAccessibility = useMemo(() => ({ selected: kind === "baseBranch" }), [kind]);
  const commitAccessibility = useMemo(() => ({ selected: kind === "commit" }), [kind]);
  const inspect = useCallback(async () => {
    setExpanded(true);
    if (!current() || pending.current === owner) return;
    if (!client || !agentId) {
      setAttempt({ owner, phase: "failed", error: "NATIVE_REVIEW_UNAVAILABLE" });
      return;
    }
    pending.current = owner;
    setAttempt({ owner, phase: "checking" });
    try {
      const result = await client.nativeReview({ agentId, workspaceId, cwd, action: "inspect" });
      if (current())
        setAttempt(
          result.supported && result.token && !result.error
            ? { owner, phase: "ready", token: result.token }
            : {
                owner,
                phase: "failed",
                error: knownReviewError(result.error, "NATIVE_REVIEW_UNAVAILABLE"),
              },
        );
    } catch (error) {
      if (current())
        setAttempt({
          owner,
          phase: "failed",
          error: knownReviewError(error, "NATIVE_REVIEW_UNAVAILABLE"),
        });
    } finally {
      if (pending.current === owner) pending.current = null;
    }
  }, [client, agentId, workspaceId, cwd, current, owner]);
  const start = useCallback(async () => {
    if (
      !client ||
      !agentId ||
      !current() ||
      pending.current === owner ||
      !value?.token ||
      !target.success
    )
      return;
    pending.current = owner;
    setAttempt({ owner, phase: "starting" });
    try {
      const result = await client.nativeReview({
        agentId,
        workspaceId,
        cwd,
        action: "start",
        token: value.token,
        target: target.data,
      });
      if (!current()) return;
      if (result.turnId && !result.error) {
        onStarted();
        return;
      }
      setAttempt({
        owner,
        phase: "failed",
        error: knownReviewError(result.error, "NATIVE_REVIEW_START_UNKNOWN"),
      });
    } catch (error) {
      if (current())
        setAttempt({
          owner,
          phase: "failed",
          error: knownReviewError(error, "NATIVE_REVIEW_START_UNKNOWN"),
        });
    } finally {
      if (pending.current === owner) pending.current = null;
    }
  }, [client, agentId, workspaceId, cwd, current, owner, value?.token, target, onStarted]);
  const pressInspect = useCallback(() => {
    void inspect();
  }, [inspect]);
  const pressStart = useCallback(() => {
    void start();
  }, [start]);
  const chooseChanges = useCallback(() => setKind("uncommittedChanges"), []);
  const chooseBranch = useCallback(() => setKind("baseBranch"), []);
  const chooseCommit = useCallback(() => setKind("commit"), []);
  return (
    <View style={styles.section} testID="native-review">
      <NativeReviewFindingsPanel
        report={report}
        client={client}
        cwd={cwd}
        active={active}
        isCurrent={isCurrent}
        onOpenFinding={onOpenFinding}
        onDraftFix={onDraftFix}
        size={size}
      />
      <Button
        size={size}
        variant="outline"
        onPress={pressInspect}
        disabled={!active || !agentId || busy}
        testID="native-review-inspect"
      >
        {inspectLabel(busy, expanded)}
      </Button>
      {expanded ? (
        <NativeReviewDetails
          cwd={cwd}
          kind={kind}
          branch={branch}
          sha={sha}
          busy={busy}
          active={active}
          value={value}
          targetValid={target.success}
          size={size}
          changesAccessibility={changesAccessibility}
          branchAccessibility={branchAccessibility}
          commitAccessibility={commitAccessibility}
          chooseChanges={chooseChanges}
          chooseBranch={chooseBranch}
          chooseCommit={chooseCommit}
          setBranch={setBranch}
          setSha={setSha}
          pressStart={pressStart}
        />
      ) : null}
    </View>
  );
}
interface NativeReviewDetailsProps {
  cwd: string;
  kind: NativeReviewTarget["type"];
  branch: string;
  sha: string;
  busy: boolean;
  active: boolean;
  value: Attempt | null;
  targetValid: boolean;
  size: Props["size"];
  changesAccessibility: { selected: boolean };
  branchAccessibility: { selected: boolean };
  commitAccessibility: { selected: boolean };
  chooseChanges(): void;
  chooseBranch(): void;
  chooseCommit(): void;
  setBranch(value: string): void;
  setSha(value: string): void;
  pressStart(): void;
}
function NativeReviewDetails({
  cwd,
  kind,
  branch,
  sha,
  busy,
  active,
  value,
  targetValid,
  size,
  changesAccessibility,
  branchAccessibility,
  commitAccessibility,
  chooseChanges,
  chooseBranch,
  chooseCommit,
  setBranch,
  setSha,
  pressStart,
}: NativeReviewDetailsProps) {
  return (
    <>
      <Text style={styles.body}>
        Review {cwd.split(/[\\/]/).findLast(Boolean) || "this workspace"} in the current
        conversation. Findings appear in chat; review does not verify tests.
      </Text>
      <View style={styles.choices}>
        <Button
          size={size}
          variant="outline"
          onPress={chooseChanges}
          disabled={busy}
          accessibilityState={changesAccessibility}
        >
          Uncommitted changes
        </Button>
        <Button
          size={size}
          variant="outline"
          onPress={chooseBranch}
          disabled={busy}
          accessibilityState={branchAccessibility}
        >
          Compare branch
        </Button>
        <Button
          size={size}
          variant="outline"
          onPress={chooseCommit}
          disabled={busy}
          accessibilityState={commitAccessibility}
        >
          Commit
        </Button>
      </View>
      {kind === "baseBranch" ? (
        <Field
          label="Base branch"
          error={branch && !targetValid ? "Enter a branch name, such as main." : null}
        >
          <FormTextInput
            initialValue={branch}
            onChangeText={setBranch}
            editable={!busy}
            size={size}
            accessibilityLabel="Base branch"
            testID="native-review-branch"
          />
        </Field>
      ) : null}
      {kind === "commit" ? (
        <Field
          label="Commit SHA"
          error={
            sha && !targetValid ? "Enter the full 40 or 64 character lowercase commit SHA." : null
          }
        >
          <FormTextInput
            initialValue={sha}
            onChangeText={setSha}
            editable={!busy}
            size={size}
            accessibilityLabel="Commit SHA"
            testID="native-review-commit"
          />
        </Field>
      ) : null}
      <Text style={styles.body}>Path, pull request and custom review scopes are unavailable.</Text>
      {value?.phase === "ready" ? (
        <>
          {!targetValid ? (
            <Text style={styles.body}>Complete the selected review target to continue.</Text>
          ) : null}
          <Button
            size={size}
            onPress={pressStart}
            disabled={!targetValid || !active}
            testID="native-review-start"
          >
            Start AI review
          </Button>
        </>
      ) : null}
      {value?.phase === "starting" ? (
        <Text style={styles.body} accessibilityLiveRegion="polite">
          Starting review in this conversation...
        </Text>
      ) : null}
      {value?.phase === "failed" ? (
        <Text style={styles.body} accessibilityLiveRegion="polite" testID="native-review-error">
          {nativeReviewErrorCopy[value.error ?? "NATIVE_REVIEW_UNAVAILABLE"]}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[3] },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  body: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
