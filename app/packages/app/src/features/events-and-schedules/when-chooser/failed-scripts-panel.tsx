import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type {
  EventResponsibilityClaim,
  EventResponsibilityScope,
  EventResponsibilitySnapshot,
} from "@getpaseo/protocol/event-responsibilities";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { whenChooserResources } from "@/i18n/resources/when-chooser";
import {
  classifyResponsibilityError,
  responsibilityAvailabilityKey,
  type ResponsibilityFailureKind,
} from "./model";

export interface EventResponsibilityClient {
  eventResponsibilitySnapshot(
    scope: EventResponsibilityScope,
  ): Promise<EventResponsibilitySnapshot>;
  eventResponsibilitySetEnabled(
    input: EventResponsibilityScope & { enabled: boolean },
  ): Promise<EventResponsibilitySnapshot>;
  eventResponsibilityClaim(
    input: EventResponsibilityScope & { proposalId: string },
  ): Promise<EventResponsibilityClaim>;
}

type T = ReturnType<typeof useTranslation>["t"];
const DEFAULTS: Record<string, string> = whenChooserResources.en;
const tx = (t: T, key: string, values?: Record<string, unknown>) =>
  t(`whenChooser.${key}`, { defaultValue: DEFAULTS[key] ?? key, ...values });

const FAILURE_KEY: Record<ResponsibilityFailureKind, string> = {
  denied: "scriptFailDenied",
  unavailable: "scriptFailUnavailable",
  unknown: "scriptFailUnknown",
  alreadyHandedOff: "scriptFailAlreadyClaimed",
  storageFailed: "scriptFailStorage",
  failed: "scriptFailGeneric",
};

export interface FailedScriptsPanelProps {
  client: EventResponsibilityClient | null;
  supported: boolean;
  scope: EventResponsibilityScope;
  scriptLabel: string;
}

/**
 * Reuses the existing connected-session `eventResponsibilities` host requests.
 * Watching defaults off, never starts an agent automatically, and claiming a proposal
 * only hands off review context through the existing claim endpoint.
 */
