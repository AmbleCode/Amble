import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type {
  EnvironmentAction,
  EnvironmentRecipe,
  EnvironmentReview,
  EnvironmentRuntime,
} from "@getpaseo/protocol/workspace-environments";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { StatusBadge } from "@/components/ui/status-badge";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useIsCompactFormFactor } from "@/constants/layout";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";
import type { EnvironmentPanelState, WorkspaceEnvironmentsModel } from "./model";

const actionLabels: Record<EnvironmentAction, string> = {
  create: "Create environment",
  suspend: "Suspend",
  resume: "Resume",
  destroy: "Destroy environment",
  reconcile: "Check provider state",
};
const pendingLabels: Record<string, string> = {
  list: "Refreshing environment…",
  save: "Saving recipes…",
  review: "Preparing review…",
  execute: "Sending command…",
  cancel: "Cancelling command…",
  connect: "Preparing connection…",
};
const experimentalBadge = <StatusBadge label="Experimental" />;

/** Parent supplies a retained, host/project/workspace-specific model and human-readable scope names. */
export function WorkspaceEnvironmentsPanel({
  model,
  computerName,
  projectName,
  workspaceName,
  editRecipesIntent,
}: {
  model: WorkspaceEnvironmentsModel;
  computerName: string;
  projectName: string;
  workspaceName: string;
  editRecipesIntent?: number;
}) {
  const scroll = useRef<ScrollView>(null);
  const revealRecipes = useCallback(() => scroll.current?.scrollToEnd({ animated: false }), []);
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const compact = useIsCompactFormFactor();
  const snapshot = state.load.snapshot;
  const runtime = snapshot?.runtime;
  const busy = Boolean(state.pending) || !state.connected;
  const refresh = useCallback(() => {
    void model.refresh();
  }, [model]);
  const retryDelivery = useCallback(() => {
    void model.retryDelivery();
  }, [model]);
  return (
    <ScrollView
      ref={scroll}
      contentContainerStyle={styles.content}
      testID="workspace-environments-panel"
    >
      <SettingsSection title="Development environment" trailing={experimentalBadge}>
        <Text style={styles.scope}>
          {computerName} · {projectName} · {workspaceName}
        </Text>
        <ConnectionNotice connected={state.connected} />
        <View style={styles.actions}>
          <Button variant="outline" size={compact ? "md" : "sm"} disabled={busy} onPress={refresh}>
            Refresh
          </Button>
        </View>
        <EnvironmentFeedback state={state} />
        {state.uncertainDelivery && !runtime ? (
          <Button variant="outline" disabled={busy} onPress={retryDelivery}>
            Retry reviewed command delivery
          </Button>
        ) : null}
        {runtime ? (
          <RuntimeCard
            runtime={runtime}
            model={model}
            busy={busy}
            dirty={state.draft.dirty}
            compact={compact}
          />
        ) : null}
        {!runtime && state.load.status === "loaded" ? (
          <Text style={styles.note}>No saved environment for this workspace.</Text>
        ) : null}
        <RecipeChoices model={model} state={state} busy={busy} compact={compact} />
      </SettingsSection>
      {state.review ? (
        <CommandReview
          review={state.review}
          model={model}
          computerName={computerName}
          workspaceName={workspaceName}
          busy={busy}
        />
      ) : null}
      <RecipeEditor
        model={model}
        state={state}
        busy={busy}
        compact={compact}
        focusIntent={editRecipesIntent}
        onReveal={revealRecipes}
      />
    </ScrollView>
  );
}

function ConnectionNotice({ connected }: { connected: boolean }) {
  if (connected) return null;
  return (
    <Text accessibilityRole="alert" style={styles.note}>
      Computer disconnected. Reconnect, then refresh the saved environment state.
    </Text>
  );
}

function EnvironmentFeedback({ state }: { state: EnvironmentPanelState }) {
  return (
    <>
      {state.load.status === "loading" ? (
        <Text style={styles.note}>Loading environment…</Text>
      ) : null}
      {state.pending ? (
        <Text accessibilityLiveRegion="polite" style={styles.note}>
          {pendingLabels[state.pending]}
        </Text>
      ) : null}
      {state.error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {state.error.message} ({state.error.code})
        </Text>
      ) : null}
      {state.uncertainDelivery ? (
        <Text accessibilityRole="alert" style={styles.note}>
          Command delivery is unconfirmed. Refresh to check its result before another action.
        </Text>
      ) : null}
    </>
  );
}

function ReviewActionButton({
  model,
  action,
  recipeId,
  compact,
  disabled,
  label,
}: {
  model: WorkspaceEnvironmentsModel;
  action: EnvironmentAction;
  recipeId?: string;
  compact: boolean;
  disabled: boolean;
  label: string;
}) {
  const review = useCallback(() => {
    void model.review(action, recipeId);
  }, [model, action, recipeId]);
  return (
    <Button variant="outline" size={compact ? "md" : "sm"} disabled={disabled} onPress={review}>
      {label}
    </Button>
  );
}

