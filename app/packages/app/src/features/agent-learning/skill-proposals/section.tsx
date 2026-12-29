import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { HostSkillCompare, type SkillComparePort } from "@/features/agent-learning/skill-compare";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";
import {
  openSkillProposalsModel,
  type SkillProposalsModel,
  type SkillProposalsPort,
  type SkillProposalsState,
} from "./model";

const DIFF_MARK = { add: "+", del: "-", ctx: " " } as const;
const ACTION_LABEL = { create: "Add", patch: "Change", archive: "Remove" } as const;

/**
 * Skills that agents proposed, waiting for the owner. Only the owner of this computer sees it;
 * an agent can queue a proposal but never decide one (ADR-0198).
 */
export function SkillProposalsSection({ serverId }: { serverId: string }) {
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const owner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  if (!client || !connected || !owner) return null;
  return <ProposalsBody key={serverId} serverId={serverId} />;
}

function ProposalsBody({ serverId }: { serverId: string }) {
  const client = useHostRuntimeClient(serverId);
  const clientRef = useRef(client);
  clientRef.current = client;
  // Constructed once per mount; the port reads the live client, so a reconnect never rebuilds it.
  const [model] = useState<SkillProposalsModel>(() => {
    const port: SkillProposalsPort = (operation) => {
      const active = clientRef.current;
      if (!active) return Promise.reject(new Error("SKILL_PROPOSALS_OFFLINE"));
      return active.skillProposals(operation);
    };
    return openSkillProposalsModel(port);
  });
  useEffect(() => {
    void model.refresh();
    return () => model.close();
  }, [model]);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const approve = useCallback(() => void model.approve(), [model]);
  const reject = useCallback(() => void model.reject(), [model]);
  const acknowledge = useCallback((value: boolean) => model.setAcknowledged(value), [model]);

  if (state.load.status === "loaded" && state.load.proposals.length === 0 && !state.error)
    return null;

  if (state.open.status === "review") {
    const { review, acknowledged } = state.open;
    return (
      <SettingsSection
        title={`Review: ${review.proposal.skillName}`}
        testID="skill-proposal-review"
      >
        <SettingsCard>
          <SettingsRow
            label={`${ACTION_LABEL[review.proposal.action]} ${review.proposal.scope} skill`}
            hint={review.proposal.rationale}
            error={state.error ?? undefined}
          />
          <View style={settingsStyles.row}>
            <View style={settingsStyles.rowContent}>
              {review.diff.lines.slice(0, 200).map((line, index) => (
                <Text
                  // eslint-disable-next-line react/no-array-index-key -- diff lines have no identity
                  key={index}
                  selectable
                  style={settingsStyles.rowHint}
                >{`${DIFF_MARK[line.type]} ${line.text}`}</Text>
              ))}
            </View>
          </View>
          {review.references.map((file) => (
            <SettingsRow key={file.path} label={file.path} hint={file.content.slice(0, 600)} />
          ))}
          {review.scan.requiresAcknowledgement ? (
            <View style={settingsStyles.row} testID="skill-proposal-scan">
              <View>
                <Text style={settingsStyles.rowTitle}>
                  {review.scan.status === "unscanned"
                    ? "The skill guard could not scan this proposal."
                    : "The skill guard flagged this proposal."}
                </Text>
                <Text style={settingsStyles.rowHint}>
                  Findings are advisory and come from a static text scan, not a sandbox.
                </Text>
                {review.scan.findings.slice(0, 20).map((finding, index) => (
                  // eslint-disable-next-line react/no-array-index-key -- findings have no identity
                  <Text key={index} selectable style={settingsStyles.rowHint}>
                    {finding.path ? `${finding.path}: ` : ""}
                    {finding.message}
                  </Text>
                ))}
              </View>
            </View>
          ) : null}
          {review.stale ? (
            <SettingsRow
              label="This proposal is out of date"
              hint="The skill changed after it was proposed. Reject it and ask the agent to propose again."
            />
          ) : null}
          {review.proposal.action !== "archive" &&
          review.proposal.status === "pending" &&
          !review.stale ? (
            <View style={settingsStyles.row}>
              <ProposalCompare
                key={review.proposal.proposalId}
                serverId={serverId}
                proposalId={review.proposal.proposalId}
              />
            </View>
          ) : null}
          {review.scan.requiresAcknowledgement && !review.stale ? (
            <SettingsRow label="I reviewed the diff and the skill guard findings">
              <Switch
                value={acknowledged}
                onValueChange={acknowledge}
                disabled={state.busy}
                accessibilityLabel="I reviewed the diff and the skill guard findings"
                testID="skill-proposal-acknowledge"
              />
            </SettingsRow>
          ) : null}
          <View style={settingsStyles.row}>
            <Button size={size} variant="outline" onPress={model.closeReview} disabled={state.busy}>
              Back
            </Button>
            <Button size={size} variant="outline" onPress={reject} disabled={state.busy}>
              Reject
            </Button>
            <Button
              size={size}
              onPress={approve}
              disabled={!state.canApprove}
              loading={state.busy}
              testID="skill-proposal-approve"
            >
              Approve
            </Button>
          </View>
        </SettingsCard>
      </SettingsSection>
    );
  }

  return (
    <SettingsSection title="Skills proposed by agents" testID="skill-proposals">
      <SettingsCard>
        {renderList(state, model)}
        {state.error ? <SettingsRow label="Something went wrong" error={state.error} /> : null}
      </SettingsCard>
    </SettingsSection>
  );
}

function ProposalCompare({ serverId, proposalId }: { serverId: string; proposalId: string }) {
  const load = useCallback(
    async (port: SkillComparePort) => {
      const result = await port.request({ action: "proposal", proposalId });
      if (result.type !== "proposal") throw new Error("BOT_SKILL_COMPARE_UNAVAILABLE");
      return result;
    },
    [proposalId],
  );
  return <HostSkillCompare serverId={serverId} load={load} />;
}

function ProposalRow({
  model,
  proposalId,
  title,
  hint,
  disabled,
}: {
  model: SkillProposalsModel;
  proposalId: string;
  title: string;
  hint: string;
  disabled: boolean;
}) {
  const open = useCallback(() => void model.openReview(proposalId), [model, proposalId]);
  return (
    <SettingsRow label={title} hint={hint} testID={`skill-proposal-${proposalId}`}>
      <Button size="sm" variant="outline" onPress={open} disabled={disabled}>
        Review
      </Button>
    </SettingsRow>
  );
}

function renderList(state: SkillProposalsState, model: SkillProposalsModel) {
  if (state.load.status === "loading") return <SettingsRow label="Loading proposals" />;
  if (state.load.status === "failed")
    return <SettingsRow label="Proposals unavailable" hint={state.load.message} />;
  return state.load.proposals.map((proposal) => (
    <ProposalRow
      key={proposal.proposalId}
      model={model}
      disabled={state.open.status === "loading"}
      proposalId={proposal.proposalId}
      title={proposal.skillName}
      hint={`${proposal.status}: ${proposal.rationale}`}
    />
  ));
}