export function FailedScriptsPanel({
  client,
  supported,
  scope,
  scriptLabel,
}: FailedScriptsPanelProps) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [snapshot, setSnapshot] = useState<EventResponsibilitySnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ kind: ResponsibilityFailureKind; code: string } | null>(
    null,
  );
  const [claimed, setClaimed] = useState<EventResponsibilityClaim | null>(null);
  const generation = useRef(0);

  const scopeKey = `${scope.projectId}\0${scope.workspaceId}\0${scope.scriptName}`;

  const load = useCallback(() => {
    const mine = ++generation.current;
    if (!supported || !client) {
      setSnapshot(null);
      setPhase("ready");
      return;
    }
    setPhase("loading");
    setFailure(null);
    void (async () => {
      try {
        const next = await client.eventResponsibilitySnapshot(scope);
        if (mine !== generation.current) return;
        setSnapshot(next);
        setPhase("ready");
      } catch (error) {
        if (mine !== generation.current) return;
        setFailure(classifyResponsibilityError(error));
        setPhase("error");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `scopeKey` uniquely identifies `scope`.
  }, [client, scopeKey, supported]);

  useEffect(() => {
    setClaimed(null);
    load();
    return () => {
      generation.current += 1;
    };
  }, [load]);

  const toggle = useCallback(
    (enabled: boolean) => {
      if (!client || busy) return;
      const mine = generation.current;
      setBusy(true);
      setFailure(null);
      void (async () => {
        try {
          const next = await client.eventResponsibilitySetEnabled({ ...scope, enabled });
          if (mine !== generation.current) return;
          setSnapshot(next);
        } catch (error) {
          if (mine !== generation.current) return;
          setFailure(classifyResponsibilityError(error));
        } finally {
          if (mine === generation.current) setBusy(false);
        }
      })();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `scopeKey` uniquely identifies `scope`.
    [busy, client, scopeKey],
  );

  const claimProposal = useCallback(
    (proposalId: string) => {
      if (!client || busy) return;
      const mine = generation.current;
      setBusy(true);
      setFailure(null);
      void (async () => {
        try {
          const result = await client.eventResponsibilityClaim({ ...scope, proposalId });
          if (mine !== generation.current) return;
          setClaimed(result);
          const refreshed = await client.eventResponsibilitySnapshot(scope);
          if (mine !== generation.current) return;
          setSnapshot(refreshed);
        } catch (error) {
          if (mine !== generation.current) return;
          setFailure(classifyResponsibilityError(error));
        } finally {
          if (mine === generation.current) setBusy(false);
        }
      })();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `scopeKey` uniquely identifies `scope`.
    [busy, client, scopeKey],
  );

  const statusText = useMemo(
    () => (snapshot ? tx(t, responsibilityAvailabilityKey(snapshot.availability)) : ""),
    [snapshot, t],
  );

  if (!supported || !client) {
    return (
      <Text accessibilityRole="alert" style={styles.hint} testID="when-chooser-scripts-unavailable">
        {tx(t, "scriptUnavailableHost")}
      </Text>
    );
  }

  if (phase === "loading") {
    return (
      <Text style={styles.hint} testID="when-chooser-scripts-loading">
        {tx(t, "scriptLoading")}
      </Text>
    );
  }

  if (phase === "error") {
    return (
      <View style={styles.stack} testID="when-chooser-scripts-error">
        <Text accessibilityRole="alert" style={styles.error}>
          {failure
            ? tx(t, FAILURE_KEY[failure.kind], { code: failure.code })
            : tx(t, "scriptFailGeneric", { code: "event_responsibility_unavailable" })}
        </Text>
        <Button size="sm" variant="outline" style={styles.start} onPress={load}>
          {tx(t, "retry")}
        </Button>
      </View>
    );
  }

  if (!snapshot) return null;

  return (
    <View style={styles.stack} testID="when-chooser-scripts-panel">
      <View style={styles.toggleRow}>
        <View style={styles.toggleCopy}>
          <Text style={styles.label}>{scriptLabel}</Text>
          <Text style={styles.hint}>{statusText}</Text>
        </View>
        <Switch
          accessibilityLabel={tx(t, "scriptToggleLabel", { script: scriptLabel })}
          value={snapshot.enabled}
          disabled={busy}
          onValueChange={toggle}
          testID="when-chooser-script-toggle"
        />
      </View>
      <Text style={styles.hint}>{tx(t, "scriptMonitoringNote")}</Text>
      {snapshot.offlinePolicy ? <Text style={styles.hint}>{snapshot.offlinePolicy}</Text> : null}
      {failure ? (
        <Text accessibilityRole="alert" style={styles.error} testID="when-chooser-scripts-failure">
          {tx(t, FAILURE_KEY[failure.kind], { code: failure.code })}
        </Text>
      ) : null}
      {claimed ? (
        <View style={styles.claimedCard} testID="when-chooser-script-claimed">
          <Text style={styles.label}>{tx(t, "scriptClaimedTitle")}</Text>
          <Text selectable style={styles.promptText}>
            {claimed.prompt}
          </Text>
        </View>
      ) : null}
      <Text style={styles.sectionTitle}>{tx(t, "scriptProposalsTitle")}</Text>
      {snapshot.proposals.length === 0 ? (
        <Text style={styles.hint} testID="when-chooser-scripts-empty">
          {tx(t, "scriptProposalsEmpty")}
        </Text>
      ) : (
        snapshot.proposals.map((proposal) => (
          <ProposalRow
            key={proposal.id}
            id={proposal.id}
            exitCode={proposal.exitCode}
            state={proposal.state}
            busy={busy}
            onClaim={claimProposal}
          />
        ))
      )}
    </View>
  );
}

function ProposalRow({
  id,
  exitCode,
  state,
  busy,
  onClaim,
}: {
  id: string;
  exitCode: number;
  state: "review" | "handed_off";
  busy: boolean;
  onClaim(proposalId: string): void;
}) {
  const { t } = useTranslation();
  const handleClaim = useCallback(() => onClaim(id), [id, onClaim]);
  return (
    <View style={styles.proposalCard} testID={`when-chooser-proposal-${id}`}>
      <View style={styles.proposalInfo}>
        <Text style={styles.label}>{tx(t, "scriptProposalExit", { code: exitCode })}</Text>
        <Text style={styles.hint}>
          {tx(t, state === "handed_off" ? "scriptProposalHandedOff" : "scriptProposalReview")}
        </Text>
      </View>
      {state === "review" ? (
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onPress={handleClaim}
          testID={`when-chooser-proposal-claim-${id}`}
        >
          {tx(t, "scriptProposalClaim")}
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3] },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[3],
  },
  toggleCopy: { flex: 1, gap: theme.spacing[1] },
  sectionTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  error: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
  },
  start: { alignSelf: "flex-start" },
  claimedCard: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[3],
    gap: theme.spacing[2],
    backgroundColor: theme.colors.surface1,
  },
  promptText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  proposalCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[3],
  },
  proposalInfo: { flex: 1, gap: theme.spacing[1] },
}));
