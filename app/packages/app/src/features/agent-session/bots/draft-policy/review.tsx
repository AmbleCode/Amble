import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import AsyncStorage from "@/storage/legacy-key-storage";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/form-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import type { SongCreationIntent, SongRunSchedule } from "@getpaseo/protocol/song-creation";
import {
  botsCreationForHost,
  botsSpacesElsewhere,
  isIdentityOnlyBotsDraft,
  type BotsDraftPolicy,
} from "./model";
import { createBotsSendReviews, type BotsSendReview } from "./review-repository";
import { styles } from "../styles";

const reviews = createBotsSendReviews(AsyncStorage);
interface ReviewState {
  key: string;
  ready: boolean;
  pending: boolean;
  value: BotsSendReview | null;
  error: string | null;
}

function invalidateReviewSequence(sequence: { current: number }): void {
  sequence.current++;
}

function reviewBlocked(input: {
  snapshot: BotsDraftPolicy | null;
  ready: boolean;
  pending: boolean;
  localError: string | null;
  available: boolean;
  error: string | null;
  value: BotsSendReview | null;
  providerChanged: boolean;
  signature: string;
  supportedNative: boolean;
}): boolean {
  if (!input.snapshot) return false;
  return (
    !input.ready ||
    input.pending ||
    !!input.localError ||
    !input.available ||
    !!input.error ||
    !input.value ||
    input.providerChanged ||
    input.value.approved !== input.signature ||
    (input.value.intent.managedConnections === true && !input.supportedNative)
  );
}

function CreationPolicySwitch({
  name,
  label,
  value,
  disabled,
  onChange,
}: {
  name: "research" | "memory" | "learning";
  label: string;
  value: BotsSendReview;
  disabled: boolean;
  onChange(intent: SongCreationIntent): void;
}) {
  const change = useCallback(
    (enabled: boolean) =>
      onChange({
        ...value.intent,
        policy: { ...value.intent.policy, [name]: enabled },
      }),
    [value.intent, name, onChange],
  );
  return (
    <Field label={label}>
      <Switch
        value={value.intent.policy[name]}
        disabled={disabled}
        accessibilityLabel={label}
        onValueChange={change}
      />
    </Field>
  );
}

function initialReview(snapshot: BotsDraftPolicy | null, serverId: string) {
  if (!snapshot) return { initial: null, error: null };
  try {
    return { initial: botsCreationForHost(snapshot, serverId, "read"), error: null };
  } catch {
    return {
      initial: null,
      error: "Link a Bot Space to this computer before sending. (SONG_CREATION_HOST_LINK_REQUIRED)",
    };
  }
}

function resolveReviewValue(input: {
  state: ReviewState;
  key: string;
  snapshot: BotsDraftPolicy | null;
  snapshotText: string;
  serverId: string;
  provider: string | null;
  identityOnly: boolean;
  initial: SongCreationIntent | null;
  runSchedule: SongRunSchedule | undefined;
}) {
  let value = input.state.key === input.key ? input.state.value : null;
  if (!value && input.initial && input.snapshot)
    value = {
      version: 1,
      draftId: input.snapshot.draftId,
      serverId: input.serverId,
      snapshot: input.snapshotText,
      provider: input.provider,
      intent: input.initial,
      approved: null,
      locked: false,
    };
  // Part of what is approved and sent; a locked attempt keeps the one it was sent with.
  if (value && !value.locked && input.runSchedule)
    value = { ...value, intent: { ...value.intent, runSchedule: input.runSchedule } };
  const signature = value ? JSON.stringify([value.intent, input.provider]) : "";
  if (input.identityOnly && value && !value.locked) value = { ...value, approved: signature };
  return { value, signature };
}

function currentReviewState(state: ReviewState, key: string) {
  const current = state.key === key;
  return {
    ready: current && state.ready,
    localError: current ? state.error : null,
    pending: current && state.pending,
  };
}

