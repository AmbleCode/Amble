import { useCallback, useMemo, useRef } from "react";
import { Text, View } from "react-native";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useIsCompactFormFactor } from "@/constants/layout";
import type {
  GitReadForm,
  GitRepositoryReadDraft,
  GitRepositoryQuery,
  GitRepositoryReadKind,
} from "./read-query-model";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
type TextKey = Exclude<keyof GitRepositoryReadDraft, "followRenames">;
interface InputDefinition {
  key: TextKey;
  label: string;
}
function fieldsFor(kind: GitRepositoryReadKind): InputDefinition[] {
  if (kind === "compare")
    return [
      { key: "base", label: "Base reference" },
      { key: "head", label: "Head reference" },
    ];
  if (kind === "blame")
    return [
      { key: "ref", label: "Reference (optional)" },
      { key: "path", label: "File path" },
      { key: "startLine", label: "First line" },
      { key: "count", label: "Line count (up to 200)" },
    ];
  return [
    { key: "ref", label: "Reference (optional)" },
    { key: "path", label: "File path (optional)" },
  ];
}
function ReadInput({
  field,
  value,
  disabled,
  size,
  edit,
  register,
}: {
  field: InputDefinition;
  value: string;
  disabled: boolean;
  size: "sm" | "md";
  edit: (key: TextKey, value: string) => void;
  register: (key: TextKey, value: EditingTextInputHandle | null) => void;
}) {
  const copy = useGitToolsCopy();
  const change = useCallback((next: string) => edit(field.key, next), [edit, field.key]);
  const ref = useCallback(
    (editor: EditingTextInputHandle | null) => register(field.key, editor),
    [register, field.key],
  );
  return (
    <Field label={copy(field.label)}>
      <FormTextInput
        ref={ref}
        initialValue={value}
        onChangeText={change}
        editable={!disabled}
        size={size}
        accessibilityLabel={copy(field.label)}
        testID={`git-read-input-${field.key}`}
      />
    </Field>
  );
}
export function GitRepositoryReadForm({
  model,
  state,
  pending,
  available,
  onDraftChange,
  onSubmit,
}: {
  model: GitReadForm;
  state: ReturnType<GitReadForm["getState"]>;
  pending: boolean;
  available: boolean;
  onDraftChange: (draft: GitRepositoryReadDraft) => void;
  onSubmit: (query: GitRepositoryQuery) => void;
}) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const editors = useRef(new Map<TextKey, EditingTextInputHandle>());
  const fields = useMemo(() => fieldsFor(state.kind), [state.kind]);
  const register = useCallback((key: TextKey, editor: EditingTextInputHandle | null) => {
    if (editor) editors.current.set(key, editor);
    else editors.current.delete(key);
  }, []);
  const edit = useCallback(
    (key: TextKey, value: string) => {
      model.setField(key, value);
      onDraftChange(model.getState().draft);
    },
    [model, onDraftChange],
  );
  const follow = useCallback(
    (value: boolean) => {
      model.setField("followRenames", value);
      onDraftChange(model.getState().draft);
    },
    [model, onDraftChange],
  );
  const submit = useCallback(() => {
    const exact = { ...model.getState().draft };
    for (const [key, editor] of editors.current) exact[key] = editor.getText();
    const query = model.submit(exact);
    onDraftChange(model.getState().draft);
    if (query && available && !pending) onSubmit(query);
  }, [model, onDraftChange, available, pending, onSubmit]);
  const action = { history: "Read history", blame: "Show blame", compare: "Compare changes" }[
    state.kind
  ];
  return (
    <View style={styles.stack} testID="git-read-form">
      {fields.map((field) => (
        <ReadInput
          key={`${state.kind}:${field.key}`}
          field={field}
          value={state.draft[field.key]}
          disabled={pending}
          size={size}
          edit={edit}
          register={register}
        />
      ))}
      {state.kind === "history" ? (
        <View style={styles.actions}>
          <Switch
            value={state.draft.followRenames}
            onValueChange={follow}
            disabled={pending || !state.draft.path}
            accessibilityLabel={copy("Follow file renames")}
          />
          <Text style={styles.text}>{copy("Follow file renames")}</Text>
        </View>
      ) : null}
      {state.kind === "compare" ? (
        <Text style={styles.muted}>
          {copy(
            "Compare changes from the common ancestor to Head. This reads the repository without changing your branch or files.",
          )}
        </Text>
      ) : null}
      <Button
        size={size}
        onPress={submit}
        disabled={!available || pending || !!state.error}
        loading={pending}
        testID="git-read-submit"
      >
        {copy(action)}
      </Button>
      {state.error ? (
        <Text style={styles.muted} accessibilityLiveRegion="polite" testID="git-read-form-error">
          {copy(state.error)}
        </Text>
      ) : null}
      {!available ? (
        <Text style={styles.muted}>
          {copy(
            "Connect to a supporting computer with access to this workspace to read repository details.",
          )}
        </Text>
      ) : null}
    </View>
  );
}
