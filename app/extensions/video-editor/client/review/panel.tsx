/*
 * The review layout (versions, Approve / Request changes / Reject, notes on a moment or range,
 * markers on a timeline and one "Send notes") is adapted from Conduit's desktop client,
 * src/renderer/src/studio/Shelf.tsx, Cut.tsx, Timeline.tsx and Side.tsx at
 * cc86cae54b124c5a0247ee65d67c8853e690e04e.
 * Copyright (c) 2026 Eric. MIT licence: see LICENSE-conduit-desktop.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePaseo } from "@amble/plugin/client";
import { useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import type { ExportJobView, ExportOutput } from "../../shared/editor";
import {
  REVIEW_MAX_TEXT,
  anchorLabel,
  draftNotes,
  reviewStateOf,
  timecode,
  videoNotesMessage,
  type NoteAnchor,
  type ReviewDecision,
  type ReviewNote,
  type ReviewState,
  type VideoReview,
} from "../../shared/review";
import { describeJob } from "../export/jobs-list";
import { errorCode, friendlyError } from "../format";
import { useVideoEditorRpc } from "../rpc";
import type { EditorApi } from "../state";
import { editorTokens, useEditorTheme, useStyles } from "../theme";
import { Action } from "../ui";
import { VersionPlayer, type PlayerHandle } from "./player";

export const REVIEW_STATE_LABELS: Record<ReviewState, string> = {
  waiting: "Waiting for you",
  approved: "Approved",
  changes: "Changes requested",
  rejected: "Rejected",
};

function StateBadge({ state }: { state: ReviewState }) {
  const theme = useEditorTheme();
  const color = {
    waiting: theme.colors.foregroundMuted,
    approved: theme.colors.statusSuccess,
    changes: theme.colors.statusWarning,
    rejected: theme.colors.statusDanger,
  }[state];
  return (
    <Text
      style={{
        alignSelf: "flex-start",
        backgroundColor: theme.colors.surface2,
        borderRadius: 6,
        paddingHorizontal: 7,
        paddingVertical: 4,
        color,
        fontSize: 11,
        fontWeight: "600",
      }}
    >
      {REVIEW_STATE_LABELS[state]}
    </Text>
  );
}

type Version = ExportJobView & { output: ExportOutput };

const isVersion = (job: ExportJobView): job is Version =>
  job.status === "completed" && job.output !== null;

function failureText(failure: unknown): string {
  return friendlyError(errorCode(failure));
}

function NoteInput({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange(text: string): void;
  label: string;
}) {
  const theme = useEditorTheme();
  return (
    <TextInput
      multiline
      value={value}
      maxLength={REVIEW_MAX_TEXT}
      onChangeText={onChange}
      placeholder={label}
      placeholderTextColor={theme.colors.foregroundMuted}
      accessibilityLabel={label}
      style={{
        minHeight: 56,
        color: theme.colors.foreground,
        backgroundColor: editorTokens(theme).bg2,
        borderColor: theme.colors.border,
        borderWidth: 1,
        borderRadius: 8,
        padding: 8,
        fontSize: 12,
        textAlignVertical: "top",
      }}
    />
  );
}

/** Where each note sits on this version; pressing a marker shows that moment. */
function NoteTrack({
  notes,
  duration,
  onSeek,
}: {
  notes: readonly ReviewNote[];
  duration: number;
  onSeek(time: number): void;
}) {
  const theme = useEditorTheme();
  const percent = (time: number) =>
    `${Math.min(100, Math.max(0, (time / duration) * 100))}%` as const;
  return (
    <View
      accessibilityLabel="Note timeline"
      style={{ height: 22, borderRadius: 6, backgroundColor: theme.colors.surface2 }}
    >
      {notes.map((note) =>
        note.start === null ? null : (
          <Pressable
            key={note.id}
            accessibilityRole="button"
            accessibilityLabel={`Note ${note.number} at ${anchorLabel(note)}`}
            onPress={() => onSeek(note.start!)}
            style={{
              position: "absolute",
              top: 2,
              bottom: 2,
              left: percent(note.start),
              width: note.end === null ? 6 : percent(note.end - note.start),
              minWidth: 6,
              borderRadius: 3,
              opacity: note.status === "resolved" ? 0.4 : 0.85,
              backgroundColor: theme.colors.accent,
            }}
          />
        ),
      )}
    </View>
  );
}

