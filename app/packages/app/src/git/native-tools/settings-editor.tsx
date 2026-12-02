import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Text, View } from "react-native";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  repositorySettingDraft,
  reviewRepositorySetting,
  type RepositorySettingDraft,
  type RepositorySettingSelection,
} from "./settings-selection";
import { repositorySettingLabels, repositorySettingProblemLabel } from "./settings-labels";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";

export function RepositorySettingsEditor({
  selection,
  visible,
  problem,
  onClose,
  onReview,
  initialDraft,
  saveDraft,
  readDraft,
}: {
  selection: RepositorySettingSelection;
  visible: boolean;
  problem: string | null;
  onClose: () => void;
  onReview: (draft: RepositorySettingDraft) => void;
  initialDraft?: RepositorySettingDraft | null;
  saveDraft: (draft: RepositorySettingDraft) => void;
  readDraft: RefObject<() => RepositorySettingDraft>;
}) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const [draft, setDraft] = useState(() => initialDraft ?? repositorySettingDraft(selection.row));
  const currentDraft = useRef(draft);
  const editor = useRef<EditingTextInputHandle | null>(null);
  readDraft.current = () => ({
    ...currentDraft.current,
    value: editor.current?.getText() ?? currentDraft.current.value,
  });
  useLayoutEffect(
    () => () => {
      saveDraft({
        ...currentDraft.current,
        value: editor.current?.getText() ?? currentDraft.current.value,
      });
    },
    [saveDraft],
  );
  const update = useCallback(
    (next: RepositorySettingDraft) => {
      currentDraft.current = next;
      setDraft(next);
      saveDraft(next);
    },
    [saveDraft],
  );
  const values = useMemo(() => {
    if (selection.row.key === "core.autocrlf") return ["true", "false", "input"];
    if (selection.row.key === "core.safecrlf") return ["true", "false", "warn"];
    return null;
  }, [selection.row.key]);
  const options = useMemo(
    () => values?.map((value) => ({ id: value, value, label: value })) ?? [],
    [values],
  );
  const display = useMemo(() => (draft.value ? { label: draft.value } : null), [draft.value]);
  const change = useCallback(
    (value: string) => update({ ...currentDraft.current, value }),
    [update],
  );
  const remove = useCallback(
    (value: boolean) => update({ ...currentDraft.current, remove: value }),
    [update],
  );
  const submit = useCallback(() => {
    // The editor owns its immediate value; a pending React update must not submit old text.
    const value = editor.current?.getText() ?? draft.value;
    const current = { value, remove: draft.remove };
    update(current);
    if (!problem) onReview(current);
  }, [draft, onReview, problem, update]);
  const parsed = reviewRepositorySetting(selection.sourceKey, selection.page, selection, draft);
  const reason = problem ?? repositorySettingProblemLabel(parsed.problem);
  const header = useMemo(() => ({ title: copy("Edit repository-local setting") }), [copy]);
  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        {reason ? (
          <Text style={styles.muted} accessibilityRole="alert">
            {copy(reason)}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button variant="ghost" size={size} onPress={onClose}>
            {copy("Cancel")}
          </Button>
          <Button size={size} onPress={submit} disabled={!!reason} testID="git-settings-review">
            {copy("Review setting change")}
          </Button>
        </View>
      </View>
    ),
    [reason, copy, size, onClose, submit],
  );
  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={onClose}
      header={header}
      footer={footer}
      testID="git-settings-editor"
    >
      <View style={styles.stack}>
        <Text style={styles.name}>{copy(repositorySettingLabels[selection.row.key])}</Text>
        <Text style={styles.mono}>{selection.row.key}</Text>
        <Text style={styles.muted}>
          {copy(
            "Only this repository's local configuration will change. Worktree overrides, included files and global configuration are preserved.",
          )}
        </Text>
        <View style={styles.actions}>
          <Switch
            value={draft.remove}
            onValueChange={remove}
            accessibilityLabel={copy("Remove repository-local value")}
          />
          <Text style={styles.text}>{copy("Remove repository-local value")}</Text>
        </View>
        {values ? (
          <SelectField
            label={copy("Repository-local value")}
            title={copy("Repository-local value")}
            value={draft.value}
            selectedDisplay={display}
            options={options}
            onChange={change}
            disabled={draft.remove}
            size={size}
            placeholder={copy("Choose a setting value")}
            emptyText={copy("Choose a setting value")}
            searchable={false}
          />
        ) : (
          <Field label={copy("Repository-local value")}>
            <FormTextInput
              ref={editor}
              initialValue={draft.value}
              onChangeText={change}
              editable={!draft.remove}
              size={size}
              accessibilityLabel={copy("Repository-local value")}
              testID="git-settings-value"
            />
          </Field>
        )}
        <Text style={styles.muted}>
          {copy(
            "Removing this local value may expose another configured value. Global and included values have not been inspected.",
          )}
        </Text>
      </View>
    </AdaptiveModalSheet>
  );
}
