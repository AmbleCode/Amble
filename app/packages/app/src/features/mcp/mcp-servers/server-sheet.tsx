// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { useTranslation } from "react-i18next";
import { useIsCompactFormFactor } from "@/constants/layout";
import { StyleSheet } from "react-native-unistyles";
import { withUnistyles } from "react-native-unistyles";
import Check from "lucide-react-native/icons/check";
import Eye from "lucide-react-native/icons/eye";
import EyeOff from "lucide-react-native/icons/eye-off";
import Terminal from "lucide-react-native/icons/terminal";
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";

import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import type { Theme } from "@/styles/theme";
import {
  HostConfigurationPreflight,
  type ConfigurationSnapshot,
} from "@/features/safety/configuration-preflight";

import {
  SAVED_SECRET_PLACEHOLDER,
  createSecretDraft,
  draftFromSummary,
  emptyMcpServerDraft,
  issueFor,
  parseArgumentLines,
  validateMcpServerDraft,
  diffMcpServerLaunch,
  type McpLaunchDiffChange,
  type McpServerDraft,
  type SecretDraft,
  type McpValidationCode,
  type McpValidationIssue,
} from "./form-model";

export type McpSheetTarget =
  | { mode: "add" }
  | { mode: "add"; duplicateOf: McpServerSummary; suggestedName: string }
  | { mode: "edit"; server: McpServerSummary };

function describeLaunchChange(
  change: McpLaunchDiffChange,
  t: (key: string, values?: Record<string, string>) => string,
): string {
  switch (change.kind) {
    case "transport":
      return t("settings.aiAgents.tools.launchDiff.transport", {
        defaultValue: "Connection type: {{before}} -> {{after}}",
        before: change.before,
        after: change.after,
      });
    case "command":
      return t("settings.aiAgents.tools.launchDiff.command", {
        defaultValue: "Command: {{before}} -> {{after}}",
        before: change.before || "none",
        after: change.after || "none",
      });
    case "url":
      return t("settings.aiAgents.tools.launchDiff.url", {
        defaultValue: "Server URL: {{before}} -> {{after}}",
        before: change.before || "none",
        after: change.after || "none",
      });
    case "alwaysLoad":
      return t("settings.aiAgents.tools.launchDiff.alwaysLoad", {
        defaultValue: "Always load: {{before}} -> {{after}}",
        before: String(change.before),
        after: String(change.after),
      });
    case "toolFilter":
      return t("settings.aiAgents.tools.launchDiff.toolFilter", {
        defaultValue: "Tool filter: {{before}} -> {{after}}",
        before: change.before || "all tools",
        after: change.after || "all tools",
      });
    case "secret":
      return t("settings.aiAgents.tools.launchDiff.secret", {
        defaultValue: "{{action}} {{field}}: {{name}}",
        action: change.action,
        field: change.field,
        name: change.name,
      });
  }
}

function LaunchDiffNotice({
  target,
  next,
}: {
  target: McpSheetTarget;
  next: McpServerConfig | null;
}) {
  const { t } = useTranslation();
  if (target.mode !== "edit") return null;
  const launchDiff = diffMcpServerLaunch(target.server, next);
  if (!launchDiff.changed) return null;
  return (
    <View style={styles.launchDiff} testID="mcp-sheet-launch-diff">
      <Text style={styles.launchDiffTitle}>
        {t("settings.aiAgents.tools.launchDiff.title", {
          defaultValue: "This changes how the next launch connects",
        })}
      </Text>
      <Text style={styles.launchDiffHint}>
        {t("settings.aiAgents.tools.launchDiff.hint", {
          defaultValue:
            "Saved servers and agents already running keep their current connection until the next launch.",
        })}
      </Text>
      {launchDiff.changes.map((change) => (
        <Text key={JSON.stringify(change)} style={styles.launchDiffLine}>
          {describeLaunchChange(change, t)}
        </Text>
      ))}
    </View>
  );
}

export type McpSaveResult =
  | { ok: true }
  | { ok: false; failure: { code: string; name?: string; diagnostic?: string } };