function NoteRow({
  note,
  busy,
  onShow,
  onSave,
  onRemove,
}: {
  note: ReviewNote;
  busy: boolean;
  onShow(): void;
  onSave(text: string): void;
  onRemove(): void;
}) {
  const theme = useEditorTheme();
  const styles = useStyles(theme);
  const [editing, setEditing] = useState<string | null>(null);
  const meta = [
    `#${note.number}`,
    anchorLabel(note),
    note.status === "sent" ? "Sent" : note.status === "resolved" ? "Done" : "Not sent",
  ].join(" · ");
  return (
    <View style={{ gap: 4, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.colors.border }}>
      <Pressable accessibilityRole="button" accessibilityLabel={meta} onPress={onShow}>
        <Text style={styles.muted}>{meta}</Text>
        <Text style={styles.text}>{note.text}</Text>
        {note.resolution ? <Text style={styles.muted}>{note.resolution}</Text> : null}
      </Pressable>
      {editing !== null ? (
        <NoteInput value={editing} onChange={setEditing} label={`Edit note ${note.number}`} />
      ) : null}
      <View style={styles.wrap}>
        {editing === null ? (
          <Action label="Edit" ghost disabled={busy} onPress={() => setEditing(note.text)} />
        ) : (
          <>
            <Action
              label="Save note"
              disabled={busy || !editing.trim()}
              onPress={() => {
                onSave(editing);
                setEditing(null);
              }}
            />
            <Action label="Cancel" ghost onPress={() => setEditing(null)} />
          </>
        )}
        <Action label="Remove" ghost disabled={busy} onPress={onRemove} />
      </View>
    </View>
  );
}

function useWorkspaceAgents(workspaceId: string) {
  const paseo = usePaseo();
  return useQuery({
    queryKey: ["video-editor-review-agents", workspaceId],
    queryFn: async () => {
      const { entries } = await paseo.agents.list();
      return entries
        .map((entry) => entry.agent)
        .filter((agent) => agent.workspaceId === workspaceId && !agent.archivedAt)
        .map((agent) => ({ id: agent.id, title: agent.title ?? "Untitled agent" }));
    },
    refetchInterval: 8_000,
  });
}

type ReviewResult = Awaited<ReturnType<ReturnType<typeof useVideoEditorRpc>["getReview"]>>;
type Run = (action: () => Promise<ReviewResult>) => Promise<boolean>;

