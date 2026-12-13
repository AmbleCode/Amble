import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import type { BotLearningProposal } from "@getpaseo/protocol/bot-knowledge";
import { Button } from "@/components/ui/button";
import { requestBotsKnowledge, supportsBotsKnowledge } from "../host-capabilities";
import type { Dot, DotChat } from "../model";
import { tx } from "../review-delegate";
import { styles } from "../styles";
import { proposalDiff, proposalDiffPrefix, PROPOSAL_DIFF_LIMIT } from "./proposal-diff";

/**
 * What a Bot proposed, under its `propose_bot_learning` call: its own words, what would be added or
 * changed, and the way to the existing review. The card never approves, applies or publishes
 * anything; those answers stay where they already live, under the Bot's Memory and Skills.
 */
export function BotsProposalCard({
  serverId,
  agentId,
  chat,
  dot,
  proposal,
  active,
}: {
  serverId: string;
  agentId: string;
  chat: DotChat;
  dot: Dot;
  proposal: BotLearningProposal;
  active: boolean;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [live, setLive] = useState<BotLearningProposal | null>(null);
  const [before, setBefore] = useState<string | null>(null);
  const supported = supportsBotsKnowledge(serverId);
  // What is true now, not only what the call said: a decision made since it ran is drawn as such.
  useEffect(() => {
    if (!expanded || !active || live || !supported) return;
    let cancelled = false;
    requestBotsKnowledge(serverId, { action: "snapshot", agentId })
      .then((result) => {
        if (cancelled || result.type !== "snapshot") return undefined;
        const current = result.snapshot.proposals.find((row) => row.id === proposal.id);
        if (current) setLive(current);
        if (proposal.kind !== "memory") return undefined;
        // A memory proposal with the same title is changing that memory; show what it replaces.
        const existing = result.snapshot.memories.find(
          (row) => !row.deleted && row.title === proposal.title,
        );
        if (existing) setBefore(existing.text);
        return undefined;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [
    expanded,
    active,
    live,
    supported,
    serverId,
    agentId,
    proposal.id,
    proposal.kind,
    proposal.title,
  ]);
  const decision = live?.decision ?? proposal.decision;
  const diff = useMemo(
    () => (expanded ? proposalDiff(before, proposal.content) : null),
    [expanded, before, proposal.content],
  );
  // A key that survives reordering: the line's own text, plus which repeat of it this is.
  const diffRows = useMemo(() => {
    const seen = new Map<string, number>();
    return (diff?.lines ?? []).slice(0, PROPOSAL_DIFF_LIMIT).map((line) => {
      const base = `${line.change}\u0000${line.text}`;
      const nth = (seen.get(base) ?? 0) + 1;
      seen.set(base, nth);
      return { change: line.change, text: line.text, key: `${nth}\u0000${base}` };
    });
  }, [diff]);
  const toggle = useCallback(() => setExpanded((value) => !value), []);
  const review = useCallback(() => {
    router.push({
      pathname: "/dots",
      params: {
        specialist: dot.id,
        conversation: chat.draftId,
        panel: proposal.kind === "skill" ? "skills" : "memory",
      },
    });
  }, [chat.draftId, dot.id, proposal.kind]);
  const status =
    decision === "approved"
      ? tx(t, "approvedReview")
      : decision === "declined"
        ? tx(t, "declinedReview")
        : tx(t, "waitingReview");
  return (
    <View style={styles.card} testID="bot-proposal-card">
      <Text style={styles.muted}>
        {proposal.kind === "skill" ? tx(t, "proposedSkill") : tx(t, "proposedMemory")}
      </Text>
      <Text style={styles.title} numberOfLines={3}>
        {proposal.title}
      </Text>
      <Text style={styles.muted}>{status}</Text>
      <View style={styles.row}>
        <Button variant="outline" onPress={toggle} testID="bot-proposal-toggle">
          {expanded ? tx(t, "hideChanges") : tx(t, "viewChanges")}
        </Button>
        {supported ? (
          <Button variant="outline" onPress={review} testID="bot-proposal-review">
            {tx(t, "review")}
          </Button>
        ) : (
          <Text style={styles.muted}>{tx(t, "reviewUnavailable")}</Text>
        )}
      </View>
      {diff ? (
        <View style={styles.section} testID="bot-proposal-diff">
          <Text style={styles.muted}>
            {proposal.kind === "skill" ? tx(t, "newSkillDraft") : tx(t, "newMemory")}
          </Text>
          <View
            style={diffStyles.block}
            accessibilityLabel={tx(t, "proposedContent")}
            accessibilityRole="text"
          >
            {diffRows.map((line) => (
              <Text
                key={line.key}
                style={line.change === "remove" ? diffStyles.removed : diffStyles.line}
                selectable
              >
                {proposalDiffPrefix(line.change)} {line.text}
              </Text>
            ))}
          </View>
          {diff.truncated ? <Text style={styles.muted}>{tx(t, "diffTruncated")}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const diffStyles = StyleSheet.create((theme) => ({
  block: {
    gap: theme.spacing[0.5],
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  line: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
  },
  removed: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    textDecorationLine: "line-through",
  },
}));
