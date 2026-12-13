/*
 * The review layout (state, Approve / Request changes / Reject, the unsent notes and one send) is
 * adapted from Conduit's desktop client, src/renderer/src/studio/Shelf.tsx and Side.tsx at
 * cc86cae54b124c5a0247ee65d67c8853e690e04e.
 * Copyright (c) 2026 Eric. MIT licence: see LICENSE-conduit-desktop.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePaseo, useRpc } from "@amble/plugin/client";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import {
  decideDesignReview,
  getDesignReview,
  markDesignNotesSent,
  restoreApprovedDesign,
} from "../../shared/actions";
import {
  REVIEW_MAX_NOTE,
  designNotesMessage,
  unsentNotes,
  type DesignReview,
  type ReviewDecision,
} from "../../shared/review";
import type { DesignComment } from "../../shared/comments";
import { useDesignComments } from "../comments/use-comments";
import { t } from "../i18n";
import type { StudioPanel } from "../panels/registry";
import { useStudio } from "../state/studio-context";
import { Button, Chip, Field, ListRow, PanelSection } from "../ui/controls";
import { SPACE } from "../ui/tokens";

/** Agents edit designs while the panel is open; the state shown follows the newest version. */
const REVIEW_POLL_MS = 8000;

const errorText = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

function useWorkspaceAgents() {
  const paseo = usePaseo();
  const { workspaceId } = useStudio();
  return useQuery({
    queryKey: ["amble-design-review-agents", workspaceId],
    queryFn: async () => {
      const { entries } = await paseo.agents.list();
      return entries
        .map((entry) => entry.agent)
        .filter((agent) => agent.workspaceId === workspaceId && !agent.archivedAt)
        .map((agent) => ({ id: agent.id, title: agent.title ?? t("review.untitledAgent") }));
    },
    refetchInterval: REVIEW_POLL_MS,
  });
}

/** The reason box behind Request changes and Reject. */
function Reason({
  asking,
  disabled,
  onCancel,
  onSubmit,
}: {
  asking: "changes" | "rejected";
  disabled: boolean;
  onCancel(): void;
  onSubmit(reason: string): void;
}) {
  const { styles } = useStudio();
  const [text, setText] = useState("");
  const label = t(asking === "changes" ? "review.changesField" : "review.rejectField");
  return (
    <View style={styles.card}>
      <View style={styles.composerBody}>
        <Field
          multiline
          autoFocus
          value={text}
          maxLength={REVIEW_MAX_NOTE - 20}
          onChangeText={setText}
          placeholder={label}
          accessibilityLabel={label}
          style={styles.composerField}
        />
        <View style={styles.spaceBetween}>
          <Button label={t("comments.cancel")} variant="ghost" onPress={onCancel} />
          <Button
            label={t(asking === "changes" ? "review.confirmChanges" : "review.confirmReject")}
            variant={asking === "changes" ? "primary" : "default"}
            disabled={disabled || (asking === "changes" && !text.trim())}
            onPress={() => onSubmit(text.trim())}
          />
        </View>
      </View>
    </View>
  );
}

function NoteRow({
  note,
  disabled,
  onRemove,
}: {
  note: DesignComment;
  disabled: boolean;
  onRemove(id: string): void;
}) {
  const remove = useMemo(
    () => (
      <Button
        label={t("review.remove")}
        variant="ghost"
        disabled={disabled}
        onPress={() => onRemove(note.id)}
      />
    ),
    [disabled, note.id, onRemove],
  );
  return <ListRow title={note.text} meta={`#${note.number}`} trailing={remove} />;
}

