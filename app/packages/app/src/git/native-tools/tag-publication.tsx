import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import {
  useSessionStore,
  type SessionState,
  type WorkspaceDescriptor,
} from "@/stores/session-store";
import type { GitToolsModel, GitToolsState } from "./model";
import { GitConfirmationSheet, type GitConfirmation } from "./operation-sheet";
import { openTagPublicationForm, type TagPublicationReview } from "./tag-publication-model";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";

function tagSourceUnavailable(serverId: string, workspaceId: string) {
  const session = useSessionStore.getState().sessions[serverId];
  const permissions = session?.serverInfo?.permissions;
  const workspace = session?.workspaces.get(workspaceId);
  if (
    session?.serverInfo?.features?.gitToolsTagPublication !== true ||
    session?.serverInfo?.features?.gitTools !== true
  )
    return "GIT_TOOLS_HOST_UPDATE_REQUIRED";
  if (!workspaceOwnsTagSource(session, workspace)) return "GIT_TOOLS_DENIED";
  if (
    permissions &&
    (!permissions.includes("workspace.read") || !permissions.includes("workspace.write"))
  )
    return "GIT_TOOLS_DENIED";
  return null;
}

function workspaceOwnsTagSource(
  session: Pick<SessionState, "projects"> | undefined,
  workspace:
    | Pick<WorkspaceDescriptor, "workspaceDirectory" | "archivingAt" | "projectId">
    | undefined,
): boolean {
  if (!workspace?.workspaceDirectory || workspace.archivingAt || !workspace.projectId) return false;
  return session?.projects.has(workspace.projectId) === true;
}

function unavailableTagDiagnostic(pending: boolean, connected: boolean, networkOwner?: boolean) {
  if (pending) return null;
  if (!connected) return "GIT_TOOLS_HOST_OFFLINE";
  if (networkOwner !== true) return "GIT_TOOLS_OWNER_REQUIRED";
  return null;
}

