import { useCallback, useRef, useState, type ReactElement } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type {
  PublishOwnerScripts,
  PublishScript,
  PublishScriptSuggestion,
} from "@getpaseo/protocol/store-submission";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { EditingTextInput } from "@/components/ui/text-input";
import { storePublishToolsScriptsResources } from "@/i18n/resources/store-publish-tools-scripts";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { formatCommandLine, parseCommandLine } from "./command-line";

type OwnerTextKey = keyof (typeof storePublishToolsScriptsResources)["en"]["ownerScripts"];
type OwnerText = (key: OwnerTextKey, params?: Record<string, string>) => string;

/** Falls back to bundled English when the namespace is not registered (component tests). */
export function useOwnerScriptsText(): OwnerText {
  const { t, i18n } = useTranslation();
  return useCallback<OwnerText>(
    (key, params) => {
      const path = `storePublishTools.ownerScripts.${key}`;
      if (typeof i18n?.exists === "function" && i18n.exists(path)) return t(path, params ?? {});
      return storePublishToolsScriptsResources.en.ownerScripts[key].replace(
        /\{\{(\w+)\}\}/g,
        (_match, name: string) => params?.[name] ?? "",
      );
    },
    [t, i18n],
  );
}

interface Draft {
  kind: "script" | "version";
  /** Remounts the uncontrolled inputs for each new form. */
  revision: number;
  scriptId?: string;
  name: string;
  line: string;
  desktop: boolean;
  credentials: boolean;
  /** The exact argv being reviewed, sent unchanged while the line is not edited. */
  original?: { program: string; args: string[]; line: string };
}

type DraftSeed = Omit<Draft, "revision" | "line" | "original"> & {
  command?: { program: string; args: string[] };
};

interface ChangeResult {
  status: "saved" | "failed";
  message: string;
}

/**
 * Create, edit and delete the saved scripts of this project. The host admits these only for an
 * Owner; `owner.canEdit` just hides controls that would be refused.
 */
