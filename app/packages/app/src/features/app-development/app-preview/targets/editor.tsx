import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import Wrench from "lucide-react-native/icons/wrench";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { generateDraftId } from "@/stores/draft-keys";
import { isDesktopTarget, PreviewSetSchema, type PreviewSet, type PreviewTarget } from "./model";
import { styles } from "./styles";

type TargetDraft = PreviewTarget & { width: string; height: string };
const screenOptions = [
  { id: "fixed", value: "fixed" as const, label: "Fixed size" },
  { id: "responsive", value: "responsive" as const, label: "Responsive" },
];
const runtimeOptions = [
  { id: "browser", value: "browser" as const, label: "Browser app" },
  { id: "desktop", value: "desktop" as const, label: "Desktop app" },
];
function toDraft(target: PreviewTarget): TargetDraft {
  return {
    ...target,
    width: String(target.viewport.mode === "fixed" ? target.viewport.width : 390),
    height: String(target.viewport.mode === "fixed" ? target.viewport.height : 844),
  };
}
function fromDraft({ width, height, ...target }: TargetDraft) {
  if (isDesktopTarget(target)) return { ...target, viewport: { mode: "responsive" as const } };
  return {
    ...target,
    viewport:
      target.viewport.mode === "responsive"
        ? target.viewport
        : {
            mode: "fixed",
            width: /^\d+$/.test(width) ? Number(width) : NaN,
            height: /^\d+$/.test(height) ? Number(height) : NaN,
          },
  };
}
function TargetFields({
  target,
  index,
  services,
  commands,
  canRemove,
  onUpdate,
  onRemove,
  onEditScript,
  size,
}: {
  target: TargetDraft;
  index: number;
  services: string[];
  commands: string[];
  canRemove: boolean;
  onUpdate(id: string, patch: Partial<TargetDraft>): void;
  onRemove(id: string): void;
  onEditScript?: () => void;
  size: "sm" | "md";
}) {
  const desktop = isDesktopTarget(target);
  const setRuntime = useCallback(
    (runtime: "browser" | "desktop") =>
      onUpdate(target.id, {
        runtime,
        scriptName: (runtime === "desktop" ? commands : services)[0] ?? "",
      }),
    [onUpdate, target.id, commands, services],
  );
  const setName = useCallback(
    (name: string) => onUpdate(target.id, { name }),
    [onUpdate, target.id],
  );
  const setService = useCallback(
    (scriptName: string) => onUpdate(target.id, { scriptName }),
    [onUpdate, target.id],
  );
  const setWidth = useCallback(
    (width: string) => onUpdate(target.id, { width }),
    [onUpdate, target.id],
  );
  const setHeight = useCallback(
    (height: string) => onUpdate(target.id, { height }),
    [onUpdate, target.id],
  );
  const setMode = useCallback(
    (mode: PreviewTarget["viewport"]["mode"]) =>
      onUpdate(target.id, {
        viewport:
          mode === "responsive"
            ? { mode }
            : { mode, width: Number(target.width), height: Number(target.height) },
      }),
    [onUpdate, target.id, target.width, target.height],
  );
  const remove = useCallback(() => onRemove(target.id), [onRemove, target.id]);
  const serviceDisplay = useMemo(() => ({ label: target.scriptName }), [target.scriptName]);
  const modeDisplay = useMemo(
    () => ({ label: target.viewport.mode === "fixed" ? "Fixed size" : "Responsive" }),
    [target.viewport.mode],
  );
  const serviceOptions = useMemo(
    () => (desktop ? commands : services).map((value) => ({ id: value, value, label: value })),
    [services, commands, desktop],
  );
  const runtimeDisplay = useMemo(
    () => ({ label: desktop ? "Desktop app" : "Browser app" }),
    [desktop],
  );
  return (
    <View style={styles.card}>
      <Field label={`Preview ${index + 1}`}>
        <FormTextInput
          size={size}
          initialValue={target.name}
          onChangeText={setName}
          accessibilityLabel={`Preview ${index + 1} name`}
          maxLength={80}
        />
      </Field>
      <SelectField
        size={size}
        label="View type"
        value={target.runtime ?? "browser"}
        selectedDisplay={runtimeDisplay}
        options={runtimeOptions}
        onChange={setRuntime}
        placeholder="Choose a view type"
        emptyText="No view types"
      />
      <SelectField
        size={size}
        label={desktop ? "Desktop command" : "App service"}
        value={target.scriptName}
        selectedDisplay={serviceDisplay}
        options={serviceOptions}
        onChange={setService}
        placeholder={desktop ? "Choose a command" : "Choose a service"}
        emptyText="Configure this app in Start commands"
      />
      <Button
        variant="ghost"
        size={size}
        leftIcon={Wrench}
        disabled={!onEditScript}
        onPress={onEditScript}
        testID={`preview-target-edit-command-${index}`}
      >
        Edit command
      </Button>
      {!desktop ? (
        <SelectField
          size={size}
          label="Screen size"
          value={target.viewport.mode}
          selectedDisplay={modeDisplay}
          options={screenOptions}
          onChange={setMode}
          placeholder="Choose a screen size"
          emptyText="No screen sizes"
        />
      ) : (
        <Text style={styles.note}>Runs on the host computer in the app’s own window.</Text>
      )}
      {!desktop && target.viewport.mode === "fixed" ? (
        <View style={styles.row}>
          <View style={styles.field}>
            <Field label="Width">
              <FormTextInput
                size={size}
                initialValue={target.width}
                onChangeText={setWidth}
                accessibilityLabel={`Preview ${index + 1} width`}
                keyboardType="number-pad"
              />
            </Field>
          </View>
          <View style={styles.field}>
            <Field label="Height">
              <FormTextInput
                size={size}
                initialValue={target.height}
                onChangeText={setHeight}
                accessibilityLabel={`Preview ${index + 1} height`}
                keyboardType="number-pad"
              />
            </Field>
          </View>
        </View>
      ) : null}
      <Button
        variant="ghost"
        size={size}
        disabled={!canRemove}
        accessibilityLabel={`Remove preview ${index + 1}`}
        onPress={remove}
      >
        Remove preview
      </Button>
    </View>
  );
}
export function PreviewSetEditor({
  initial,
  services,
  commands = [],
  onSave,
  onCancel,
  onEditScript,
}: {
  initial: PreviewSet;
  services: string[];
  commands?: string[];
  onSave(set: PreviewSet): void;
  onCancel(): void;
  onEditScript?: () => void;
}) {
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const [name, setName] = useState(initial.name);
  const [targets, setTargets] = useState(() => initial.targets.map(toDraft));
  const [error, setError] = useState("");
  const update = useCallback(
    (id: string, patch: Partial<TargetDraft>) =>
      setTargets((previous) =>
        previous.map((target) => (target.id === id ? { ...target, ...patch } : target)),
      ),
    [],
  );
  const remove = useCallback(
    (id: string) => setTargets((previous) => previous.filter((entry) => entry.id !== id)),
    [],
  );
  const add = useCallback(
    () =>
      setTargets((previous) => [
        ...previous,
        toDraft({
          id: generateDraftId(),
          name: `Preview ${previous.length + 1}`,
          scriptName: services[0] ?? commands[0],
          ...(!services.length ? { runtime: "desktop" as const } : {}),
          viewport: { mode: "fixed", width: 390, height: 844 },
        }),
      ]),
    [services, commands],
  );
  const save = useCallback(() => {
    const parsed = PreviewSetSchema.safeParse({
      id: initial.id,
      name,
      targets: targets.map(fromDraft),
    });
    if (
      !parsed.success ||
      parsed.data.targets.some(
        (target) => !(isDesktopTarget(target) ? commands : services).includes(target.scriptName),
      )
    ) {
      setError(
        "PREVIEW_CONFIG_INVALID · Choose a name and matching service or desktop command for every view. Browser dimensions must be whole numbers from 160 to 3840 pixels.",
      );
      return;
    }
    onSave(parsed.data);
  }, [initial.id, name, targets, services, commands, onSave]);
  return (
    <View style={styles.content} testID="preview-set-editor">
      <Field label="Set name">
        <FormTextInput
          size={size}
          initialValue={name}
          onChangeText={setName}
          accessibilityLabel="Preview set name"
          maxLength={80}
        />
      </Field>
      {targets.map((target, index) => (
        <TargetFields
          key={target.id}
          target={target}
          index={index}
          services={services}
          commands={commands}
          canRemove={targets.length > 1}
          onUpdate={update}
          onRemove={remove}
          onEditScript={onEditScript}
          size={size}
        />
      ))}
      <Button
        variant="ghost"
        size={size}
        disabled={targets.length >= 12 || (!services.length && !commands.length)}
        onPress={add}
      >
        Add preview
      </Button>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <View style={styles.row}>
        <Button size={size} onPress={save}>
          Save set
        </Button>
        <Button variant="ghost" size={size} onPress={onCancel}>
          Cancel
        </Button>
      </View>
    </View>
  );
}