/** Exact reviewed grants persist with the draft; checkpointing never creates or sends work. */
export function useBotsCreationReview(
  originalSnapshot: BotsDraftPolicy | null,
  serverId: string,
  available: boolean,
  provider: string | null,
  /** The run schedule shown for this chat; absent when the host cannot create one. */
  runSchedule?: SongRunSchedule,
) {
  const spacesElsewhere = !!originalSnapshot && botsSpacesElsewhere(originalSnapshot, serverId);
  // Nothing is granted in either case, so there is nothing to review.
  const identityOnly =
    spacesElsewhere || (!!originalSnapshot && isIdentityOnlyBotsDraft(originalSnapshot));
  // Previous hosts keep ordinary Song chat without receiving a new unsupported RPC.
  const snapshot = identityOnly && !available ? null : originalSnapshot;
  const snapshotText = JSON.stringify(snapshot);
  const key = JSON.stringify([snapshotText, serverId]);
  const current = useRef(key);
  current.current = key;
  const sequence = useRef(0);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [state, setState] = useState<ReviewState>({
    key,
    ready: false,
    pending: false,
    value: null,
    error: null,
  });
  useEffect(() => {
    const request = ++sequence.current;
    if (!snapshot || !serverId) {
      setState({ key, ready: true, pending: false, value: null, error: null });
      return;
    }
    setState({ key, ready: false, pending: false, value: null, error: null });
    void reviews
      .load(snapshot.draftId, serverId)
      .then((value) => {
        if (current.current !== key || sequence.current !== request) return undefined;
        if (value) {
          const expected = botsCreationForHost(snapshot, serverId, value.intent.pageMode);
          if (
            value.snapshot !== snapshotText ||
            value.intent.dotId !== snapshot.dotId ||
            value.intent.defaultSpaceId !== expected.defaultSpaceId ||
            value.intent.spaceIds.length !== expected.spaceIds.length ||
            value.intent.spaceIds.some((id) => !expected.spaceIds.includes(id))
          )
            throw new Error("SONG_CREATION_REVIEW_CHANGED");
        }
        setState({ key, ready: true, pending: false, value, error: null });
        return undefined;
      })
      .catch(() => {
        if (current.current === key && sequence.current === request)
          setState({
            key,
            ready: true,
            pending: false,
            value: null,
            error: "SONG_CREATION_REVIEW_LOAD_FAILED",
          });
      });
    return () => {
      invalidateReviewSequence(sequence);
    };
  }, [key, snapshotText, serverId, snapshot, loadAttempt]);
  const { initial, error } = initialReview(snapshot, serverId);
  const { value, signature } = resolveReviewValue({
    state,
    key,
    snapshot,
    snapshotText,
    serverId,
    provider,
    identityOnly,
    initial,
    runSchedule,
  });
  const { ready, localError, pending } = currentReviewState(state, key);
  const supportedNative = provider === "claude";
  const providerChanged = !!value?.locked && value.provider !== provider;
  const blocked = reviewBlocked({
    snapshot,
    ready,
    pending,
    localError,
    available,
    error,
    value,
    providerChanged,
    signature,
    supportedNative,
  });
  const persist = useCallback(
    async (next: BotsSendReview) => {
      const request = ++sequence.current;
      setState({ key, ready: true, pending: true, value: next, error: null });
      try {
        const saved = await reviews.save(next);
        if (current.current === key && sequence.current === request)
          setState({ key, ready: true, pending: false, value: saved, error: null });
        return saved;
      } catch (cause) {
        if (current.current === key && sequence.current === request)
          setState({
            key,
            ready: true,
            pending: false,
            value: next,
            error: "SONG_CREATION_REVIEW_SAVE_FAILED",
          });
        throw cause;
      }
    },
    [key],
  );
  const update = useCallback(
    (intent: SongCreationIntent) => {
      if (!value || value.locked || !ready) return;
      void persist({ ...value, provider, intent, approved: null }).catch(() => undefined);
    },
    [value, ready, provider, persist],
  );
  const retryLoad = useCallback(() => setLoadAttempt((attempt) => attempt + 1), []);
  const retrySave = useCallback(() => {
    if (value) void persist(value).catch(() => undefined);
  }, [value, persist]);
  const changePageMode = useCallback(
    (pageMode: SongCreationIntent["pageMode"]) => {
      if (value) update({ ...value.intent, pageMode });
    },
    [value, update],
  );
  const changeManagedConnections = useCallback(
    (managedConnections: boolean) => {
      if (value) update({ ...value.intent, managedConnections });
    },
    [value, update],
  );
  const changeApproval = useCallback(
    (approved: boolean) => {
      if (value)
        void persist({ ...value, provider, approved: approved ? signature : null }).catch(
          () => undefined,
        );
    },
    [value, provider, signature, persist],
  );
  const editingUnavailable = !ready || pending || !!value?.locked || !!localError;
  const checkpoint = useCallback(async () => {
    if (!snapshot) return;
    if (blocked || !value || value.approved !== signature)
      throw new Error("SONG_CREATION_REVIEW_REQUIRED");
    await persist({ ...value, provider, locked: true });
    if (current.current !== key) throw new Error("SONG_CREATION_REVIEW_CHANGED");
  }, [snapshot, blocked, value, signature, persist, provider, key]);
  return {
    intent: value?.intent ?? null,
    blocked,
    error,
    checkpoint,
    render(computerName: string, disabled: boolean) {
      return (
        <CreationReviewPresentation
          snapshot={snapshot}
          identityOnly={identityOnly}
          spacesElsewhere={spacesElsewhere}
          computerName={computerName}
          serverId={serverId}
          disabled={disabled}
          available={available}
          ready={ready}
          pending={pending}
          value={value}
          localError={localError}
          error={error}
          providerChanged={providerChanged}
          supportedNative={supportedNative}
          editingUnavailable={editingUnavailable}
          signature={signature}
          retryLoad={retryLoad}
          retrySave={retrySave}
          update={update}
          changePageMode={changePageMode}
          changeManagedConnections={changeManagedConnections}
          changeApproval={changeApproval}
        />
      );
    },
  };
}

