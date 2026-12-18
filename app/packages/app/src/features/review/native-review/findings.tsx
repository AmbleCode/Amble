import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  NativeReviewReportSchema,
  type NativeReviewReport,
} from "@getpaseo/protocol/provider-workbench";
import { Button } from "@/components/ui/button";

export interface NativeReviewFindingsProps {
  report?: unknown;
  client: Partial<Pick<DaemonClient, "getCheckoutDiff" | "observeCheckoutDiff">> | null;
  cwd: string;
  active: boolean;
  isCurrent(): boolean;
  onOpenFinding?(finding: NativeReviewReport["findings"][number], report: NativeReviewReport): void;
  onDraftFix?(text: string): Promise<void>;
  size: "sm" | "md";
}
export function NativeReviewFindingsPanel(props: NativeReviewFindingsProps) {
  const parsed = useMemo(() => NativeReviewReportSchema.safeParse(props.report), [props.report]);
  if (!parsed.success) return null;
  return (
    <ScopedFindings
      key={JSON.stringify([props.cwd, parsed.data.id])}
      {...props}
      report={parsed.data}
    />
  );
}
function reviewedCompare(report: NativeReviewReport, remoteBase: boolean) {
  if (report.target.type !== "baseBranch") return { mode: "uncommitted" as const };
  const prefix = remoteBase ? "refs/remotes" : "refs/heads";
  return { mode: "base" as const, comparisonBaseRef: `${prefix}/${report.target.branch}` };
}
function ScopedFindings({
  report,
  client,
  cwd,
  active,
  isCurrent,
  onOpenFinding,
  onDraftFix,
  size,
}: Omit<NativeReviewFindingsProps, "report"> & { report: NativeReviewReport }) {
  const [freshness, setFreshness] = useState<
    "unknown" | "checking" | "current" | "stale" | "unavailable"
  >("unknown");
  const [pending, setPending] = useState(false);
  const [drafted, setDrafted] = useState(false);
  const [draftFailed, setDraftFailed] = useState(false);
  // A branch target is a short name; the diff reader takes the full local or remote ref.
  const [remoteBase, setRemoteBase] = useState(false);
  const actionPending = useRef(false);
  const observationVersion = useRef(0);
  const identity = useMemo(
    () => ({ client, cwd, active, report, isCurrent }),
    [client, cwd, active, report, isCurrent],
  );
  const current = useRef<typeof identity | null>(identity);
  current.current = identity;
  useEffect(() => {
    current.current = identity;
    return () => {
      if (current.current === identity) current.current = null;
    };
  }, [identity]);
  const matches = useCallback(
    (snapshot: Awaited<ReturnType<DaemonClient["getCheckoutDiff"]>>) => {
      if (snapshot.cwd !== cwd || snapshot.error || !snapshot.reviewContext || !report.source)
        return "unavailable" as const;
      const exact =
        snapshot.reviewContext.revision === report.source.revision &&
        report.findings.every((finding) => {
          const observed = report.source!.files.find((file) => file.path === finding.path);
          return (
            observed &&
            snapshot.files.some(
              (file) => file.path === finding.path && file.contentRevision === observed.revision,
            )
          );
        });
      return exact ? ("current" as const) : ("stale" as const);
    },
    [report, cwd],
  );
  useEffect(() => {
    if (
      !active ||
      !report.source ||
      report.target.type === "commit" ||
      !client?.observeCheckoutDiff ||
      !isCurrent()
    )
      return;
    let disposed = false;
    try {
      const observation = client.observeCheckoutDiff(cwd, reviewedCompare(report, remoteBase));
      const apply = (snapshot: Parameters<typeof matches>[0]) => {
        if (!disposed && current.current === identity && isCurrent()) {
          if (snapshot.error && report.target.type === "baseBranch" && !remoteBase) {
            setRemoteBase(true);
            return;
          }
          observationVersion.current++;
          setFreshness(matches(snapshot));
        }
      };
      const fail = () => {
        if (!disposed && current.current === identity && isCurrent()) {
          observationVersion.current++;
          setFreshness("unavailable");
        }
      };
      const unsubscribe = observation.subscribe({
        snapshot: (snapshot) => apply({ ...snapshot, requestId: "native-review-observation" }),
        update: (message) => {
          if (message.type === "checkout_diff_update")
            apply({ ...message.payload, requestId: "native-review-observation" });
        },
        error: fail,
      });
      void observation.ready.catch(fail);
      return () => {
        disposed = true;
        unsubscribe();
        void observation.release().catch(() => {});
      };
    } catch {
      setFreshness("unavailable");
    }
  }, [active, client, report, cwd, identity, isCurrent, matches, remoteBase]);
  const canAct = active && freshness === "current" && report.state === "reported";
  const exactCommit =
    active &&
    report.state === "reported" &&
    report.target.type === "commit" &&
    report.source?.revision === report.target.sha;
  const check = useCallback(async () => {
    if (
      !active ||
      !isCurrent() ||
      !client?.getCheckoutDiff ||
      !report.source ||
      report.target.type === "commit"
    )
      return false;
    const version = observationVersion.current;
    setFreshness("checking");
    try {
      let snapshot = await client.getCheckoutDiff(cwd, reviewedCompare(report, false));
      if (snapshot.error && report.target.type === "baseBranch")
        snapshot = await client.getCheckoutDiff(cwd, reviewedCompare(report, true));
      if (current.current !== identity || !isCurrent() || version !== observationVersion.current)
        return false;
      const result = matches(snapshot);
      setFreshness(result);
      return result === "current";
    } catch {
      if (current.current === identity && isCurrent()) setFreshness("unavailable");
      return false;
    }
  }, [active, isCurrent, client, report, cwd, identity, matches]);
  const draft = useCallback(async () => {
    if ((!canAct && !exactCommit) || !onDraftFix || actionPending.current || !isCurrent()) return;
    actionPending.current = true;
    setPending(true);
    setDraftFailed(false);
    const text = `Review these native ${report.provider} findings against the current source before making changes. Reviewed snapshot: ${report.source!.revision}. Do not post comments or publish.\n\n${report.findings.map((finding) => `${finding.path}${finding.line ? `:${finding.line}` : ""} [${finding.severity}] ${finding.summary}\n${finding.detail}`).join("\n\n")}`;
    try {
      if ((!exactCommit && !(await check())) || current.current !== identity || !isCurrent())
        return;
      await onDraftFix(text);
      if (current.current === identity && isCurrent()) setDrafted(true);
    } catch {
      if (current.current === identity && isCurrent()) setDraftFailed(true);
    } finally {
      actionPending.current = false;
      if (current.current === identity) setPending(false);
    }
  }, [canAct, exactCommit, onDraftFix, isCurrent, report, identity, check]);
  const openFinding = useCallback(
    (finding: NativeReviewReport["findings"][number]) => {
      if ((!canAct && !exactCommit) || !onOpenFinding || actionPending.current || !isCurrent())
        return;
      if (exactCommit) {
        onOpenFinding(finding, report);
        return;
      }
      actionPending.current = true;
      setPending(true);
      void check()
        .then((matched) => {
          if (matched && current.current === identity && isCurrent())
            onOpenFinding(finding, report);
          return undefined;
        })
        .finally(() => {
          actionPending.current = false;
          if (current.current === identity) setPending(false);
        });
    },
    [canAct, exactCommit, onOpenFinding, check, identity, isCurrent, report],
  );
  const pressCheck = useCallback(() => {
    void check();
  }, [check]);
  const pressDraft = useCallback(() => {
    void draft();
  }, [draft]);
  return (
    <View style={styles.section} testID="native-review-findings">
      <ReportSummary report={report} />
      {report.findings.map((finding) => (
        <Finding
          key={finding.id}
          finding={finding}
          report={report}
          size={size}
          onOpen={onOpenFinding ? openFinding : undefined}
          enabled={(canAct || exactCommit) && !!onOpenFinding && !pending}
        />
      ))}
      {report.findings.length ? (
        <>
          {report.target.type !== "commit" ? (
            <>
              <Text
                style={styles.body}
                accessibilityLiveRegion="polite"
                testID="native-review-freshness"
              >
                {freshnessCopy[freshness]}
              </Text>
              <Button
                size={size}
                variant="outline"
                onPress={pressCheck}
                disabled={
                  !active || !client?.getCheckoutDiff || !report.source || freshness === "checking"
                }
              >
                Check reviewed changes
              </Button>
            </>
          ) : null}
          {onDraftFix ? (
            <Button
              size={size}
              variant="outline"
              onPress={pressDraft}
              disabled={(!canAct && !exactCommit) || pending || drafted}
            >
              {drafted ? "Added to draft" : "Add findings to draft"}
            </Button>
          ) : null}
          {draftFailed ? (
            <Text style={styles.body}>
              The findings could not be added to the draft. Try again.
            </Text>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
function ReportSummary({ report }: { report: NativeReviewReport }) {
  return (
    <>
      <Text style={styles.title}>Native review findings</Text>
      <Text style={styles.body}>
        {report.provider} · {reviewStateCopy[report.state]}
      </Text>
      <Text style={styles.body}>Source snapshot: {report.source?.revision ?? "Unavailable"}</Text>
      {report.target.type === "commit" ? (
        <Text style={styles.body}>
          Historical commit {report.target.sha}. Fix requests must check applicability to current
          source before making changes.
        </Text>
      ) : null}
      {report.state === "unstructured" ? (
        <Text style={styles.body}>
          Structured findings are unavailable. Read the native review in the conversation.
        </Text>
      ) : null}
      {report.state === "unavailable" ? (
        <Text style={styles.body}>
          The previous review did not finish in this runtime. Check the conversation before starting
          another review.
        </Text>
      ) : null}
      {report.state === "reported" && !report.findings.length ? (
        <Text style={styles.body}>
          The native provider reported no findings. This is not test evidence.
        </Text>
      ) : null}
    </>
  );
}
const reviewStateCopy = {
  running: "Review running",
  reported: "Reported findings",
  unstructured: "Native review text",
  unavailable: "Review unavailable",
};
const freshnessCopy = {
  unknown: "Check the source snapshot before opening findings or preparing fixes.",
  checking: "Checking reviewed changes…",
  current: "The current diff matches the source snapshot captured at review start.",
  stale: "These findings are stale. The reviewed changes have changed; run another review.",
  unavailable:
    "The reviewed revision could not be verified. Check again when the host is available.",
};
function Finding({
  finding,
  report,
  size,
  onOpen,
  enabled,
}: {
  finding: NativeReviewReport["findings"][number];
  report: NativeReviewReport;
  size: "sm" | "md";
  onOpen: NativeReviewFindingsProps["onOpenFinding"];
  enabled: boolean;
}) {
  const open = useCallback(() => onOpen?.(finding, report), [onOpen, finding, report]);
  return (
    <View style={styles.finding}>
      <Text style={styles.title}>{finding.summary}</Text>
      <Text style={styles.body}>
        {finding.severity === "unknown" ? "Severity not reported" : finding.severity} ·{" "}
        {finding.path}
        {finding.line
          ? `:${finding.line}${finding.endLine && finding.endLine !== finding.line ? `–${finding.endLine}` : ""}`
          : ""}
        {finding.category ? ` · ${finding.category}` : ""}
        {finding.outcome ? ` · ${finding.outcome.replaceAll("_", " ")}` : ""}
      </Text>
      <Text style={styles.body}>{finding.detail}</Text>
      {onOpen ? (
        <Button size={size} variant="outline" onPress={open} disabled={!enabled}>
          Open finding
        </Button>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[3] },
  finding: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, fontWeight: "600" },
  body: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