function RuntimeCard({
  runtime,
  model,
  busy,
  dirty,
  compact,
}: {
  runtime: EnvironmentRuntime;
  model: WorkspaceEnvironmentsModel;
  busy: boolean;
  dirty: boolean;
  compact: boolean;
}) {
  const connect = useCallback(() => {
    void model.connect();
  }, [model]);
  const cancel = useCallback(() => {
    void model.cancel();
  }, [model]);
  const controlSize = compact ? "md" : "sm";
  const runningCommand = [
    "creating",
    "suspending",
    "resuming",
    "destroying",
    "reconciling",
  ].includes(runtime.state);
  return (
    <View style={settingsStyles.card}>
      <View style={styles.block}>
        <View style={styles.runtimeHeader}>
          <Text style={styles.runtimeName}>{runtime.recipeName}</Text>
          <StatusBadge
            label={`Last reported: ${runtime.state}`}
            variant={runtime.state === "unknown" ? "warning" : "muted"}
          />
        </View>
        <Text style={styles.note}>{new Date(runtime.updatedAt).toLocaleString()}</Text>
        {runtime.state === "unknown" ? (
          <Text accessibilityRole="alert" style={styles.note}>
            The provider may still have a resource. Check its state before creating another
            environment. Destroy uses the retained recipe and runtime ID.
          </Text>
        ) : null}
        <View style={styles.actions}>
          {runtime.state === "running" ? (
            <Button variant="outline" size={controlSize} disabled={busy} onPress={connect}>
              Connect
            </Button>
          ) : null}
          {runtime.availableActions.map((action) => (
            <ReviewActionButton
              key={action}
              model={model}
              action={action}
              compact={compact}
              disabled={busy || dirty}
              label={actionLabels[action]}
            />
          ))}
          {runningCommand ? (
            <Button variant="outline" size={controlSize} disabled={busy} onPress={cancel}>
              Cancel command
            </Button>
          ) : null}
        </View>
        {runtime.state === "unknown" && !runtime.availableActions.includes("reconcile") ? (
          <Text style={styles.note}>
            This recipe has no reconciliation command. Inspect the provider before reviewing
            destroy.
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function RecipeCard({
  recipe,
  model,
  compact,
  disabled,
}: {
  recipe: EnvironmentRecipe;
  model: WorkspaceEnvironmentsModel;
  compact: boolean;
  disabled: boolean;
}) {
  return (
    <View style={styles.recipe}>
      <Text style={styles.text}>{recipe.name}</Text>
      {recipe.description ? <Text style={styles.note}>{recipe.description}</Text> : null}
      <ReviewActionButton
        model={model}
        action="create"
        recipeId={recipe.id}
        compact={compact}
        disabled={disabled}
        label={`Review ${recipe.name}`}
      />
    </View>
  );
}

function RecipeChoices({
  model,
  state,
  busy,
  compact,
}: {
  model: WorkspaceEnvironmentsModel;
  state: EnvironmentPanelState;
  busy: boolean;
  compact: boolean;
}) {
  const catalog = state.load.snapshot?.catalog;
  const runtime = state.load.snapshot?.runtime;
  const showRecipes = (!runtime || runtime.state === "destroyed") && !state.uncertainDelivery;
  return (
    <>
      {showRecipes
        ? catalog?.recipes.map((recipe) => (
            <RecipeCard
              key={recipe.id}
              recipe={recipe}
              model={model}
              compact={compact}
              disabled={busy || state.draft.dirty}
            />
          ))
        : null}
      {catalog?.recipes.length === 0 ? (
        <Text style={styles.note}>
          Add a repository recipe below, save it, then review its create command.
        </Text>
      ) : null}
      {state.draft.dirty ? (
        <Text style={styles.note}>
          Save or reload your recipe draft before reviewing a command.
        </Text>
      ) : null}
    </>
  );
}

function CommandReview({
  review,
  model,
  computerName,
  workspaceName,
  busy,
}: {
  review: EnvironmentReview;
  model: WorkspaceEnvironmentsModel;
  computerName: string;
  workspaceName: string;
  busy: boolean;
}) {
  const execute = useCallback(async () => {
    const reviewId = review.reviewId;
    if (!reviewId) return;
    if (
      review.action === "destroy" &&
      !(await confirmDialog({
        title: "Destroy environment?",
        message:
          "Run the reviewed destroy command for this workspace. Remote files and compute may be removed.",
        confirmLabel: "Destroy environment",
        destructive: true,
      }))
    )
      return;
    void model.execute(reviewId);
  }, [model, review]);
  const run = useCallback(() => {
    void execute();
  }, [execute]);
  return (
    <SettingsSection title={`Review: ${actionLabels[review.action]}`}>
      <Text style={styles.note}>
        Runs on {computerName} in {workspaceName}. Provider usage may be billed to you. Only
        continue if you trust this command.
      </Text>
      <Text selectable style={styles.code}>
        {JSON.stringify({ file: review.command.file, args: review.command.args }, null, 2)}
      </Text>
      <Text selectable style={styles.code}>
        Recipe SHA256: {review.recipeHash}
      </Text>
      <Text style={styles.note}>
        Runtime revision {review.runtimeRevision} · Timeout {review.command.timeoutSeconds}s ·
        Review expires {new Date(review.expiresAt).toLocaleTimeString()}
      </Text>
      <View style={styles.actions}>
        <Button variant="default" disabled={busy} onPress={run}>
          Run reviewed command
        </Button>
        <Button variant="ghost" disabled={busy} onPress={model.closeReview}>
          Cancel review
        </Button>
      </View>
    </SettingsSection>
  );
}

function RecipeEditor({
  model,
  state,
  busy,
  compact,
  focusIntent,
  onReveal,
}: {
  model: WorkspaceEnvironmentsModel;
  state: EnvironmentPanelState;
  busy: boolean;
  compact: boolean;
  focusIntent?: number;
  onReveal(): void;
}) {
  const input = useRef<EditingTextInputHandle>(null);
  const consumedIntent = useRef<number | undefined>(undefined);
  const snapshot = state.load.snapshot;
  useEffect(() => {
    if (focusIntent === undefined || focusIntent === consumedIntent.current || busy || !snapshot)
      return;
    const frame = requestAnimationFrame(() => {
      if (!input.current) return;
      consumedIntent.current = focusIntent;
      onReveal();
      input.current.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [focusIntent, busy, snapshot, onReveal]);
  const reload = useCallback(async () => {
    if (
      state.draft.dirty &&
      !(await confirmDialog({
        title: "Reload recipe file?",
        message: "This replaces the unsaved recipe draft with the current saved file.",
        confirmLabel: "Reload",
      }))
    )
      return;
    model.reloadDraft();
    input.current?.replaceText(model.getSnapshot().draft.text);
  }, [model, state.draft.dirty]);
  const reloadFile = useCallback(() => {
    void reload();
  }, [reload]);
  const save = useCallback(() => {
    void model.save();
  }, [model]);
  return (
    <SettingsSection title="Repository recipes">
      <Field
        label="environments.json"
        error={
          state.draft.error ??
          (snapshot?.diagnostic === "ENVIRONMENT_INVALID"
            ? "The saved file is invalid. Edit and save valid recipe JSON."
            : null)
        }
      >
        <FormTextInput
          ref={input}
          key={`${model.scope.projectId}:${model.scope.workspaceId}:${state.draft.baseHash ?? "loading"}`}
          accessibilityLabel="Environment recipes JSON"
          initialValue={state.draft.text}
          onChangeText={model.setDraft}
          multiline
          size={compact ? "md" : "sm"}
          style={styles.editor}
          editable={!busy && Boolean(snapshot)}
        />
      </Field>
      <Text style={styles.note}>
        Use executable and argument arrays. Create and resume return a connection; suspend and
        destroy return a state acknowledgement. Commands receive runtime context on stdin. Keep
        secrets in the host’s existing credential owner, not this file.
      </Text>
      <View style={styles.actions}>
        <Button
          variant="outline"
          size={compact ? "md" : "sm"}
          disabled={busy || !state.draft.dirty || !state.draft.baseHash}
          onPress={save}
        >
          Save recipes
        </Button>
        <Button
          variant="ghost"
          size={compact ? "md" : "sm"}
          disabled={busy || !snapshot}
          onPress={reloadFile}
        >
          Reload recipe file
        </Button>
      </View>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  content: { padding: theme.spacing[4], gap: theme.spacing[6], flexGrow: 1 },
  scope: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontFamily: theme.fontFamily.ui,
  },
  text: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontFamily: theme.fontFamily.ui,
  },
  note: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.ui,
  },
  error: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
    fontFamily: theme.fontFamily.ui,
  },
  code: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.code,
    fontFamily: theme.fontFamily.mono,
    flexShrink: 1,
  },
  block: { padding: theme.spacing[3], gap: theme.spacing[2] },
  runtimeHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  runtimeName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    flexShrink: 1,
  },
  recipe: {
    padding: theme.spacing[3],
    gap: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface1,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2], alignItems: "center" },
  editor: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.code,
    minHeight: theme.spacing[20] * 2,
    maxHeight: theme.spacing[20] * 5,
    textAlignVertical: "top",
  },
}));