export interface McpSaveInput {
  servers?: Record<string, McpServerConfig>;
  removeServers?: string[];
}

const ThemedTerminal = withUnistyles(Terminal);
const ThemedCheck = withUnistyles(Check);
const trustIconColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const accentIconColor = (theme: Theme) => ({ color: theme.colors.accent });

const VALIDATION_KEYS: Record<McpValidationCode, string> = {
  nameRequired: "nameRequired",
  nameInvalid: "nameInvalid",
  nameReserved: "nameReserved",
  nameDuplicate: "nameDuplicate",
  commandRequired: "commandRequired",
  urlRequired: "urlRequired",
  urlInsecure: "urlInsecure",
  urlInvalid: "urlInvalid",
  secretKeyInvalid: "secretKeyInvalid",
  secretValueRequired: "secretValueRequired",
  toolFilterInvalid: "toolFilterInvalid",
};

function issueMessage(
  issue: McpValidationIssue,
  t: (key: string, values?: Record<string, string>) => string,
  name = "",
): string {
  return t(`settings.aiAgents.tools.validation.${VALIDATION_KEYS[issue.code]}`, { name });
}

function TypeCard({
  selected,
  title,
  body,
  testID,
  onPress,
}: {
  selected: boolean;
  title: string;
  body: string;
  testID: string;
  onPress(): void;
}) {
  const accessibilityState = useMemo(() => ({ selected, checked: selected }), [selected]);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={accessibilityState}
      onPress={onPress}
      testID={testID}
      style={[styles.typeCard, selected && styles.typeCardSelected]}
    >
      {/* A border alone is a weak "checked" signal, especially in light mode. The dot
          carries the state, and `accessibilityState.checked` carries it to a reader. */}
      <View style={styles.typeCardHeader}>
        <View
          style={[styles.typeIndicator, selected && styles.typeIndicatorSelected]}
          testID={selected ? `${testID}-selected` : `${testID}-unselected`}
        >
          {selected ? <ThemedCheck size={12} uniProps={accentIconColor} /> : null}
        </View>
        <Text style={[styles.typeTitle, selected && styles.typeTitleSelected]}>{title}</Text>
      </View>
      <Text style={styles.typeBody}>{body}</Text>
    </Pressable>
  );
}

/** Item 4: a text button, so "Replace" reads as an action and not as a field. */
function TextAction({
  label,
  onPress,
  testID,
  accessibilityLabel,
}: {
  label: string;
  onPress(): void;
  testID: string;
  accessibilityLabel?: string;
}) {
  const [hovered, setHovered] = useState(false);
  const hoverIn = useCallback(() => setHovered(true), []);
  const hoverOut = useCallback(() => setHovered(false), []);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      onHoverIn={hoverIn}
      onHoverOut={hoverOut}
      testID={testID}
      style={[styles.textAction, hovered && styles.textActionHovered]}
    >
      <Text style={[styles.textActionLabel, hovered && styles.textActionLabelHovered]}>
        {label}
      </Text>
    </Pressable>
  );
}