interface CreationReviewPresentationProps {
  snapshot: BotsDraftPolicy | null;
  identityOnly: boolean;
  spacesElsewhere: boolean;
  computerName: string;
  serverId: string;
  disabled: boolean;
  available: boolean;
  ready: boolean;
  pending: boolean;
  value: BotsSendReview | null;
  localError: string | null;
  error: string | null;
  providerChanged: boolean;
  supportedNative: boolean;
  editingUnavailable: boolean;
  signature: string;
  retryLoad(): void;
  retrySave(): void;
  update(intent: SongCreationIntent): void;
  changePageMode(mode: SongCreationIntent["pageMode"]): void;
  changeManagedConnections(enabled: boolean): void;
  changeApproval(approved: boolean): void;
}
function IdentityReviewRecovery({
  localError,
  error,
  providerChanged,
  disabled,
  pending,
  retryLoad,
  retrySave,
}: Pick<
  CreationReviewPresentationProps,
  "localError" | "error" | "providerChanged" | "disabled" | "pending" | "retryLoad" | "retrySave"
>) {
  if (!localError && !error && !providerChanged) return null;
  return (
    <View>
      <Text accessibilityRole="alert" style={styles.error}>
        {providerChanged
          ? "This checkpoint uses a different provider. Restore its original model choice or prepare a new Bots draft. (SONG_CREATION_REVIEW_CHANGED)"
          : (localError ?? error)}
      </Text>
      {!!localError && (
        <Button
          disabled={disabled || pending}
          onPress={localError === "SONG_CREATION_REVIEW_LOAD_FAILED" ? retryLoad : retrySave}
        >
          Retry Bots choices
        </Button>
      )}
    </View>
  );
}
function ReviewPersistenceRecovery({
  localError,
  value,
  disabled,
  pending,
  retryLoad,
  retrySave,
}: Pick<
  CreationReviewPresentationProps,
  "localError" | "value" | "disabled" | "pending" | "retryLoad" | "retrySave"
>) {
  if (!localError) return null;
  return (
    <View>
      <Text accessibilityRole="alert" style={styles.error}>
        Bots choices could not be saved or restored. Your draft is retained. ({localError})
      </Text>
      {localError === "SONG_CREATION_REVIEW_LOAD_FAILED" ? (
        <Button variant="outline" disabled={disabled || pending} onPress={retryLoad}>
          Retry loading choices
        </Button>
      ) : (
        value && (
          <Button variant="outline" disabled={disabled || pending} onPress={retrySave}>
            Retry saving choices
          </Button>
        )
      )}
    </View>
  );
}
function CreationReviewPresentation({
  snapshot,
  identityOnly,
  spacesElsewhere,
  computerName,
  serverId,
  disabled,
  available,
  ready,
  pending,
  value,
  localError,
  error,
  providerChanged,
  supportedNative,
  editingUnavailable,
  signature,
  retryLoad,
  retrySave,
  update,
  changePageMode,
  changeManagedConnections,
  changeApproval,
}: CreationReviewPresentationProps) {
  if (!snapshot) return null;
  if (identityOnly)
    return (
      <View style={[styles.section, styles.reviewPadding]}>
        {spacesElsewhere && (
          <Text testID="bots-spaces-elsewhere" style={styles.muted}>
            This Bot&apos;s Spaces are on another computer, so chats on {computerName} start without
            Space pages, research, memory, learning or reviewed connections.
          </Text>
        )}
        <IdentityReviewRecovery
          localError={localError}
          error={error}
          providerChanged={providerChanged}
          disabled={disabled}
          pending={pending}
          retryLoad={retryLoad}
          retrySave={retrySave}
        />
      </View>
    );
  const editingDisabled = disabled || editingUnavailable;
  return (
    <View style={styles.reviewPadding}>
      <Text style={styles.text}>
        Bots · {snapshot.dotName} · {computerName}
      </Text>
      {!available && (
        <Text accessibilityRole="alert" style={styles.error}>
          Reconnect this computer with Bots creation support. Your draft stays here.
          (SONG_CREATION_UNAVAILABLE)
        </Text>
      )}
      {!ready && (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          Loading this draft&apos;s Bots choices…
        </Text>
      )}
      {error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
      <ReviewPersistenceRecovery
        localError={localError}
        value={value}
        disabled={disabled}
        pending={pending}
        retryLoad={retryLoad}
        retrySave={retrySave}
      />
      {value && (
        <>
          <Text style={styles.text}>
            Shared Spaces:{" "}
            {snapshot.spaces
              .filter((space) => space.serverId === serverId)
              .map((space) => space.name)
              .join(", ")}
          </Text>
          <Field label="Space pages">
            <SegmentedControl
              value={value.intent.pageMode}
              options={[
                { value: "read", label: "Read", disabled: editingDisabled },
                { value: "write", label: "Read and write", disabled: editingDisabled },
              ]}
              onValueChange={changePageMode}
            />
          </Field>
          {(
            [
              ["research", "Research records"],
              ["memory", "Specialist memories"],
              ["learning", "Reviewed learning proposals"],
            ] as const
          ).map(([name, label]) => (
            <CreationPolicySwitch
              key={name}
              name={name}
              label={label}
              value={value}
              disabled={editingDisabled}
              onChange={update}
            />
          ))}
          <Field label="Reviewed connections">
            <Switch
              value={value.intent.managedConnections === true}
              disabled={editingDisabled || (!supportedNative && !value.intent.managedConnections)}
              accessibilityLabel="Use reviewed connections"
              onValueChange={changeManagedConnections}
            />
          </Field>
          {value.intent.managedConnections && !supportedNative && (
            <Text accessibilityRole="alert" style={styles.error}>
              Reviewed connections require a supported native session. Use an ordinary Bots chat
              with this profile, or restore the selected provider.
              (SONG_CONNECTIONS_PROVIDER_UNSUPPORTED)
            </Text>
          )}
          <Text style={styles.muted}>
            Standard provider tools retain their existing permissions. Reviewed connection mode uses
            Bots&apos; MCP controls; other provider and desktop permissions stay with Amble.
          </Text>
          <Text style={styles.muted}>
            Device-only pages stay on this device. Learning proposals require review before saving.
          </Text>
          {value.locked && (
            <Text style={styles.muted}>
              These saved settings belong to this creation attempt. Retry with the same choices, or
              start a new chat to change them.
            </Text>
          )}
          {providerChanged && (
            <Text accessibilityRole="alert" style={styles.error}>
              Restore the saved provider before retrying this draft. (SONG_CREATION_REVIEW_LOCKED)
            </Text>
          )}
          <Field label="Allow these Bots tools for this chat">
            <Switch
              value={value.approved === signature}
              disabled={editingDisabled || !available || !!error}
              accessibilityLabel="Allow these Bots tools for this chat"
              onValueChange={changeApproval}
            />
          </Field>
        </>
      )}
    </View>
  );
}