/** The review query and one place that runs a change, shows its error and takes the result. */
function useReview(api: EditorApi) {
  const rpc = useVideoEditorRpc();
  const queryClient = useQueryClient();
  const { scope } = api;
  const queryKey = [
    "video-editor-review",
    scope.projectId,
    scope.workspaceId,
    scope.videoProjectId ?? "",
  ];
  const query = useQuery({
    queryKey,
    queryFn: () => rpc.getReview(scope),
    retry: false,
    refetchInterval: 5_000,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run: Run = async (action) => {
    setBusy(true);
    setError(null);
    try {
      queryClient.setQueryData(queryKey, await action());
      return true;
    } catch (failure) {
      setError(failureText(failure));
      void query.refetch();
      return false;
    } finally {
      setBusy(false);
    }
  };
  // Newest first, as the snapshot lists them; an older approved export is added at the end.
  const versions = api.snapshot.jobs.filter(isVersion);
  const kept = query.data?.approvedExport;
  if (kept && isVersion(kept) && !versions.some((job) => job.id === kept.id)) versions.push(kept);
  return {
    rpc,
    query,
    review: query.data?.review,
    versions,
    approved: versions.find((job) => job.id === query.data?.review.approved?.jobId) ?? null,
    busy,
    error: error ?? (query.isError ? failureText(query.error) : null),
    run,
  };
}

type ReviewData = ReturnType<typeof useReview>;

function VersionList({
  versions,
  review,
  approved,
  compact,
  selected,
  onSelect,
}: {
  versions: readonly Version[];
  review: VideoReview;
  approved: boolean;
  compact: boolean;
  selected: string;
  onSelect(id: string): void;
}) {
  const theme = useEditorTheme();
  const styles = useStyles(theme);
  return (
    <>
      <Text style={styles.muted}>
        {approved
          ? "Newer versions do not replace the approved one."
          : "No version is approved yet."}
      </Text>
      <ScrollView
        horizontal={compact}
        contentContainerStyle={{ gap: 6 }}
        style={compact ? { flexGrow: 0 } : undefined}
      >
        {versions.map((job) => {
          const active = job.id === selected;
          const state = reviewStateOf(review, job.id);
          return (
            <Pressable
              key={job.id}
              accessibilityRole="button"
              accessibilityLabel={`Revision ${job.revision}, ${REVIEW_STATE_LABELS[state]}`}
              accessibilityState={{ selected: active }}
              onPress={() => onSelect(job.id)}
              style={{
                minWidth: compact ? 122 : undefined,
                gap: 4,
                padding: 8,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: active ? theme.colors.accent : theme.colors.border,
                backgroundColor: active ? theme.colors.surface0 : "transparent",
              }}
            >
              <Text style={styles.cardTitle}>Revision {job.revision}</Text>
              <StateBadge state={state} />
            </Pressable>
          );
        })}
      </ScrollView>
    </>
  );
}

/** The note being written, what it is about, and the decision on the version shown. */
function Composer({
  api,
  data,
  version,
  player,
}: {
  api: EditorApi;
  data: ReviewData;
  version: Version;
  player: { current: PlayerHandle | null };
}) {
  const styles = useStyles(useEditorTheme());
  const [text, setText] = useState("");
  const [from, setFrom] = useState<number | null>(null);
  const [whole, setWhole] = useState(false);
  const { rpc, run, busy } = data;
  const { scope } = api;

  const moment = () => (player.current ? Math.round(player.current.time() * 10) / 10 : null);

  /** The moment or range a new note is about. */
  function anchor(): NoteAnchor {
    const time = moment();
    if (whole || time === null) return { start: null, end: null };
    if (from === null || time <= from) return { start: from ?? time, end: null };
    return { start: from, end: time };
  }

  async function write(action: () => Promise<ReviewResult>) {
    if (!(await run(action))) return;
    setText("");
    setFrom(null);
  }

  const add = () => write(() => rpc.addNote({ ...scope, jobId: version.id, text, ...anchor() }));
  const choose = (decision: ReviewDecision) => {
    const action = () =>
      rpc.decideVersion({
        ...scope,
        jobId: version.id,
        decision,
        note: decision === "approved" ? "" : text,
        ...anchor(),
      });
    // Approving leaves a half-written note where it is.
    return decision === "approved" ? run(action) : write(action);
  };

  return (
    <>
      <NoteInput value={text} onChange={setText} label="What should change" />
      <View style={styles.wrap}>
        <Action
          label={from === null ? "Start a range here" : `From ${timecode(from)} (clear)`}
          ghost
          disabled={whole}
          onPress={() => setFrom(from === null ? moment() : null)}
        />
        <Action
          label={whole ? "On the whole video" : "On the shown moment"}
          ghost
          onPress={() => setWhole(!whole)}
        />
        <Action label="Add note" disabled={busy || !text.trim()} onPress={() => void add()} />
      </View>
      <View style={styles.wrap}>
        <Action
          label="Approve"
          primary
          disabled={busy || version.id === data.approved?.id}
          onPress={() => void choose("approved")}
        />
        <Action
          label="Request changes"
          disabled={busy || !text.trim()}
          onPress={() => void choose("changes")}
        />
        <Action label="Reject" ghost disabled={busy} onPress={() => void choose("rejected")} />
      </View>
    </>
  );
}

/** Every unsent note goes in one message to the agent chosen here. */
function SendBar({
  api,
  data,
  drafts,
}: {
  api: EditorApi;
  data: ReviewData;
  drafts: readonly ReviewNote[];
}) {
  const theme = useEditorTheme();
  const styles = useStyles(theme);
  const paseo = usePaseo();
  const agents = useWorkspaceAgents(api.scope.workspaceId);
  const [agentId, setAgentId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const list = agents.data ?? [];
  const agent = list.find((candidate) => candidate.id === agentId) ?? list[0] ?? null;

  const send = async (to: { id: string; title: string }) => {
    setStatus(null);
    const sent = await data.run(async () => {
      const message = videoNotesMessage({
        title: api.document.title,
        videoProjectId: api.scope.videoProjectId ?? null,
        approved: data.approved
          ? { jobId: data.approved.id, revision: data.approved.revision }
          : null,
        notes: drafts,
        revisionOf: (id) => data.versions.find((job) => job.id === id)?.revision ?? null,
      });
      // Queued, so it never cuts into work the agent is doing.
      await paseo.agents
        .ref(to.id)
        .send(message, { activeTurnBehavior: "queue" })
        .catch(() => {
          throw new Error("VIDEO_EDITOR_NOTES_UNSENT");
        });
      return data.rpc
        .markNotesSent({
          ...api.scope,
          notes: drafts.map((note) => ({ noteId: note.id, updatedAt: note.updatedAt })),
        })
        .catch(() => {
          // Delivered but not recorded: say so, or the person sends the same batch again.
          throw new Error("VIDEO_EDITOR_NOTES_UNRECORDED");
        });
    });
    if (sent)
      setStatus(`Sent ${drafts.length} note${drafts.length === 1 ? "" : "s"} to ${to.title}.`);
  };

  if (!drafts.length && !status) return null;
  return (
    <View
      style={{
        borderTopWidth: 1,
        borderTopColor: theme.colors.border,
        backgroundColor: theme.colors.surface1,
        padding: 12,
        gap: 6,
      }}
    >
      {drafts.length > 0 && list.length > 1 ? (
        <View style={styles.wrap}>
          <Text style={styles.muted}>Send to</Text>
          {list.map((candidate) => (
            <Action
              key={candidate.id}
              label={candidate.title}
              primary={candidate.id === agent?.id}
              onPress={() => setAgentId(candidate.id)}
            />
          ))}
        </View>
      ) : null}
      {drafts.length > 0 && agents.isSuccess && !agent ? (
        <Text style={styles.muted}>Start an agent in this workspace to send notes.</Text>
      ) : null}
      {drafts.length > 0 ? (
        <View style={styles.wrap}>
          <Action
            label={`Send notes (${drafts.length})`}
            primary
            disabled={data.busy || !agent}
            onPress={() => void send(agent!)}
          />
        </View>
      ) : null}
      {status ? (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {status}
        </Text>
      ) : null}
    </View>
  );
}

function RenderingLine({ api }: { api: EditorApi }) {
  const styles = useStyles(useEditorTheme());
  const rendering = api.snapshot.jobs.find((job) => job.status === "rendering");
  if (!rendering) return null;
  return (
    <Text style={styles.muted}>
      Rendering a new version ({Math.round((rendering.progress ?? 0) * 100)}%).
    </Text>
  );
}

function VersionReview({
  api,
  data,
  review,
  version,
  noteRow,
  onSelect,
}: {
  api: EditorApi;
  data: ReviewData;
  review: VideoReview;
  version: Version;
  noteRow(note: ReviewNote, player: PlayerHandle | null): ReactNode;
  onSelect(id: string): void;
}) {
  const styles = useStyles(useEditorTheme());
  const player = useRef<PlayerHandle | null>(null);
  const notes = review.notes.filter((note) => note.jobId === version.id);
  return (
    <View style={{ flexDirection: api.compact ? "column" : "row", gap: 12 }}>
      <View style={{ width: api.compact ? undefined : 200, gap: 4 }}>
        <VersionList
          versions={data.versions}
          review={review}
          approved={data.approved !== null}
          compact={api.compact}
          selected={version.id}
          onSelect={onSelect}
        />
      </View>
      <View style={{ flex: api.compact ? undefined : 1, minWidth: 0, gap: 8 }}>
        <View style={styles.wrap}>
          <Text accessibilityRole="header" style={styles.title}>
            Revision {version.revision}
          </Text>
          <StateBadge state={reviewStateOf(review, version.id)} />
        </View>
        <View style={styles.wrap}>
          <Text style={styles.muted}>{describeJob(version)}</Text>
          <Action label="Save file" ghost onPress={() => void api.exports.save(version)} />
        </View>
        <VersionPlayer key={version.id} api={api} output={version.output} handle={player} />
        <NoteTrack
          notes={notes}
          duration={version.output.duration}
          onSeek={(time) => player.current?.seek(time)}
        />
        <Composer
          key={`note-${version.id}`}
          api={api}
          data={data}
          version={version}
          player={player}
        />
        {notes.length ? (
          <View style={{ gap: 8 }}>
            <Text accessibilityRole="header" style={styles.cardTitle}>
              Notes
            </Text>
            {notes.map((note) => noteRow(note, player.current))}
          </View>
        ) : (
          <Text style={styles.muted}>No notes on this version yet.</Text>
        )}
      </View>
    </View>
  );
}

/** Versions of the finished video, the decision on each, and the notes queued for the agent. */
export function ReviewPanel({ api, onClose }: { api: EditorApi; onClose(): void }) {
  const theme = useEditorTheme();
  const styles = useStyles(theme);
  const data = useReview(api);
  const [picked, setPicked] = useState<string | null>(null);
  const { review, versions, rpc, run, busy } = data;
  const { scope } = api;
  const current = versions.find((job) => job.id === picked) ?? versions[0] ?? null;
  const drafts = review ? draftNotes(review) : [];
  const elsewhere = drafts.filter((note) => note.jobId !== current?.id);

  const noteRow = (note: ReviewNote, player: PlayerHandle | null = null) => (
    <NoteRow
      key={note.id}
      note={note}
      busy={busy}
      onShow={() => {
        if (note.jobId !== current?.id) setPicked(note.jobId);
        else if (note.start !== null) player?.seek(note.start);
      }}
      onSave={(text) => void run(() => rpc.updateNote({ ...scope, noteId: note.id, text }))}
      onRemove={() => void run(() => rpc.removeNote({ ...scope, noteId: note.id }))}
    />
  );

  return (
    <View
      accessibilityLabel="Review panel"
      style={{
        width: api.compact ? "100%" : 720,
        maxWidth: "100%",
        maxHeight: "100%",
        backgroundColor: theme.colors.surface1,
        borderColor: theme.colors.border,
        borderWidth: 1,
        borderRadius: 14,
        overflow: "hidden",
        boxShadow: "0 24px 60px rgba(0, 0, 0, 0.45)",
      }}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>Review</Text>
        <Action label="Close review" onPress={onClose} />
      </View>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ padding: 12, gap: 12 }}>
        <RenderingLine api={api} />
        {data.query.isPending ? (
          <View style={styles.wrap}>
            <ActivityIndicator size="small" color={theme.colors.foregroundMuted} />
            <Text accessibilityLiveRegion="polite" style={styles.muted}>
              Loading review…
            </Text>
          </View>
        ) : null}
        {!current && review ? (
          <Text style={styles.muted}>
            No versions yet. Export the video, or ask an agent to, and review it here.
          </Text>
        ) : null}
        {current && review ? (
          <VersionReview
            api={api}
            data={data}
            review={review}
            version={current}
            noteRow={noteRow}
            onSelect={setPicked}
          />
        ) : null}
        {elsewhere.length > 0 ? (
          <View style={{ gap: 6 }}>
            <Text style={styles.muted}>Unsent notes on other versions</Text>
            {elsewhere.map((note) => noteRow(note))}
          </View>
        ) : null}
      </ScrollView>
      {data.error ? (
        <View style={[styles.wrap, { padding: 12 }]}>
          <Text accessibilityRole="alert" style={styles.danger}>
            {data.error}
          </Text>
          {!review ? <Action label="Retry" onPress={() => void data.query.refetch()} /> : null}
        </View>
      ) : null}
      {review && current ? <SendBar api={api} data={data} drafts={drafts} /> : null}
    </View>
  );
}