function SecretRow({
  row,
  index,
  onChange,
  onRemove,
  field,
  disabled,
}: {
  row: SecretDraft;
  index: number;
  onChange(next: SecretDraft): void;
  onRemove(id: string): void;
  field: "env" | "headers";
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const saved = row.value === SAVED_SECRET_PLACEHOLDER;
  const SecretIcon = row.revealed ? EyeOff : Eye;
  let secretActionLabel = t(
    `settings.aiAgents.tools.field.${row.revealed ? "hideSecret" : "revealSecret"}`,
  );
  if (saved) secretActionLabel = t("settings.aiAgents.tools.field.replace");

  const changeKey = useCallback((key: string) => onChange({ ...row, key }), [onChange, row]);
  const changeValue = useCallback(
    (value: string) => onChange({ ...row, value, revealed: false }),
    [onChange, row],
  );
  const replaceOrReveal = useCallback(() => {
    if (saved) {
      // Replace clears the mask so a new value can be typed; untouched
      // keeps the stored secret, which the host resolves on write.
      onChange({ ...row, value: "" });
      return;
    }
    onChange({ ...row, revealed: !row.revealed });
  }, [onChange, row, saved]);
  const remove = useCallback(() => onRemove(row.id), [onRemove, row.id]);

  return (
    <View style={compact ? styles.secretRowStacked : styles.secretRow}>
      <FormTextInput
        initialValue={row.key}
        placeholder={t("settings.aiAgents.tools.field.secretName")}
        onChangeText={changeKey}
        autoCapitalize="none"
        autoCorrect={false}
        style={compact ? styles.secretKeyStacked : styles.secretKey}
        testID={`mcp-sheet-${field}-key-${index}`}
        editable={!disabled}
      />
      <FormTextInput
        initialValue={row.value}
        onChangeText={changeValue}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry={!row.revealed}
        style={styles.secretValue}
        testID={`mcp-sheet-${field}-value-${index}`}
        editable={!disabled}
      />
      <Button
        size="sm"
        variant="ghost"
        onPress={replaceOrReveal}
        testID={`mcp-sheet-${field}-${saved ? "replace" : "reveal"}-${index}`}
        accessibilityLabel={secretActionLabel}
      >
        {saved ? secretActionLabel : <SecretIcon size={14} />}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onPress={remove}
        testID={`mcp-sheet-${field}-remove-${index}`}
        accessibilityLabel={t("settings.aiAgents.tools.actions.cancel")}
        disabled={disabled}
      >
        ×
      </Button>
    </View>
  );
}

function SecretRows({
  rows,
  onChange,
  onRemove,
  addLabel,
  field,
  disabled,
}: {
  rows: readonly SecretDraft[];
  onChange(next: SecretDraft[]): void;
  onRemove(id: string): void;
  addLabel: string;
  field: "env" | "headers";
  disabled: boolean;
}) {
  const changeRow = useCallback(
    (next: SecretDraft) => onChange(rows.map((row) => (row.id === next.id ? next : row))),
    [onChange, rows],
  );
  const addRow = useCallback(() => {
    onChange([...rows, createSecretDraft()]);
  }, [onChange, rows]);
  return (
    <View style={styles.secretGroup} testID={`mcp-sheet-secrets-${field}`}>
      {rows.map((row, index) => (
        <SecretRow
          key={row.id}
          row={row}
          index={index}
          onChange={changeRow}
          onRemove={onRemove}
          field={field}
          disabled={disabled}
        />
      ))}
      <TextAction label={addLabel} onPress={addRow} testID={`mcp-sheet-${field}-add`} />
    </View>
  );
}

function ServerSheetFooter({
  saveError,
  showDisabledReason,
  firstUnmet,
  name,
  saving,
  editing,
  onClose,
  onSubmit,
}: {
  saveError: string | null;
  showDisabledReason: boolean;
  firstUnmet: McpValidationIssue | null;
  name: string;
  saving: boolean;
  editing: boolean;
  onClose(): void;
  onSubmit(): void;
}) {
  const { t } = useTranslation();
  let submitLabel = t("settings.aiAgents.tools.actions.add");
  if (editing) submitLabel = t("settings.aiAgents.tools.actions.save");
  if (saving) submitLabel = t("settings.aiAgents.tools.actions.saving");

  return (
    <View style={styles.footer}>
      {saveError ? (
        <Text style={styles.footerError} testID="mcp-sheet-save-error">
          {saveError}
        </Text>
      ) : null}
      <View style={styles.footerActions}>
        {/* An untouched form shows a disabled primary and nothing else. The reason
            appears on the button row once the person has touched the form or
            pressed the primary, so a disabled control is never unexplained. */}
        {showDisabledReason && firstUnmet ? (
          <Text style={styles.footerHint} testID="mcp-sheet-first-unmet">
            {issueMessage(firstUnmet, t, name)}
          </Text>
        ) : null}
        <Button size="sm" variant="ghost" onPress={onClose} testID="mcp-sheet-cancel">
          {t("settings.aiAgents.tools.actions.cancel")}
        </Button>
        <Button
          size="sm"
          variant="default"
          onPress={onSubmit}
          disabled={firstUnmet !== null || saving}
          testID="mcp-sheet-submit"
        >
          {submitLabel}
        </Button>
      </View>
    </View>
  );
}

export function McpServerSheet({
  serverId,
  computerName,
  target,
  existingNames,
  onClose,
  onSave,
  visible = true,
}: {
  serverId?: string;
  computerName: string;
  target: McpSheetTarget;
  existingNames: readonly string[];
  onClose(): void;
  onSave(input: McpSaveInput): Promise<McpSaveResult>;
  /** Hide presentation while retaining the draft owned by this component. */
  visible?: boolean;
}) {
  const { t } = useTranslation();
  const editing = target.mode === "edit";

  const [draft, setDraft] = useState<McpServerDraft>(() => {
    if (editing) return draftFromSummary(target.server);
    const base = emptyMcpServerDraft();
    if (target.mode === "add" && "duplicateOf" in target && target.duplicateOf) {
      const copy = draftFromSummary(target.duplicateOf);
      return { ...copy, name: target.suggestedName, nameTouched: false };
    }
    return base;
  });
  const [saving, setSaving] = useState(false);
  // Inline errors appear on blur or once a save is attempted, never on an untouched
  // form: telling someone the command is missing before they have typed one reads as
  // a failure rather than a requirement.
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [engaged, setEngaged] = useState(false);
  const showDisabledReason = engaged || submitAttempted;
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showArgs, setShowArgs] = useState(false);

  const validation = useMemo(
    () => validateMcpServerDraft(draft, { existingNames }),
    [draft, existingNames],
  );
  const preflightDraft = useMemo<ConfigurationSnapshot | undefined>(
    () =>
      validation.config
        ? {
            kind: "mcp",
            source: "explicit-edited-configuration",
            version: "editor-v1",
            files: [
              {
                path: "mcp.json",
                content: JSON.stringify({ mcpServers: { [draft.name]: validation.config } }),
              },
            ],
            inventoryComplete: true,
          }
        : undefined,
    [draft.name, validation.config],
  );
  const nameError = draft.nameTouched || submitAttempted ? issueFor(validation, "name") : null;
  const commandError = submitAttempted ? issueFor(validation, "command") : null;
  const urlError = submitAttempted ? issueFor(validation, "url") : null;
  const parsedArgs = useMemo(() => {
    const occurrences = new Map<string, number>();
    return parseArgumentLines(draft.argsText).map((argument) => {
      const occurrence = occurrences.get(argument) ?? 0;
      occurrences.set(argument, occurrence + 1);
      return { argument, key: JSON.stringify([argument, occurrence]) };
    });
  }, [draft.argsText]);

  const patch = useCallback((next: Partial<McpServerDraft>) => {
    setEngaged(true);
    setDraft((current) => ({ ...current, ...next }));
  }, []);

  const selectLocal = useCallback(() => patch({ type: "local" }), [patch]);
  const selectRemote = useCallback(() => patch({ type: "remote" }), [patch]);
  const changeName = useCallback((name: string) => patch({ name }), [patch]);
  const blurName = useCallback(() => patch({ nameTouched: true }), [patch]);
  const changeCommand = useCallback((command: string) => patch({ command }), [patch]);
  const changeArgs = useCallback(
    (argsText: string) => {
      patch({ argsText });
      setShowArgs(true);
    },
    [patch],
  );
  const changeEnv = useCallback((env: SecretDraft[]) => patch({ env }), [patch]);
  const removeEnv = useCallback(
    (id: string) => {
      patch({ env: draft.env.filter((row) => row.id !== id) });
    },
    [draft.env, patch],
  );
  const changeUrl = useCallback((url: string) => patch({ url }), [patch]);
  const changeTransport = useCallback(
    (transport: McpServerDraft["transport"]) => patch({ transport }),
    [patch],
  );
  const changeHeaders = useCallback((headers: SecretDraft[]) => patch({ headers }), [patch]);
  const removeHeader = useCallback(
    (id: string) => {
      patch({ headers: draft.headers.filter((row) => row.id !== id) });
    },
    [draft.headers, patch],
  );
  const changeAlwaysLoad = useCallback((alwaysLoad: boolean) => patch({ alwaysLoad }), [patch]);
  const changeToolFilterInclude = useCallback(
    (toolFilterInclude: string) => patch({ toolFilterInclude }),
    [patch],
  );
  const changeToolFilterExclude = useCallback(
    (toolFilterExclude: string) => patch({ toolFilterExclude }),
    [patch],
  );
  const toolFilterError = submitAttempted ? issueFor(validation, "toolFilter") : null;

  const submit = useCallback(async () => {
    if (saving || !visible) return;
    if (!validation.config || validation.firstUnmet) {
      // The primary is disabled, so this only runs from the keyboard; surface why.
      if (validation.firstUnmet) setSubmitAttempted(true);
      return;
    }
    setSaving(true);
    setSaveError(null);
    const result = await onSave({ servers: { [draft.name.trim()]: validation.config } });
    setSaving(false);
    if (result.ok) {
      onClose();
      return;
    }
    setSaveError(
      t("settings.aiAgents.tools.saveError", {
        diagnostic: result.failure.diagnostic ?? result.failure.code,
      }),
    );
  }, [draft.name, onClose, onSave, saving, t, validation.config, validation.firstUnmet, visible]);

  const pressSubmit = useCallback(() => {
    setEngaged(true);
    void submit();
  }, [submit]);
  const title = editing
    ? t("settings.aiAgents.tools.row.edit")
    : t("settings.aiAgents.tools.actions.add");
  const header = useMemo(() => ({ title }), [title]);
  const footer = useMemo(
    () => (
      <ServerSheetFooter
        saveError={saveError}
        showDisabledReason={showDisabledReason}
        firstUnmet={validation.firstUnmet}
        name={draft.name.trim()}
        saving={saving}
        editing={editing}
        onClose={onClose}
        onSubmit={pressSubmit}
      />
    ),
    [
      draft.name,
      editing,
      onClose,
      pressSubmit,
      saveError,
      saving,
      showDisabledReason,
      validation.firstUnmet,
    ],
  );
  const transportOptions = useMemo(
    () => [
      { value: "http" as const, label: t("settings.aiAgents.tools.field.http") },
      { value: "sse" as const, label: t("settings.aiAgents.tools.field.sse") },
    ],
    [t],
  );
  const tField = (key: string) => t(`settings.aiAgents.tools.field.${key}`);

  return (
    <AdaptiveModalSheet
      keepMounted
      visible={visible}
      onClose={onClose}
      testID="mcp-sheet"
      desktopMaxWidth={560}
      desktopHeight="90%"
      header={header}
      footer={footer}
    >
      <View style={styles.body}>
        <View style={styles.typeGroup} testID="mcp-sheet-type">
          <TypeCard
            selected={draft.type === "local"}
            title={t("settings.aiAgents.tools.type.localTitle")}
            body={t("settings.aiAgents.tools.type.localBody", { computer: computerName })}
            testID="mcp-sheet-type-local"
            onPress={selectLocal}
          />
          <TypeCard
            selected={draft.type === "remote"}
            title={t("settings.aiAgents.tools.type.remoteTitle")}
            body={t("settings.aiAgents.tools.type.remoteBody")}
            testID="mcp-sheet-type-remote"
            onPress={selectRemote}
          />
        </View>

        <Field
          label={tField("name")}
          hint={tField("nameHint")}
          error={nameError ? issueMessage(nameError, t, draft.name.trim()) : null}
          testID="mcp-sheet-field-name"
        >
          <FormTextInput
            initialValue={draft.name}
            onChangeText={changeName}
            onBlur={blurName}
            placeholder={tField("namePlaceholder")}
            autoCapitalize="none"
            autoCorrect={false}
            testID="mcp-sheet-name"
          />
        </Field>

        {draft.type === "local" ? (
          <>
            <Field
              label={tField("command")}
              error={commandError ? issueMessage(commandError, t, draft.name.trim()) : null}
              testID="mcp-sheet-field-command"
            >
              <FormTextInput
                initialValue={draft.command}
                onChangeText={changeCommand}
                placeholder={tField("commandPlaceholder")}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.mono}
                testID="mcp-sheet-command"
              />
            </Field>

            <Field
              label={tField("arguments")}
              hint={tField("argumentsHint")}
              testID="mcp-sheet-field-args"
            >
              <FormTextInput
                initialValue={draft.argsText}
                onChangeText={changeArgs}
                placeholder={tField("argumentsPlaceholder")}
                autoCapitalize="none"
                autoCorrect={false}
                multiline
                numberOfLines={3}
                style={styles.mono}
                testID="mcp-sheet-args"
              />
            </Field>
            {showArgs && parsedArgs.length > 0 ? (
              <View style={styles.chips} testID="mcp-sheet-args-preview">
                {parsedArgs.map(({ argument, key }) => (
                  <View key={key} style={styles.chip}>
                    <Text style={styles.chipText} numberOfLines={1}>
                      {argument}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            <Field label={tField("env")} testID="mcp-sheet-field-env">
              <SecretRows
                rows={draft.env}
                field="env"
                addLabel={tField("addVariable")}
                onChange={changeEnv}
                onRemove={removeEnv}
                disabled={false}
              />
            </Field>
          </>
        ) : (
          <>
            <Field
              label={tField("url")}
              hint={tField("urlHint")}
              error={urlError ? issueMessage(urlError, t, draft.name.trim()) : null}
              testID="mcp-sheet-field-url"
            >
              <FormTextInput
                initialValue={draft.url}
                onChangeText={changeUrl}
                placeholder={tField("urlPlaceholder")}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                style={styles.mono}
                testID="mcp-sheet-url"
              />
            </Field>
            <Field label={tField("transport")} testID="mcp-sheet-field-transport">
              <SegmentedControl
                options={transportOptions}
                value={draft.transport}
                onValueChange={changeTransport}
                testID="mcp-sheet-transport"
              />
            </Field>
            <Field label={tField("headers")} testID="mcp-sheet-field-headers">
              <SecretRows
                rows={draft.headers}
                field="headers"
                addLabel={tField("addHeader")}
                onChange={changeHeaders}
                onRemove={removeHeader}
                disabled={false}
              />
            </Field>
          </>
        )}

        <Field
          label={t("settings.aiAgents.tools.field.toolFilterInclude", {
            defaultValue: "Only include tools (optional)",
          })}
          hint={t("settings.aiAgents.tools.field.toolFilterHint", {
            defaultValue:
              "One tool name or glob per line, up to 64 patterns. Use * as a wildcard, for example search_*.",
          })}
          error={toolFilterError ? issueMessage(toolFilterError, t, draft.name.trim()) : null}
          testID="mcp-sheet-field-tool-filter-include"
        >
          <FormTextInput
            initialValue={draft.toolFilterInclude}
            onChangeText={changeToolFilterInclude}
            placeholder={t("settings.aiAgents.tools.field.toolFilterPlaceholder", {
              defaultValue: "search_*\nread_file",
            })}
            autoCapitalize="none"
            autoCorrect={false}
            multiline
            numberOfLines={2}
            style={styles.mono}
            testID="mcp-sheet-tool-filter-include"
          />
        </Field>
        <Field
          label={t("settings.aiAgents.tools.field.toolFilterExclude", {
            defaultValue: "Exclude tools (optional)",
          })}
          hint={t("settings.aiAgents.tools.field.toolFilterExcludeHint", {
            defaultValue: "Excluded tools stay hidden even when they match the include list.",
          })}
          testID="mcp-sheet-field-tool-filter-exclude"
        >
          <FormTextInput
            initialValue={draft.toolFilterExclude}
            onChangeText={changeToolFilterExclude}
            placeholder={t("settings.aiAgents.tools.field.toolFilterPlaceholder", {
              defaultValue: "search_*\nread_file",
            })}
            autoCapitalize="none"
            autoCorrect={false}
            multiline
            numberOfLines={2}
            style={styles.mono}
            testID="mcp-sheet-tool-filter-exclude"
          />
        </Field>

        <SettingsDisclosureRow
          title={t("settings.aiAgents.tools.advanced.title")}
          initiallyOpen={draft.advancedOpen}
          testID="mcp-sheet-advanced"
        >
          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={styles.switchLabel}>
                {t("settings.aiAgents.tools.advanced.alwaysLoadLabel")}
              </Text>
              <Text style={styles.switchHint}>
                {t("settings.aiAgents.tools.advanced.alwaysLoadHint")}
              </Text>
            </View>
            <Switch
              value={draft.alwaysLoad}
              onValueChange={changeAlwaysLoad}
              testID="mcp-sheet-always-load"
              accessibilityLabel={t("settings.aiAgents.tools.advanced.alwaysLoadLabel")}
            />
          </View>
        </SettingsDisclosureRow>

        {/* The optional risk check sits with the review of the next launch. */}
        {serverId && preflightDraft && (
          <HostConfigurationPreflight
            serverId={serverId}
            selection={PREFLIGHT_SELECTION}
            draft={preflightDraft}
            active={visible && !saving}
          />
        )}
        <LaunchDiffNotice target={target} next={validation.config} />

        {/* The trust note is specific to running a program on this computer, so it
            belongs to the local type only. Repeating it on the remote form would restate
            the type card instead of warning about anything new. */}
        {draft.type === "local" ? (
          <View style={styles.trust} testID="mcp-sheet-trust">
            <ThemedTerminal size={14} uniProps={trustIconColor} />
            <Text style={styles.trustText}>
              {t("settings.aiAgents.tools.trust.local", { computer: computerName })}
            </Text>
          </View>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme: Theme) => ({
  body: {
    gap: theme.spacing[4],
    paddingBottom: theme.spacing[6],
  },
  footer: {
    gap: theme.spacing[2],
  },
  footerHint: {
    // Sits on the button row, so it takes the slack the row has rather than
    // pushing the buttons around.
    flex: 1,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  footerError: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.sm,
  },
  launchDiff: {
    gap: theme.spacing[1],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  launchDiffTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  launchDiffHint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  launchDiffLine: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  footerActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
  typeGroup: {
    gap: theme.spacing[2],
  },
  typeCard: {
    gap: 2,
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  typeCardSelected: {
    borderColor: theme.colors.foreground,
  },
  typeCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  typeIndicator: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  typeIndicatorSelected: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accentTint,
  },
  textAction: {
    // Left-aligned with the fields above it, and a text button rather than a chip.
    alignSelf: "flex-start",
    paddingVertical: theme.spacing[1],
    paddingHorizontal: 0,
    minHeight: 32,
    justifyContent: "center",
  },
  textActionHovered: {
    opacity: 0.75,
  },
  textActionLabel: {
    color: theme.colors.accent,
    fontSize: theme.fontSize.sm,
    textDecorationLine: "none",
  },
  textActionLabelHovered: {
    textDecorationLine: "underline",
  },
  typeTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  typeTitleSelected: {
    fontWeight: theme.fontWeight.semibold,
  },
  typeBody: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  mono: {
    fontFamily: "monospace",
  },
  secretGroup: {
    gap: theme.spacing[2],
  },
  secretRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  secretKey: {
    flex: 1,
  },
  // Phones put the name on its own line, over the value and its actions.
  secretRowStacked: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  secretKeyStacked: {
    flexBasis: "100%",
  },
  secretValue: {
    flex: 1,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[1],
  },
  chip: {
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.surface2,
    maxWidth: 220,
  },
  chipText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  switchText: {
    flex: 1,
    gap: 2,
  },
  switchLabel: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  switchHint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  trust: {
    flexDirection: "row",
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  trustText: {
    flex: 1,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));

const PREFLIGHT_SELECTION = { kind: "mcp" as const, id: "selected-editor-draft" };
