import { useCallback, useMemo, type Dispatch, type SetStateAction } from "react";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { launchPresets, parseLaunchDraft, type ProjectLaunchDraft } from "./profiles";
const targets = [
  { id: "project", value: "project", label: "Project folder" },
  { id: "file", value: "file", label: "Project document" },
];
interface Props {
  draft: ProjectLaunchDraft;
  setDraft: Dispatch<SetStateAction<ProjectLaunchDraft>>;
  onPreset(preset: string): void;
  disabled: boolean;
  submitted: boolean;
}
export function ProjectLaunchFields({ draft, setDraft, onPreset, disabled, submitted }: Props) {
  const display = useMemo(
    () => ({
      label:
        launchPresets.find((preset) => preset.id === draft.preset)?.label ??
        "Custom project application",
    }),
    [draft.preset],
  );
  const error = submitted ? parseLaunchDraft(draft).error : null;
  return (
    <>
      <SelectField
        label="Open project in this application"
        value={draft.preset}
        selectedDisplay={display}
        options={launchPresets}
        placeholder="Choose how to open projects"
        emptyText="No launch profiles"
        onChange={onPreset}
        disabled={disabled}
        testID="remote-desktop-app-project-tool"
      />
      {draft.preset === "custom" ? (
        <CustomLaunchFields draft={draft} setDraft={setDraft} disabled={disabled} />
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.note}>
          {error}
        </Text>
      ) : null}
      {draft.preset !== "none" && draft.preset !== "soma" ? (
        <Text style={styles.note}>
          Choose the application executable or macOS app bundle above. It runs on this computer.
        </Text>
      ) : null}
    </>
  );
}
function CustomLaunchFields({
  draft,
  setDraft,
  disabled,
}: Pick<Props, "draft" | "setDraft" | "disabled">) {
  const display = useMemo(
    () => ({ label: draft.target === "project" ? "Project folder" : "Project document" }),
    [draft.target],
  );
  const target = useCallback(
    (value: string) =>
      setDraft((previous) => ({ ...previous, target: value === "project" ? "project" : "file" })),
    [setDraft],
  );
  const args = useCallback(
    (value: string) => setDraft((previous) => ({ ...previous, arguments: value })),
    [setDraft],
  );
  const extensions = useCallback(
    (value: string) => setDraft((previous) => ({ ...previous, extensions: value })),
    [setDraft],
  );
  return (
    <>
      <SelectField
        label="Open"
        value={draft.target}
        selectedDisplay={display}
        options={targets}
        placeholder="Choose input"
        emptyText="No input selected"
        onChange={target}
        disabled={disabled}
      />
      <Field
        label="Arguments"
        hint="One argument per line. Use {project} or {file} on its own line."
      >
        <FormTextInput
          initialValue={draft.arguments}
          multiline
          editable={!disabled}
          onChangeText={args}
          accessibilityLabel="Application arguments"
        />
      </Field>
      {draft.target === "file" ? (
        <Field
          label="Document extensions"
          hint="For example: .psd, .psb. Leave empty to choose any project file."
        >
          <FormTextInput
            initialValue={draft.extensions}
            editable={!disabled}
            onChangeText={extensions}
            accessibilityLabel="Document extensions"
          />
        </Field>
      ) : null}
    </>
  );
}
const styles = StyleSheet.create((theme) => ({
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