/** Choose a recipient and send the queue without scrolling past the review. */
function SendNotes({
  notes,
  busy,
  onSend,
  status,
}: {
  notes: readonly DesignComment[];
  busy: boolean;
  onSend(agent: { id: string; title: string }): void;
  status: string | null;
}) {
  const { styles, theme, data } = useStudio();
  const agents = useWorkspaceAgents();
  const [agentId, setAgentId] = useState<string | null>(null);
  const list = agents.data ?? [];
  const agent = list.find((candidate) => candidate.id === agentId) ?? list[0] ?? null;
  if (!notes.length && !status) return null;
  return (
    <View
      style={{
        borderTopWidth: 1,
        borderTopColor: theme.colors.border,
        backgroundColor: theme.colors.surface1,
        padding: SPACE.lg,
        gap: SPACE.sm,
      }}
    >
      {notes.length > 0 && list.length > 1 ? (
        <View style={styles.wrap}>
          <Text style={styles.caption}>{t("review.agent")}</Text>
          {list.map((candidate) => (
            <Chip
              key={candidate.id}
              label={candidate.title}
              active={candidate.id === agent?.id}
              onPress={() => setAgentId(candidate.id)}
            />
          ))}
        </View>
      ) : null}
      {notes.length > 0 && agents.isSuccess && !agent ? (
        <Text style={styles.notice}>{t("review.noAgents")}</Text>
      ) : null}
      {notes.length > 0 && agents.isError ? (
        <Text accessibilityRole="alert" style={styles.danger}>
          {errorText(agents.error)}
        </Text>
      ) : null}
      {notes.length > 0 ? (
        <View style={styles.wrap}>
          <Button
            label={t("review.send", { count: notes.length })}
            variant="primary"
            disabled={busy || !agent || !data.document}
            onPress={() => onSend(agent!)}
          />
        </View>
      ) : null}
      {status ? (
        <Text accessibilityLiveRegion="polite" style={styles.notice}>
          {status}
        </Text>
      ) : null}
    </View>
  );
}

/** The current version's state and the person's three decisions on it. */
function Verdict({
  review,
  locked,
  onDecide,
  onRestore,
}: {
  review: DesignReview;
  locked: boolean;
  onDecide(decision: ReviewDecision, reason: string): Promise<boolean>;
  onRestore(): void;
}) {
  const { styles, theme, data, draft } = useStudio();
  const [asking, setAsking] = useState<"changes" | "rejected" | null>(null);
  const approved = review.approved;
  const stateColor = {
    waiting: theme.colors.foregroundMuted,
    approved: theme.colors.statusSuccess,
    changes: theme.colors.statusWarning,
    rejected: theme.colors.statusDanger,
  }[review.state];
  const verdictLabel = t(`review.state.${review.state}`);
  const badge = useMemo(
    () => (
      <Text
        style={[
          styles.caption,
          {
            color: stateColor,
            backgroundColor: theme.colors.surface2,
            borderRadius: SPACE.sm,
            paddingHorizontal: SPACE.sm,
            paddingVertical: SPACE.xs,
            fontWeight: "600",
          },
        ]}
      >
        {verdictLabel}
      </Text>
    ),
    [stateColor, styles.caption, theme.colors.surface2, verdictLabel],
  );
  return (
    <PanelSection title={t("review.version", { revision: review.revision })} actions={badge}>
      <Text style={styles.caption}>
        {approved
          ? t("review.approvedKept", { revision: approved.revision })
          : t("review.noneApproved")}
      </Text>
      {draft.dirty ? <Text style={styles.notice}>{t("review.unsaved")}</Text> : null}
      <View style={styles.wrap}>
        <Button
          label={t("review.approve")}
          variant="primary"
          disabled={locked || review.state === "approved"}
          onPress={() => void onDecide("approved", "")}
        />
        <Button
          label={t("review.requestChanges")}
          disabled={locked}
          onPress={() => setAsking("changes")}
        />
        <Button
          label={t("review.reject")}
          variant="ghost"
          disabled={locked}
          onPress={() => setAsking("rejected")}
        />
        {approved && approved.hash !== review.hash ? (
          <Button
            label={t("review.restoreApproved")}
            variant="ghost"
            disabled={locked || !data.snapshot}
            onPress={onRestore}
          />
        ) : null}
      </View>
      {asking ? (
        <Reason
          key={asking}
          asking={asking}
          disabled={locked}
          onCancel={() => setAsking(null)}
          onSubmit={async (reason) => {
            if (await onDecide(asking, reason)) setAsking(null);
          }}
        />
      ) : null}
    </PanelSection>
  );
}

