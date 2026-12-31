import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { SelectField } from "@/components/ui/select-field";
import { ScrollableCodeSurface } from "@/components/ui/scrollable-code-surface";
import { Switch } from "@/components/ui/switch";
import { useIsCompactFormFactor } from "@/constants/layout";
import { settingsStyles } from "@/styles/settings";
import { useFilePicker } from "@/hooks/use-file-picker";
import { isWeb } from "@/constants/platform";
import { pickSkillFolder } from "./pick-skill-folder";
import * as Clipboard from "expo-clipboard";
import {
  HostConfigurationPreflight,
  type ConfigurationSnapshot,
} from "@/features/safety/configuration-preflight";
import {
  openSetupImport,
  type ImportProject,
  type SetupImportPort,
  type SetupImportModel,
  type SetupImportSeed,
  type SetupImportState,
  type SetupImportPreview,
  type SetupImportRequest,
  type SetupImportResult,
} from "./model";

interface SectionProps {
  serverId?: string;
  scopeKey: string;
  computerName: string;
  projects: ImportProject[];
  port: SetupImportPort;
  available: boolean;
  authority?: unknown;
  /** A caller-owned retained review draft; opening the form never applies it. */
  model?: SetupImportModel;
  /** Draft values chosen by a catalog; review and approval stay with the person. */
  seed?: SetupImportSeed | null;
  /** Render as a collapsed settings disclosure instead of a titled section. */
  disclosure?: boolean;
  /** Controlled disclosure expansion. */
  open?: boolean;
  onOpenChange?(open: boolean): void;
}
interface FormProps {
  model: SetupImportModel;
  state: SetupImportState;
  size: "sm" | "md";
  available: boolean;
}
export function SetupImportSection(props: SectionProps) {
  return <ImportForm key={props.scopeKey} {...props} />;
}
function ImportForm({
  serverId,
  computerName,
  projects,
  port,
  available,
  authority,
  model: suppliedModel,
  seed,
  disclosure = false,
  open,
  onOpenChange,
}: SectionProps) {
  const [model] = useState(() => suppliedModel ?? openSetupImport(port, seed ?? undefined));
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  useEffect(() => {
    model.activate();
    return suppliedModel ? undefined : model.close;
  }, [model, suppliedModel]);
  useEffect(() => {
    if (seed) model.seed(seed);
  }, [seed, model]);
  useEffect(() => {
    if (!available) model.back();
  }, [available, model]);
  useEffect(() => {
    model.back();
  }, [authority, model]);
  const body = (
    <View style={disclosure ? styles.formInDisclosure : styles.form}>
      <Text style={settingsStyles.rowHint}>
        Import into a project on {computerName}. Existing skill editors stay available.
      </Text>
      <ProjectField projects={projects} state={state} model={model} size={size} />
      {!available ? (
        <Text accessibilityLiveRegion="polite" style={settingsStyles.rowHint}>
          Connect to a computer with setup import support and project access. Your draft stays here.
        </Text>
      ) : null}
      {state.preview ? (
        <ReviewPanel
          model={model}
          state={state}
          size={size}
          available={available}
          preview={state.preview}
          serverId={serverId}
        />
      ) : (
        <DraftPanel model={model} state={state} size={size} available={available} />
      )}
      {state.error ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
          {state.error}
        </Text>
      ) : null}
    </View>
  );
  if (disclosure)
    return (
      <SettingsDisclosureRow
        title="Import reviewed setup"
        description="Bring your own skill, instructions or MCP reference. Nothing is written until you review and approve it."
        open={open}
        onOpenChange={onOpenChange}
        testID="setup-import"
      >
        {body}
      </SettingsDisclosureRow>
    );
  return (
    <SettingsSection title="Import reviewed setup">
      <SettingsCard>{body}</SettingsCard>
    </SettingsSection>
  );
}
function ProjectField({
  projects,
  state,
  model,
  size,
}: Pick<SectionProps, "projects"> & Omit<FormProps, "available">) {
  const display = useMemo(
    () => (state.project ? { label: state.project.name } : null),
    [state.project],
  );
  const options = useMemo(
    () => projects.map((project) => ({ id: project.id, value: project.id, label: project.name })),
    [projects],
  );
  const select = useCallback(
    (id: string) => model.selectProject(projects.find((project) => project.id === id) ?? null),
    [model, projects],
  );
  return (
    <SelectField
      label="Project"
      value={state.project?.id ?? null}
      selectedDisplay={display}
      options={options}
      placeholder="Choose a project"
      emptyText="No active projects on this computer"
      onChange={select}
      size={size}
      disabled={state.busy}
      testID="setup-import-project"
      triggerTestID="setup-import-project-trigger"
    />
  );
}
const TARGET_OPTIONS = ["agents", "claude", "codex", "github"].map((value) => ({
  id: value,
  value: value as SetupImportRequest["target"],
  label: `.${value}`,
}));
function TargetField({ model, state, size }: Omit<FormProps, "available">) {
  const display = useMemo(() => ({ label: `.${state.target}` }), [state.target]);
  const change = useCallback(
    (value: SetupImportRequest["target"]) => model.change("target", value),
    [model],
  );
  return (
    <SelectField
      label="Destination namespace"
      value={state.target}
      selectedDisplay={display}
      options={TARGET_OPTIONS}
      onChange={change}
      placeholder="Choose destination"
      emptyText="No destinations"
      size={size}
      disabled={state.busy}
    />
  );
}
function KindButton({
  model,
  state,
  size,
  kind,
  label,
}: Omit<FormProps, "available"> & { kind: SetupImportRequest["kind"]; label: string }) {
  const choose = useCallback(() => model.change("kind", kind), [model, kind]);
  return (
    <Button
      size={size}
      variant={state.kind === kind ? "secondary" : "outline"}
      onPress={choose}
      disabled={state.busy}
    >
      {label}
    </Button>
  );
}
type DraftKey = "namespace" | "source" | "text" | "companions";
function DraftField({
  model,
  state,
  size,
  field,
  label,
  placeholder,
  multiline = false,
}: Omit<FormProps, "available"> & {
  field: DraftKey;
  label: string;
  placeholder?: string;
  multiline?: boolean;
}) {
  const input = useRef<EditingTextInputHandle>(null);
  const text = state[field];
  useEffect(() => {
    if (input.current && input.current.getText() !== text) input.current.replaceText(text);
  }, [text]);
  const change = useCallback((value: string) => model.change(field, value), [model, field]);
  const name = field === "text" ? "Selected file content" : label;
  const testId = field === "text" ? "setup-import-content" : `setup-import-${field}`;
  return (
    <Field label={label}>
      <FormTextInput
        ref={input}
        size={size}
        initialValue={state[field]}
        onChangeText={change}
        multiline={multiline}
        style={multiline ? styles.input : undefined}
        placeholder={placeholder}
        accessibilityLabel={name}
        testID={testId}
        editable={!state.busy}
      />
    </Field>
  );
}
function contentLabel(kind: SetupImportRequest["kind"]): string {
  if (kind === "skill") return "Selected SKILL.md content";
  if (kind === "mcp-reference") return "Selected MCP configuration";
  return "Selected instructions content";
}
function DraftPanel({ model, state, size, available }: FormProps) {
  const { pickFiles } = useFilePicker();
  const pick = useCallback(() => {
    void model.selectFiles(pickFiles);
  }, [model, pickFiles]);
  const pickFolder = useCallback(() => {
    void model.selectFiles(pickSkillFolder);
  }, [model]);
  const review = useCallback(() => {
    void model.preview();
  }, [model]);
  return (
    <>
      <Button size={size} variant="outline" onPress={pick} disabled={state.busy}>
        Choose SKILL.md and companion files, or a .zip
      </Button>
      {isWeb ? (
        <Button size={size} variant="outline" onPress={pickFolder} disabled={state.busy}>
          Choose a skill folder
        </Button>
      ) : null}
      <View style={styles.actions}>
        <KindButton model={model} state={state} size={size} kind="skill" label="Skill package" />
        <KindButton
          model={model}
          state={state}
          size={size}
          kind="instructions"
          label="Instructions"
        />
        <KindButton
          model={model}
          state={state}
          size={size}
          kind="mcp-reference"
          label="MCP configuration"
        />
      </View>
      {state.kind !== "mcp-reference" ? (
        <TargetField model={model} state={state} size={size} />
      ) : null}
      <DraftField model={model} state={state} size={size} field="namespace" label="Import name" />
      <DraftField
        model={model}
        state={state}
        size={size}
        field="source"
        label="Source and license provenance"
        placeholder="For example: team skill export, MIT"
      />
      <DraftField
        model={model}
        state={state}
        size={size}
        field="text"
        label={contentLabel(state.kind)}
        multiline
      />
      {state.kind === "skill" ? (
        <DraftField
          model={model}
          state={state}
          size={size}
          field="companions"
          label="Companion text files (JSON array)"
          placeholder={'[{"path":"references/guide.md","content":"..."}]'}
          multiline
        />
      ) : null}
      <Text style={settingsStyles.rowHint}>
        Include license and referenced text files. A folder or zip keeps its paths; separate files
        come by name, so set nested paths in companion JSON before review. Scripts, hooks and
        credential-bearing files are rejected as a whole package. Importing instructions may
        influence future agent actions; it grants no executable trust.
      </Text>
      <Button
        size={size}
        onPress={review}
        disabled={!available || state.busy}
        loading={state.busy}
        testID="setup-import-preview"
      >
        Review import
      </Button>
    </>
  );
}
function statusLabel(status: SetupImportPreview["files"][number]["status"]): string {
  if (status === "new") return "New file";
  if (status === "identical") return "Already identical — skipped";
  return "Conflict — existing file will be preserved";
}
function FileReview({ file }: { file: SetupImportPreview["files"][number] }) {
  return (
    <View style={styles.review}>
      <Text selectable style={settingsStyles.rowTitle}>
        {file.path}
      </Text>
      <Text style={settingsStyles.rowHint}>{statusLabel(file.status)}</Text>
      {file.previousContent !== null && file.status === "conflict" ? (
        <ScrollableCodeSurface accessibilityLabel={`Existing ${file.path}`} maxHeight={180}>
          {file.previousContent}
        </ScrollableCodeSurface>
      ) : null}
      <ScrollableCodeSurface accessibilityLabel={`Proposed ${file.path}`} maxHeight={240}>
        {file.content}
      </ScrollableCodeSurface>
    </View>
  );
}
function ResultSummary({ result }: { result: SetupImportResult }) {
  return (
    <View accessibilityLiveRegion="polite">
      <Text style={settingsStyles.rowTitle}>
        {result.status === "imported" ? "Import complete" : "Import needs recovery"}
      </Text>
      {result.files.map((file) => (
        <Text key={file.path} selectable style={settingsStyles.rowHint}>
          {file.path}: {file.status}
          {file.error ? ` (${file.error})` : ""}
        </Text>
      ))}
      <Text style={settingsStyles.rowHint}>
        Review again to retry. Identical files are skipped; failed companions keep the skill
        definition inactive. Availability in a running conversation is not verified.
      </Text>
    </View>
  );
}
function ScanFindings({ scan }: { scan: NonNullable<SetupImportPreview["scan"]> }) {
  return (
    <View testID="setup-import-scan">
      <Text style={settingsStyles.rowTitle}>
        {scan.status === "unscanned"
          ? "The skill guard could not scan this package."
          : "The skill guard flagged this package."}
      </Text>
      <Text style={settingsStyles.rowHint}>
        Findings are advisory and come from a static text scan. Review every file before importing.
      </Text>
      {scan.findings.slice(0, 20).map((finding) => (
        <Text
          key={`${finding.path ?? "package"}-${finding.message}`}
          selectable
          style={settingsStyles.rowHint}
        >
          {finding.path ? `${finding.path}: ` : ""}
          {finding.message}
        </Text>
      ))}
    </View>
  );
}
function ReviewApproval({
  model,
  state,
  conflict,
}: {
  model: SetupImportModel;
  state: SetupImportState;
  conflict: boolean;
}) {
  if (conflict)
    return (
      <Text style={settingsStyles.rowHint}>
        Choose another import name, or use the existing skill/file editor to merge changes. Import
        never overwrites existing content.
      </Text>
    );
  return (
    <View style={styles.approval}>
      <Switch
        value={state.reviewed}
        onValueChange={model.approve}
        accessibilityLabel="I reviewed every proposed file and its source"
        testID="setup-import-approved"
        disabled={state.busy}
      />
      <Text style={[settingsStyles.rowHint, styles.approvalLabel]}>
        {state.preview?.scan?.requiresAcknowledgement
          ? "I reviewed every proposed file, its source and the skill guard findings."
          : "I reviewed every proposed file and its source."}
      </Text>
    </View>
  );
}
function ReviewActions({
  model,
  state,
  size,
  available,
  conflict,
}: FormProps & { conflict: boolean }) {
  const review = useCallback(() => {
    void model.preview();
  }, [model]);
  const apply = useCallback(() => {
    void model.apply();
  }, [model]);
  return (
    <View style={styles.actions}>
      <Button size={size} variant="outline" onPress={model.back} disabled={state.busy}>
        Back to draft
      </Button>
      <Button size={size} onPress={review} variant="outline" disabled={!available || state.busy}>
        Review again
      </Button>
      <Button
        size={size}
        onPress={apply}
        disabled={!available || state.busy || !state.reviewed || conflict}
        loading={state.busy}
        testID="setup-import-apply"
      >
        Import reviewed files
      </Button>
    </View>
  );
}
function ReviewPanel({
  model,
  state,
  size,
  available,
  preview,
  serverId,
}: FormProps & { preview: SetupImportPreview; serverId?: string }) {
  const preflightSelection = useMemo(
    () => ({ kind: "setup-import" as const, id: preview.revision }),
    [preview.revision],
  );
  const conflict = preview.files.some((file) => file.status === "conflict");
  const draft = useMemo<ConfigurationSnapshot>(
    () => ({
      kind: "setup-import",
      source: preview.source,
      version: preview.revision,
      inventoryComplete: state.excluded.length === 0,
      files: preview.files.map((file) => ({ path: file.path, content: file.content })),
    }),
    [preview, state.excluded],
  );
  return (
    <>
      <Text selectable style={settingsStyles.rowTitle}>
        {preview.destination}
      </Text>
      <Text style={settingsStyles.rowHint}>Source: {preview.source}</Text>
      {state.kind === "mcp-reference" ? (
        <Text style={settingsStyles.rowHint}>
          Saved as an inert project reference. Tools must be reviewed and connected separately;
          local commands run on the computer when a new agent starts. Credential fields are excluded
          and must be entered through Tools.
        </Text>
      ) : null}
      {state.excluded.map((item) => (
        <Text key={item} style={settingsStyles.rowHint}>
          Excluded: {item}
        </Text>
      ))}
      {preview.scan?.requiresAcknowledgement ? <ScanFindings scan={preview.scan} /> : null}
      {preview.files.map((file) => (
        <FileReview key={file.path} file={file} />
      ))}
      {serverId && (
        <HostConfigurationPreflight
          serverId={serverId}
          projectId={state.project?.id}
          selection={preflightSelection}
          draft={draft}
          active={available && !state.busy}
        />
      )}
      <ReviewApproval model={model} state={state} conflict={conflict} />
      {state.result ? <ResultSummary result={state.result} /> : null}
      {state.kind === "mcp-reference" && state.result?.status === "imported" ? (
        <CopyToolsConfig
          text={preview.files.find((file) => file.path.endsWith("/mcp.json"))?.content ?? ""}
          size={size}
        />
      ) : null}
      <ReviewActions
        model={model}
        state={state}
        size={size}
        available={available}
        conflict={conflict}
      />
    </>
  );
}
function CopyToolsConfig({ text, size }: { text: string; size: "sm" | "md" }) {
  const [status, setStatus] = useState<string | null>(null);
  const copy = useCallback(() => {
    void Clipboard.setStringAsync(text).then(
      () =>
        setStatus(
          "Copied. Open AI & Agents → Tools → Paste configuration to review and connect it.",
        ),
      () => setStatus("Copy failed. Select the reviewed configuration above to copy it manually."),
    );
  }, [text]);
  return (
    <View style={styles.review}>
      <Button size={size} variant="outline" onPress={copy}>
        Copy reviewed Tools configuration
      </Button>
      {status ? (
        <Text accessibilityLiveRegion="polite" style={settingsStyles.rowHint}>
          {status}
        </Text>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  form: { padding: theme.spacing[4], gap: theme.spacing[3] },
  formInDisclosure: { gap: theme.spacing[3] },
  input: { minHeight: 120, textAlignVertical: "top" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  review: { gap: theme.spacing[2], paddingVertical: theme.spacing[2] },
  approval: { flexDirection: "row", gap: theme.spacing[3], alignItems: "center" },
  approvalLabel: { flex: 1, minWidth: 0 },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
}));
