import { useCallback, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { DesignContextSelection } from "@/features/knowledge-and-memory/design-context";
import { VerificationChecklist } from "@/features/verification/verification-checklist";
import { ReviewCheckRefSchema, type ReviewPreset } from "@getpaseo/protocol/project-review";
import { openReviewPresets, type ProjectReviewClient, type ReviewPresetsModel } from "./model";
export interface ReviewPresetsPanelProps {
  client: ProjectReviewClient | null;
  cwd: string;
  workspaceId: string | null;
  active: boolean;
  source: "worktree" | "base";
  applying?: boolean;
  onUse?: (selection: DesignContextSelection) => Promise<void>;
  onEvidenceChange?: (receipts: ReturnType<ReviewPresetsModel["getState"]>["receipts"]) => void;
  onPreviewChange?: (preview: ReturnType<ReviewPresetsModel["getState"]>["preview"]) => void;
}
type PanelState = ReturnType<ReviewPresetsModel["getState"]>;
interface ControlsProps {
  model: ReviewPresetsModel;
  state: PanelState;
  disabled: boolean;
  source: "worktree" | "base";
}
const lines = (value: string) =>
  value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
function useCopy() {
  const { t } = useTranslation();
  return (key: string, defaultValue: string) => t(`reviewPresets.${key}`, { defaultValue });
}
export function ReviewPresetsPanel(props: ReviewPresetsPanelProps) {
  return <ScopedPresets key={`${props.cwd}:${props.workspaceId}:${props.source}`} {...props} />;
}
function ScopedPresets({
  client,
  cwd,
  workspaceId,
  active,
  source,
  applying = false,
  onUse,
  onEvidenceChange,
  onPreviewChange,
}: ReviewPresetsPanelProps) {
  const [model] = useState(() => openReviewPresets(cwd, source));
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const [confirm, setConfirm] = useState<"remove" | "reload" | null>(null);
  const copy = useCopy();
  const disabled = !active || !state.available || state.busy || applying;
  useLayoutEffect(() => {
    model.configure({ client, workspaceId, active, draftOwner: onUse });
    return () => model.close();
  }, [model, client, workspaceId, active, onUse]);
  useLayoutEffect(() => {
    onEvidenceChange?.(state.receipts);
  }, [onEvidenceChange, state.receipts]);
  useLayoutEffect(() => {
    onPreviewChange?.(state.dirty ? null : state.preview);
  }, [onPreviewChange, state.preview, state.dirty]);
  const askReload = useCallback(() => setConfirm("reload"), []);
  const askRemove = useCallback(() => setConfirm("remove"), []);
  const cancel = useCallback(() => setConfirm(null), []);
  const confirmAction = useCallback(() => {
    if (confirm === "remove") model.remove();
    else void model.discardAndReload();
    setConfirm(null);
  }, [model, confirm]);
  const selected = state.selected ? state.drafts[state.selected] : undefined;
  return (
    <View style={styles.section} testID={`review-presets-${source}`}>
      <Introduction source={source} available={state.available} />
      <ControlBar
        state={state}
        model={model}
        disabled={disabled}
        source={source}
        askReload={askReload}
      />
      {state.busy ? (
        <Text style={styles.body} accessibilityLiveRegion="polite">
          {copy("busy", "Working with review policy and evidence...")}
        </Text>
      ) : null}
      {state.error ? (
        <Text style={styles.body} accessibilityRole="alert">
          {errorCopy(state.error, copy)}
        </Text>
      ) : null}
      <PresetSelection state={state} model={model} disabled={disabled} source={source} />
      {selected && source === "worktree" ? (
        <PresetEditor
          key={`${selected.id}:${state.editorVersion}`}
          preset={selected}
          disabled={disabled || !state.loaded}
          edit={model.edit}
        />
      ) : null}
      {selected && source === "base" ? (
        <Text style={styles.body}>{selected.instructions}</Text>
      ) : null}
      {selected ? (
        <PolicyActions
          state={state}
          model={model}
          disabled={disabled}
          source={source}
          askRemove={askRemove}
        />
      ) : null}
      {state.dirty ? (
        <Text style={styles.body}>
          {copy("unsaved", "Unsaved edits. Save before previewing or using this policy.")}
        </Text>
      ) : null}
      {confirm ? (
        <Confirmation kind={confirm} disabled={disabled} confirm={confirmAction} cancel={cancel} />
      ) : null}
      <PolicyPreview state={state} model={model} disabled={disabled} onUse={onUse} />
      {state.applied ? (
        <Text style={styles.body} accessibilityLiveRegion="polite">
          {copy("applied", "Policy added to the unsent request.")}
        </Text>
      ) : null}
    </View>
  );
}
function Introduction({ source, available }: { source: "worktree" | "base"; available: boolean }) {
  const copy = useCopy();
  return (
    <>
      <Text style={styles.heading}>
        {source === "worktree"
          ? copy("title", "Project review presets")
          : copy("baseTitle", "Review policy and checks")}
      </Text>
      <Text style={styles.body}>
        {source === "worktree"
          ? copy(
              "worktreeScope",
              "Saved in this worktree's review-presets.json (in .amble/, or .lyre/ for older projects). Edit here, review the exact proposal, then explicitly save. Commit approved presets so they can become default remote base policy.",
            )
          : copy(
              "baseScope",
              "Policy comes from the selected computer's default remote base (origin/HEAD), pinned to a commit. This is not the selected PR or native review target's base policy.",
            )}
      </Text>
      {!available ? (
        <Text style={styles.body} accessibilityRole="alert">
          {copy(
            "unavailable",
            "Select a connected workspace with review preset support. Full Access is required.",
          )}
        </Text>
      ) : null}
    </>
  );
}
function ControlBar({
  model,
  state,
  disabled,
  source,
  askReload,
}: ControlsProps & { askReload(): void }) {
  const copy = useCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  return (
    <View style={styles.actions}>
      <Button size={size} variant="outline" disabled={disabled || state.dirty} onPress={model.load}>
        {state.loaded ? copy("reload", "Reload saved presets") : copy("load", "Read saved presets")}
      </Button>
      {source === "worktree" ? (
        <>
          <Button
            size={size}
            variant="outline"
            disabled={disabled || !state.loaded || Object.keys(state.drafts).length >= 24}
            onPress={model.create}
          >
            {copy("new", "New preset")}
          </Button>
          <Button
            size={size}
            disabled={disabled || !state.dirty || !state.loaded}
            onPress={model.save}
          >
            {copy("save", "Save presets")}
          </Button>
        </>
      ) : null}
      {state.dirty ? (
        <Button size={size} variant="outline" disabled={disabled} onPress={askReload}>
          {copy("discard", "Discard edits and reload")}
        </Button>
      ) : null}
    </View>
  );
}
function PresetSelection({ model, state, disabled }: ControlsProps) {
  const copy = useCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const options = useMemo(
    () =>
      Object.values(state.drafts).map((preset) => ({
        id: preset.id,
        value: preset.id,
        label: `${preset.title} | v${preset.version}`,
      })),
    [state.drafts],
  );
  if (!options.length)
    return state.loaded ? (
      <Text style={styles.body}>
        {copy("empty", "No saved review presets in this policy source.")}
      </Text>
    ) : null;
  return (
    <SelectField
      label={copy("preset", "Review preset")}
      value={state.selected}
      selectedDisplay={options.find((option) => option.id === state.selected) ?? null}
      options={options}
      onChange={model.select}
      placeholder={copy("choose", "Choose a preset")}
      emptyText={copy("empty", "No saved review presets")}
      disabled={disabled}
      size={size}
      compactMode="popover"
      triggerTestID="review-preset-selector"
    />
  );
}
function PolicyActions({
  model,
  state,
  disabled,
  source,
  askRemove,
}: ControlsProps & { askRemove(): void }) {
  const copy = useCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  return (
    <View style={styles.actions}>
      {source === "worktree" ? (
        <Button size={size} variant="outline" disabled={disabled} onPress={askRemove}>
          {copy("remove", "Remove preset")}
        </Button>
      ) : null}
      <Button
        size={size}
        variant="outline"
        disabled={disabled || state.dirty || !state.policy?.revision}
        onPress={model.preview}
      >
        {copy("preview", "Preview saved policy")}
      </Button>
    </View>
  );
}
function Confirmation({
  kind,
  disabled,
  confirm,
  cancel,
}: {
  kind: "remove" | "reload";
  disabled: boolean;
  confirm(): void;
  cancel(): void;
}) {
  const copy = useCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  return (
    <View style={styles.section}>
      <Text style={styles.body}>
        {kind === "remove"
          ? copy(
              "confirmRemove",
              "Remove this preset from the proposal? Save presets to persist the removal.",
            )
          : copy(
              "confirmDiscard",
              "Discard the unsaved preset edits and read the current saved version?",
            )}
      </Text>
      <View style={styles.actions}>
        <Button size={size} disabled={disabled} onPress={confirm}>
          {copy("confirm", "Confirm")}
        </Button>
        <Button size={size} variant="outline" onPress={cancel}>
          {copy("cancel", "Cancel")}
        </Button>
      </View>
    </View>
  );
}
function PolicyPreview({
  model,
  state,
  disabled,
  onUse,
}: Omit<ControlsProps, "source"> & Pick<ReviewPresetsPanelProps, "onUse">) {
  const copy = useCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const apply = useCallback(() => {
    if (onUse) void model.use(onUse);
  }, [model, onUse]);
  const preview = state.preview;
  if (!preview) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.heading}>{copy("exactPreview", "Exact review request")}</Text>
      <Text style={styles.meta}>
        {preview.policy.kind === "base"
          ? `${preview.policy.ref} @ ${preview.policy.commit?.slice(0, 12)}`
          : copy("worktreeLabel", "Current worktree policy")}{" "}
        | {preview.digest.slice(0, 12)}
      </Text>
      <Text style={styles.preview} selectable>
        {preview.text}
      </Text>
      {onUse ? (
        <Button size={size} disabled={disabled} onPress={apply}>
          {copy("use", "Add policy to request")}
        </Button>
      ) : null}
      <Text style={styles.body}>
        {copy(
          "unsent",
          "Adding policy preserves an unsent request. Native review keeps its own target and provider flow.",
        )}
      </Text>
      <VerificationChecklist
        preview={preview}
        receipts={state.receipts}
        disabled={disabled}
        onStart={model.start}
        onRefresh={model.refreshReceipt}
      />
    </View>
  );
}
interface EditorProps {
  preset: ReviewPreset;
  disabled: boolean;
  edit(patch: Partial<ReviewPreset>): void;
}
function PresetEditor({ preset, disabled, edit }: EditorProps) {
  const copy = useCopy();
  const title = useCallback((value: string) => edit({ title: value }), [edit]);
  const instructions = useCallback((value: string) => edit({ instructions: value }), [edit]);
  const instructionFiles = useCallback(
    (value: string) => edit({ instructionFiles: lines(value) }),
    [edit],
  );
  const documents = useCallback((value: string) => edit({ documents: lines(value) }), [edit]);
  const decisions = useCallback((value: string) => edit({ decisions: lines(value) }), [edit]);
  return (
    <View style={styles.section}>
      <EditorField
        label={copy("name", "Preset name")}
        value={preset.title}
        disabled={disabled}
        onChange={title}
      />
      <EditorField
        label={copy("instructions", "Reviewed instructions")}
        value={preset.instructions}
        disabled={disabled}
        onChange={instructions}
        multiline
      />
      <EditorField
        label={copy("instructionFiles", "Instruction file references (one path per line)")}
        value={preset.instructionFiles.join("\n")}
        disabled={disabled}
        onChange={instructionFiles}
        multiline
      />
      <EditorField
        label={copy("documents", "Document references (one path per line)")}
        value={preset.documents.join("\n")}
        disabled={disabled}
        onChange={documents}
        multiline
      />
      <EditorField
        label={copy("decisions", "Saved decision IDs (one per line)")}
        value={preset.decisions.join("\n")}
        disabled={disabled}
        onChange={decisions}
        multiline
      />
      <CheckEditor preset={preset} disabled={disabled} edit={edit} />
    </View>
  );
}
function CheckEditor({ preset, disabled, edit }: EditorProps) {
  const copy = useCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const [checks, setChecks] = useState(
    preset.checks.map((check) => `${check.kind}=${check.scriptName}`).join("\n"),
  );
  const parsed = lines(checks).map((line) => {
    const [kind, ...name] = line.split("=");
    return ReviewCheckRefSchema.safeParse({ kind, scriptName: name.join("=") });
  });
  const valid =
    parsed.every((check) => check.success) &&
    new Set(parsed.filter((check) => check.success).map((check) => check.data.kind)).size ===
      parsed.length;
  const update = useCallback(
    (text: string) => {
      setChecks(text);
      const entries = lines(text).map((line) => {
        const [kind, ...name] = line.split("=");
        return { kind, scriptName: name.join("=") };
      });
      edit({ checks: entries as ReviewPreset["checks"] });
    },
    [edit],
  );
  return (
    <Field
      label={copy("checks", "Checks: kind=existing-script-name, one per line")}
      error={
        valid
          ? undefined
          : copy(
              "invalidChecks",
              "Use lint, type, build, test or browser once each, followed by = and an existing script name.",
            )
      }
    >
      <FormTextInput
        initialValue={checks}
        onChangeText={update}
        editable={!disabled}
        size={size}
        multiline
        accessibilityLabel={copy("checks", "Checks: kind=existing-script-name, one per line")}
      />
    </Field>
  );
}
function EditorField({
  label,
  value,
  disabled,
  multiline,
  onChange,
}: {
  label: string;
  value: string;
  disabled: boolean;
  multiline?: boolean;
  onChange(value: string): void;
}) {
  const size = useIsCompactFormFactor() ? "md" : "sm";
  return (
    <Field label={label}>
      <FormTextInput
        initialValue={value}
        onChangeText={onChange}
        editable={!disabled}
        size={size}
        multiline={multiline}
        accessibilityLabel={label}
      />
    </Field>
  );
}
function errorCopy(error: string, copy: ReturnType<typeof useCopy>) {
  if (error === "PROJECT_REVIEW_BASE_UNAVAILABLE")
    return copy(
      "baseUnavailable",
      "The default remote base is unavailable. Configure origin/HEAD through the existing Git owner, then retry. No feature-branch policy was used.",
    );
  if (error === "PROJECT_REVIEW_SOURCE_CHANGED")
    return copy(
      "changed",
      "Policy, references or script setup changed. Review the saved version again before using it.",
    );
  if (error === "PROJECT_REVIEW_INVALID_INPUT")
    return copy(
      "invalid",
      "Correct the proposed preset fields before saving. References must be supported project document paths; check kinds must be unique.",
    );
  if (error === "PROJECT_REVIEW_UNSAVED_EDITS")
    return copy("unsaved", "Unsaved edits. Save or explicitly discard them before reloading.");
  if (error === "PROJECT_REVIEW_BUSY")
    return copy(
      "checkBusy",
      "A reviewed check is already starting or running. Check its existing evidence before retrying.",
    );
  if (error === "PROJECT_REVIEW_DENIED")
    return copy(
      "denied",
      "Access to this workspace was denied. Reconnect with current Full Access and retry.",
    );
  if (error === "PROJECT_REVIEW_CHECK_UNAVAILABLE")
    return copy(
      "checkUnavailable",
      "This check needs an existing one-shot workspace script. Review its setup and preview again.",
    );
  if (error === "PROJECT_REVIEW_RECEIPT_UNAVAILABLE")
    return copy(
      "receiptUnavailable",
      "This execution receipt is no longer available on the selected computer. Existing workspace script history remains its owner.",
    );
  if (error === "PROJECT_REVIEW_LIMIT")
    return copy(
      "limit",
      "The policy or its references exceed the supported size. Shorten the preset or split its references, then preview again.",
    );
  if (error === "PROJECT_REVIEW_SOURCE_UNAVAILABLE")
    return copy(
      "sourceUnavailable",
      "A referenced project document is missing, unsupported or too large. Review the saved file references and retry.",
    );
  if (error === "PROJECT_REVIEW_DECISIONS_UNAVAILABLE")
    return copy(
      "decisionUnavailable",
      "A referenced saved decision is missing or recall is disabled in this policy source. Review its decision references.",
    );
  if (error === "PROJECT_REVIEW_POLICY_INVALID")
    return copy(
      "policyInvalid",
      "The saved review-presets.json is invalid or unsupported. Correct it through Files, then reload; your proposed edits are retained.",
    );
  if (error === "PROJECT_REVIEW_CHECK_CHANGED")
    return copy(
      "checkChanged",
      "Workspace script setup changed or this script is already running. Review the current script setup and preview again.",
    );
  if (error === "PROJECT_REVIEW_DRAFT_FAILED")
    return copy(
      "draftFailed",
      "The policy could not be added to the request. Select the intended conversation or draft and retry.",
    );
  return copy(
    "failed",
    "Review presets are unavailable or access was denied. Check this workspace and its saved references, then retry.",
  );
}
const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[3] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  heading: { color: theme.colors.foreground, fontSize: theme.fontSize.base, fontWeight: "600" },
  body: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  preview: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    padding: theme.spacing[3],
    backgroundColor: theme.colors.accentTint,
    borderRadius: theme.borderRadius.md,
  },
}));