export function OwnerScriptsPanel({
  serverId,
  cwd,
  owner,
  scripts,
  disabled,
  onChanged,
}: {
  serverId: string;
  cwd: string;
  owner: PublishOwnerScripts;
  scripts: PublishScript[];
  disabled: boolean;
  onChanged: () => void;
}): ReactElement {
  const text = useOwnerScriptsText();
  const client = useHostRuntimeClient(serverId);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const savingRef = useRef(false);
  const revision = useRef(0);
  const locked = disabled || saving || !client;

  const open = useCallback((seed: DraftSeed) => {
    revision.current += 1;
    const { command, ...rest } = seed;
    const line = command ? formatCommandLine(command.program, command.args) : "";
    setDraft({
      ...rest,
      revision: revision.current,
      line,
      ...(command ? { original: { ...command, line } } : {}),
    });
    setDeleting(null);
    setError("");
  }, []);
  const close = useCallback(() => {
    setDraft(null);
    setError("");
  }, []);

  const change = useCallback(
    async (operation: () => Promise<ChangeResult>) => {
      if (savingRef.current) return;
      savingRef.current = true;
      setSaving(true);
      setError("");
      try {
        const result = await operation();
        if (result.status === "saved") {
          setDraft(null);
          setDeleting(null);
          onChanged();
        } else {
          setError(result.message);
        }
      } catch {
        setError(text("failed"));
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [onChanged, text],
  );

  const save = useCallback(() => {
    if (!draft || !client) return;
    const command =
      draft.original?.line === draft.line ? draft.original : parseCommandLine(draft.line);
    if (!command) {
      setError(text("commandInvalid"));
      return;
    }
    const { program, args } = command;
    void change(() =>
      draft.kind === "version"
        ? client.savePublishVersionStep({
            cwd,
            mode: "command",
            program,
            args,
            credentials: draft.credentials,
          })
        : client.savePublishScript({
            cwd,
            ...(draft.scriptId ? { scriptId: draft.scriptId } : {}),
            label: draft.name,
            program,
            args,
            desktop: draft.desktop,
          }),
    );
  }, [draft, client, cwd, change, text]);

  const setName = useCallback(
    (name: string) => setDraft((current) => current && { ...current, name }),
    [],
  );
  const setLine = useCallback(
    (line: string) => setDraft((current) => current && { ...current, line }),
    [],
  );
  const setDesktop = useCallback(
    (desktop: boolean) => setDraft((current) => current && { ...current, desktop }),
    [],
  );
  const setCredentials = useCallback(
    (credentials: boolean) => setDraft((current) => current && { ...current, credentials }),
    [],
  );
  const createScript = useCallback(
    () => open({ kind: "script", name: "", desktop: false, credentials: false }),
    [open],
  );
  const editScript = useCallback(
    (script: PublishScript) =>
      open({
        kind: "script",
        scriptId: script.id,
        name: script.label,
        desktop: script.desktop === true,
        credentials: false,
        command: { program: script.program ?? script.command, args: script.args ?? [] },
      }),
    [open],
  );
  const addSuggestion = useCallback(
    (suggestion: PublishScriptSuggestion) =>
      open({
        kind: "script",
        scriptId: suggestion.id,
        name: suggestion.label,
        desktop: suggestion.desktop,
        credentials: false,
        command: { program: suggestion.program, args: suggestion.args },
      }),
    [open],
  );
  const requestDelete = useCallback(
    (script: PublishScript) => {
      if (deleting !== script.id) {
        setDeleting(script.id);
        return;
      }
      if (client) void change(() => client.deletePublishScript({ cwd, scriptId: script.id }));
    },
    [deleting, client, cwd, change],
  );

  const suggestions = owner.suggestions.filter((suggestion) => suggestion.status !== "added");

  return (
    <View style={styles.card} testID="store-publish-owner-scripts">
      <Text accessibilityRole="header" style={styles.title}>
        {text("heading")}
      </Text>
      <Text style={styles.hint}>{text("hint")}</Text>
      {owner.canEdit ? null : <Text style={styles.hint}>{text("ownerOnly")}</Text>}
      {scripts.length === 0 ? <Text style={styles.hint}>{text("empty")}</Text> : null}
      {scripts.map((script) => (
        <ScriptRow
          key={script.id}
          script={script}
          canEdit={owner.canEdit}
          locked={locked}
          confirmingDelete={deleting === script.id}
          text={text}
          onEdit={editScript}
          onDelete={requestDelete}
        />
      ))}
      {owner.canEdit && !draft ? (
        <Button
          variant="secondary"
          onPress={createScript}
          disabled={locked}
          testID="store-publish-owner-script-new"
        >
          {text("add")}
        </Button>
      ) : null}
      {draft ? (
        <View style={styles.form} testID="store-publish-owner-script-form">
          {draft.kind === "script" ? (
            <>
              <Text style={styles.hint}>{text("name")}</Text>
              <EditingTextInput
                key={`name-${draft.revision}`}
                initialValue={draft.name}
                onChangeText={setName}
                editable={!saving}
                accessibilityLabel={text("name")}
                testID="store-publish-owner-script-name"
                style={styles.input}
              />
            </>
          ) : null}
          <Text style={styles.hint}>{text("command")}</Text>
          <EditingTextInput
            key={`command-${draft.revision}`}
            initialValue={draft.line}
            onChangeText={setLine}
            editable={!saving}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel={text("command")}
            testID="store-publish-owner-script-command"
            style={styles.code}
          />
          <Text style={styles.hint}>{text("commandHint")}</Text>
          <View style={styles.switchRow}>
            <Text style={styles.label}>
              {draft.kind === "script" ? text("desktop") : text("versionCredentials")}
            </Text>
            <Switch
              value={draft.kind === "script" ? draft.desktop : draft.credentials}
              onValueChange={draft.kind === "script" ? setDesktop : setCredentials}
              disabled={saving}
              accessibilityLabel={
                draft.kind === "script" ? text("desktop") : text("versionCredentials")
              }
              testID="store-publish-owner-script-option"
            />
          </View>
          <View style={styles.actions}>
            <Button
              onPress={save}
              disabled={
                locked || !draft.line.trim() || (draft.kind === "script" && !draft.name.trim())
              }
              testID="store-publish-owner-script-save"
            >
              {text("save")}
            </Button>
            <Button variant="secondary" onPress={close} disabled={saving}>
              {text("cancel")}
            </Button>
          </View>
        </View>
      ) : null}
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      {suggestions.length > 0 ? (
        <View style={styles.section} testID="store-publish-script-suggestions">
          <Text style={styles.title}>{text("suggestions")}</Text>
          <Text style={styles.hint}>{text("suggestionsHint")}</Text>
          {suggestions.map((suggestion) => (
            <SuggestionRow
              key={suggestion.id}
              suggestion={suggestion}
              canEdit={owner.canEdit}
              locked={locked}
              text={text}
              onAdd={addSuggestion}
            />
          ))}
        </View>
      ) : null}
      <VersionStep
        cwd={cwd}
        client={client}
        owner={owner}
        locked={locked}
        text={text}
        onOpen={open}
        onChange={change}
      />
    </View>
  );
}

function ScriptRow({
  script,
  canEdit,
  locked,
  confirmingDelete,
  text,
  onEdit,
  onDelete,
}: {
  script: PublishScript;
  canEdit: boolean;
  locked: boolean;
  confirmingDelete: boolean;
  text: OwnerText;
  onEdit: (script: PublishScript) => void;
  onDelete: (script: PublishScript) => void;
}): ReactElement {
  const edit = useCallback(() => onEdit(script), [onEdit, script]);
  const remove = useCallback(() => onDelete(script), [onDelete, script]);
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{script.label}</Text>
      <Text style={styles.mono}>{script.command}</Text>
      {script.needsReview ? (
        <Text style={styles.error}>{text("needsReview", { label: script.label })}</Text>
      ) : null}
      {canEdit ? (
        <View style={styles.actions}>
          <Button
            variant="secondary"
            onPress={edit}
            disabled={locked}
            testID={`store-publish-owner-script-edit-${script.id}`}
          >
            {text("edit")}
          </Button>
          <Button
            variant="secondary"
            onPress={remove}
            disabled={locked}
            testID={`store-publish-owner-script-delete-${script.id}`}
          >
            {confirmingDelete ? text("confirmDelete", { label: script.label }) : text("delete")}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

function SuggestionRow({
  suggestion,
  canEdit,
  locked,
  text,
  onAdd,
}: {
  suggestion: PublishScriptSuggestion;
  canEdit: boolean;
  locked: boolean;
  text: OwnerText;
  onAdd: (suggestion: PublishScriptSuggestion) => void;
}): ReactElement {
  const add = useCallback(() => onAdd(suggestion), [onAdd, suggestion]);
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{suggestion.label}</Text>
      <Text style={styles.mono}>{suggestion.command}</Text>
      {suggestion.status === "changed" ? <Text style={styles.hint}>{text("differs")}</Text> : null}
      {canEdit ? (
        <Button
          variant="secondary"
          onPress={add}
          disabled={locked}
          testID={`store-publish-suggestion-add-${suggestion.id}`}
        >
          {suggestion.status === "changed" ? text("reviewSuggestion") : text("addSuggestion")}
        </Button>
      ) : null}
    </View>
  );
}

function VersionStep({
  cwd,
  client,
  owner,
  locked,
  text,
  onOpen,
  onChange,
}: {
  cwd: string;
  client: ReturnType<typeof useHostRuntimeClient>;
  owner: PublishOwnerScripts;
  locked: boolean;
  text: OwnerText;
  onOpen: (seed: DraftSeed) => void;
  onChange: (operation: () => Promise<ChangeResult>) => Promise<void>;
}): ReactElement {
  const { versionStep, versionStepSuggestion: suggested } = owner;
  const saved = versionStep?.command;
  const setCommand = useCallback(() => {
    const command = saved ?? suggested;
    onOpen({
      kind: "version",
      name: "",
      desktop: false,
      credentials: command?.credentials === true,
      ...(command ? { command: { program: command.program, args: command.args } } : {}),
    });
  }, [saved, suggested, onOpen]);
  const useDefault = useCallback(() => {
    if (client) void onChange(() => client.savePublishVersionStep({ cwd, mode: "default" }));
  }, [client, cwd, onChange]);
  const reset = useCallback(() => {
    if (client) void onChange(() => client.savePublishVersionStep({ cwd, mode: "unset" }));
  }, [client, cwd, onChange]);
  const differs =
    saved && suggested && JSON.stringify(saved) !== JSON.stringify(suggested) ? suggested : null;
  return (
    <View style={styles.section} testID="store-publish-version-step">
      <Text style={styles.title}>{text("versionHeading")}</Text>
      <Text style={styles.hint}>{text("versionHint")}</Text>
      {saved ? (
        <Text style={styles.mono}>{saved.command}</Text>
      ) : (
        <Text style={styles.hint}>
          {!versionStep && suggested ? text("versionPending") : text("versionNone")}
        </Text>
      )}
      {versionStep?.needsReview && saved ? (
        <Text style={styles.error}>{text("needsReview", { label: text("versionHeading") })}</Text>
      ) : null}
      {suggested && (!versionStep || differs) ? (
        <Text style={styles.hint}>{text("versionSuggested", { command: suggested.command })}</Text>
      ) : null}
      {owner.canEdit ? (
        <View style={styles.actions}>
          <Button
            variant="secondary"
            onPress={setCommand}
            disabled={locked}
            testID="store-publish-version-set"
          >
            {text("versionSet")}
          </Button>
          {!versionStep && suggested ? (
            <Button
              variant="secondary"
              onPress={useDefault}
              disabled={locked}
              testID="store-publish-version-default"
            >
              {text("versionDefault")}
            </Button>
          ) : null}
          {versionStep ? (
            <Button
              variant="secondary"
              onPress={reset}
              disabled={locked}
              testID="store-publish-version-reset"
            >
              {text("versionReset")}
            </Button>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  section: {
    gap: theme.spacing[2],
    paddingTop: theme.spacing[3],
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
  },
  row: { gap: theme.spacing[1] },
  form: { gap: theme.spacing[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  title: { fontSize: theme.fontSize.base, color: theme.colors.foreground },
  label: { flexShrink: 1, fontSize: theme.fontSize.base, color: theme.colors.foreground },
  hint: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  error: { fontSize: theme.fontSize.sm, color: theme.colors.destructive },
  mono: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  input: {
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  code: {
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
  },
}));