function ReviewBody() {
  const studio = useStudio();
  const { styles, theme, data, draft, session } = studio;
  const artifactId = session.activeDesignId!;
  const { scope } = data;
  const paseo = usePaseo();
  const queryClient = useQueryClient();
  const read = useRpc(getDesignReview);
  const decide = useRpc(decideDesignReview);
  const mark = useRpc(markDesignNotesSent);
  const restore = useRpc(restoreApprovedDesign);
  const comments = useDesignComments();
  const queryKey = [
    "amble-design-review",
    studio.host.id,
    scope.projectId,
    scope.workspaceId,
    artifactId,
    data.document?.artifact.revision,
  ];
  const query = useQuery({
    queryKey,
    queryFn: () => read({ ...scope, artifactId }),
    refetchInterval: REVIEW_POLL_MS,
  });
  const review = query.data as DesignReview | undefined;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setStatus(null);
  }, [artifactId]);

  if (!review) {
    return (
      <View style={{ padding: SPACE.md, gap: SPACE.sm }}>
        {query.isError ? (
          <>
            <Text style={styles.danger} accessibilityRole="alert">
              {errorText(query.error)}
            </Text>
            <Button label={t("common.retry")} onPress={() => void query.refetch()} />
          </>
        ) : (
          <View style={styles.wrap}>
            <ActivityIndicator size="small" color={theme.colors.foregroundMuted} />
            <Text style={styles.notice} accessibilityLiveRegion="polite">
              {t("stage.loading")}
            </Text>
          </View>
        )}
      </View>
    );
  }

  const notes = unsentNotes(comments.comments, review.sent);
  const approved = review.approved;
  const failure = error ?? comments.error;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      await action();
      return true;
    } catch (cause) {
      setError(errorText(cause));
      void query.refetch();
      return false;
    } finally {
      setBusy(false);
    }
  }

  const choose = (decision: ReviewDecision, reason = "") =>
    run(async () => {
      const next = await decide({
        ...scope,
        artifactId,
        hash: review.hash,
        decision,
        ...(reason ? { note: reason } : {}),
      });
      queryClient.setQueryData(queryKey, next);
      if (decision === "approved") return;
      // The reason is also a note, so it goes to the agent with the rest.
      const rejected = reason ? t("review.rejectedNote", { reason }) : t("review.rejectedDefault");
      await comments.add(decision === "changes" ? reason : rejected, null);
    });

  const send = (agent: { id: string; title: string }) =>
    run(async () => {
      const artifact = data.document!.artifact;
      const message = designNotesMessage({
        artifactId,
        title: artifact.title,
        revision: artifact.revision,
        approvedRevision: approved?.revision ?? null,
        notes,
      });
      // Queued, so it never cuts into work the agent is doing.
      await paseo.agents.ref(agent.id).send(message, { activeTurnBehavior: "queue" });
      try {
        const next = await mark({
          ...scope,
          artifactId,
          notes: notes.map((note) => ({ commentId: note.id, updatedAt: note.updatedAt })),
        });
        queryClient.setQueryData(queryKey, next);
        setStatus(t("review.sent", { count: notes.length, agent: agent.title }));
      } catch (cause) {
        setError(t("review.sentUnrecorded", { agent: agent.title, error: errorText(cause) }));
      }
    });

  const bringBack = () =>
    run(async () => {
      await restore({ ...scope, artifactId, expectedRevision: data.snapshot!.revision });
      await queryClient.invalidateQueries();
    });

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: SPACE.sm }}>
        <Verdict
          key={artifactId}
          review={review}
          locked={busy || draft.dirty}
          onDecide={choose}
          onRestore={() => void bringBack()}
        />
        <View style={{ borderTopWidth: 1, borderTopColor: theme.colors.border }}>
          <PanelSection title={t("review.notes")}>
            {notes.length === 0 ? <Text style={styles.notice}>{t("review.noNotes")}</Text> : null}
            {notes.map((note) => (
              <NoteRow
                key={note.id}
                note={note}
                disabled={busy || comments.busy}
                onRemove={(id) => void comments.remove(id)}
              />
            ))}
          </PanelSection>
        </View>
      </ScrollView>
      {failure ? (
        <Text accessibilityRole="alert" style={[styles.danger, { padding: SPACE.md }]}>
          {failure}
        </Text>
      ) : null}
      <SendNotes
        notes={notes}
        busy={busy || comments.busy}
        onSend={(agent) => void send(agent)}
        status={status}
      />
    </View>
  );
}

function ReviewPanelView() {
  const { styles, session } = useStudio();
  if (!session.activeDesignId) {
    return (
      <View style={{ padding: SPACE.md }}>
        <Text style={styles.notice}>{t("comments.noDesign")}</Text>
      </View>
    );
  }
  return <ReviewBody />;
}

export const reviewPanel: StudioPanel = {
  id: "review",
  title: () => t("review.title"),
  order: 10,
  available: (studio) => studio.session.state.active.kind === "design",
  Component: ReviewPanelView,
};