export function GitTagPublication({
  serverId,
  workspaceId,
  model,
  state,
  enabled,
  available,
}: {
  serverId: string;
  workspaceId: string;
  model: GitToolsModel;
  state: GitToolsState;
  enabled: boolean;
  available: boolean;
}) {
  const copy = useGitToolsCopy();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const active = useRetainedPanelActive();
  const authority = useSessionStore((store) => {
    const session = store.sessions[serverId];
    const workspace = session?.workspaces.get(workspaceId);
    return JSON.stringify([
      session?.serverInfo?.permissions,
      session?.serverInfo?.features?.gitToolsTagPublication,
      workspace?.workspaceDirectory,
      workspace?.projectRootPath,
      workspace?.projectId,
      workspace?.archivingAt,
      workspace?.projectId ? session?.projects.has(workspace.projectId) : false,
    ]);
  });
  const live = useRef({ client, connected, active, enabled, authority, state, model });
  live.current = { client, connected, active, enabled, authority, state, model };
  const runtimeEpoch = useRef({ client, connected, active, authority, revision: 0 });
  if (
    runtimeEpoch.current.client !== client ||
    runtimeEpoch.current.connected !== connected ||
    runtimeEpoch.current.active !== active ||
    runtimeEpoch.current.authority !== authority
  )
    runtimeEpoch.current = {
      client,
      connected,
      active,
      revision: runtimeEpoch.current.revision + 1,
      authority,
    };
  const [form] = useState(() =>
    openTagPublicationForm({
      context: () => {
        const current = live.current;
        const snapshot = current.model.getState().snapshot;
        const session = useSessionStore.getState().sessions[serverId];
        const permissions = session?.serverInfo?.permissions;
        const workspace = session?.workspaces.get(workspaceId);
        let unavailable: string | null = null;
        if (!current.active || !current.enabled) unavailable = "GIT_TOOLS_SOURCE_UNAVAILABLE";
        if (!current.connected || !current.client) unavailable = "GIT_TOOLS_HOST_OFFLINE";
        unavailable = tagSourceUnavailable(serverId, workspaceId) ?? unavailable;
        if (snapshot?.canManageNetwork !== true) unavailable = "GIT_TOOLS_OWNER_REQUIRED";
        return {
          identity: JSON.stringify([
            serverId,
            workspaceId,
            runtimeEpoch.current.revision,
            permissions,
            session?.serverInfo?.features?.gitToolsTagPublication,
            workspace?.workspaceDirectory,
            workspace?.projectRootPath,
            workspace?.projectId,
            workspace?.archivingAt,
          ]),
          unavailable,
          guard: snapshot ? { head: snapshot.head, stateToken: snapshot.stateToken } : null,
        };
      },
      inspect: (remote, ref) => {
        const current = live.current.client;
        if (!current) throw new Error("GIT_TOOLS_HOST_OFFLINE");
        return current.workspaceGitToolsRemotePublicationPreview(workspaceId, {
          action: "tagPublish",
          remote,
          ref,
        });
      },
      publish: (review) =>
        live.current.model.execute(
          {
            kind: "tagPublish",
            remote: review.page.remote,
            ref: review.page.ref,
            localOid: review.page.localOid!,
            reviewToken: review.page.reviewToken,
            confirm: true,
          },
          review.guard,
        ),
    }),
  );
  useEffect(() => () => form.close(), [form]);
  const remoteEditor = useRef<EditingTextInputHandle>(null);
  const refEditor = useRef<EditingTextInputHandle>(null);
  const readEditors = useCallback(() => {
    if (remoteEditor.current) form.setField("remote", remoteEditor.current.getText());
    if (refEditor.current) form.setField("ref", refEditor.current.getText());
  }, [form]);
  const draft = useSyncExternalStore(form.subscribe, form.getState, form.getState);
  useEffect(() => {
    if (!active || !available || !draft.review) return;
    const selection = draft.review;
    const timer = setTimeout(
      () => form.expireReview(selection),
      Math.max(0, Date.parse(selection.page.expiresAt) - Date.now()) + 1,
    );
    return () => clearTimeout(timer);
  }, [form, active, available, draft.review]);
  const [confirmation, setConfirmation] = useState<GitConfirmation | null>(null);
  const [selectedReview, setSelectedReview] = useState<TagPublicationReview | null>(null);
  useEffect(() => {
    if (!available) setConfirmation(null);
  }, [available]);
  const review = useCallback(() => {
    readEditors();
    const selection = form.selectReview();
    if (!selection) return;
    setSelectedReview(selection);
    setConfirmation({
      title: copy("Publish tag"),
      message: copy(
        "Publish {{ref}} ({{oid}}) to remote {{remote}}. This contacts the remote and creates this tag there.",
        { ref: selection.page.ref, oid: selection.page.localOid!, remote: selection.page.remote },
      ),
      operation: {
        kind: "tagPublish",
        remote: selection.page.remote,
        ref: selection.page.ref,
        localOid: selection.page.localOid!,
        reviewToken: selection.page.reviewToken,
        confirm: true,
      },
      snapshot: selection.guard,
      eligibility: {
        expiresAtMs: Date.parse(selection.page.expiresAt),
        check: () => form.check(selection),
        subscribe: (listener) => {
          const stops = [
            form.subscribe(listener),
            model.subscribe(listener),
            useSessionStore.subscribe(listener),
          ];
          return () => stops.forEach((stop) => stop());
        },
      },
    });
  }, [form, copy, model, readEditors]);
  const execute = useCallback<GitToolsModel["execute"]>(
    async (operation, guard) => {
      if (
        !confirmation ||
        !selectedReview ||
        operation !== confirmation.operation ||
        guard?.head !== selectedReview.guard.head ||
        guard.stateToken !== selectedReview.guard.stateToken
      )
        return false;
      const completed = await form.publish(selectedReview);
      if (completed) setConfirmation(null);
      return completed;
    },
    [confirmation, selectedReview, form],
  );
  const changeRemote = useCallback((value: string) => form.setField("remote", value), [form]);
  const changeRef = useCallback((value: string) => form.setField("ref", value), [form]);
  const inspect = useCallback(() => {
    readEditors();
    void form.inspect();
  }, [form, readEditors]);
  const closeConfirmation = useCallback(() => setConfirmation(null), []);
  const reviewProblem = draft.review ? form.check(draft.review) : null;
  const diagnostic =
    draft.diagnostic ??
    reviewProblem ??
    unavailableTagDiagnostic(draft.pending, connected, state.snapshot?.canManageNetwork);
  // Retain the draft through capability/connection updates; unavailable actions stay absent.
  if (!available) return null;
  return (
    <View style={styles.stack} testID="git-tag-publication">
      <Text style={styles.name}>{copy("Publish tag")}</Text>
      <Text style={styles.muted}>
        {copy(
          "Inspect the selected remote before reviewing publication. Existing remote tags are preserved.",
        )}
      </Text>
      <Field label={copy("Remote name")}>
        <FormTextInput
          ref={remoteEditor}
          initialValue={draft.remote}
          onChangeText={changeRemote}
          editable={!draft.pending}
          accessibilityLabel={copy("Remote name")}
          testID="git-tag-publication-remote"
        />
      </Field>
      <Field label={copy("Full tag ref")} hint={copy("For example, refs/tags/v1.0.0")}>
        <FormTextInput
          ref={refEditor}
          initialValue={draft.ref}
          onChangeText={changeRef}
          editable={!draft.pending}
          accessibilityLabel={copy("Full tag ref")}
          testID="git-tag-publication-ref"
        />
      </Field>
      {diagnostic ? (
        <Text
          style={styles.muted}
          accessibilityLiveRegion="polite"
          testID="git-tag-publication-diagnostic"
        >
          {diagnostic}
          {": "}
          {copy("Inspect again before another publication attempt.")}
        </Text>
      ) : null}
      <View style={styles.row}>
        <Button
          size="sm"
          variant="outline"
          disabled={!enabled || draft.pending || !connected}
          onPress={inspect}
          testID="git-tag-publication-inspect"
        >
          {copy("Inspect remote tag")}
        </Button>
        <Button
          size="sm"
          disabled={!draft.review || !!reviewProblem || draft.pending}
          onPress={review}
          testID="git-tag-publication-review"
        >
          {copy("Review publication")}
        </Button>
      </View>
      {confirmation ? (
        <GitConfirmationSheet
          confirmation={confirmation}
          visible={active}
          pending={draft.pending}
          enabled={enabled}
          scopeLabel={copy("Remote tag publication")}
          notice={state.notice}
          onClose={closeConfirmation}
          execute={execute}
        />
      ) : null}
    </View>
  );
}
