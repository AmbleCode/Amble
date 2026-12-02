import { useCallback, useMemo } from "react";
import { ComboboxItem } from "@/components/ui/combobox";
import {
  SelectField,
  type SelectFieldOption,
  type SelectFieldRenderOptionInput,
} from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";
import type { ShareAppTarget } from "./share-target";

type ScriptTarget = ShareAppTarget & { available?: boolean };

export function ViewerScriptPicker({
  targets,
  selectedScriptName,
  disabled,
  choose,
}: {
  targets: ScriptTarget[];
  selectedScriptName: string | null;
  disabled: boolean;
  choose: (target: ShareAppTarget) => Promise<void>;
}) {
  const compact = useIsCompactFormFactor();
  const options = useMemo<SelectFieldOption<ScriptTarget>[]>(
    () =>
      targets.map((target) => {
        let description;
        if (target.available === false) description = `Unavailable · ${target.title}`;
        else if (target.title !== target.scriptName) description = target.title;
        return {
          id: target.scriptName,
          value: target,
          label: target.scriptName,
          description,
        };
      }),
    [targets],
  );
  const selectedOption = options.find((option) => option.id === selectedScriptName) ?? null;
  const selectedDisplay = useMemo(
    () => (selectedOption ? { label: selectedOption.label } : null),
    [selectedOption],
  );
  const onChange = useCallback(
    (target: ScriptTarget) => {
      if (!disabled && target.available !== false) void choose(target);
    },
    [choose, disabled],
  );
  const renderOption = useCallback(
    ({ option, selected, active, onPress }: SelectFieldRenderOptionInput<ScriptTarget>) => (
      <ComboboxItem
        label={option.label}
        description={option.description}
        selected={selected}
        active={active}
        disabled={disabled || option.value.available === false}
        onPress={onPress}
      />
    ),
    [disabled],
  );
  return (
    <SelectField
      field={false}
      label="Development script"
      title="Development script"
      value={selectedOption?.value ?? null}
      selectedDisplay={selectedDisplay}
      options={options}
      onChange={onChange}
      renderOption={renderOption}
      disabled={disabled}
      placeholder="Choose a script"
      searchable
      searchInTrigger
      compactMode={isWeb ? "popover" : "sheet"}
      searchPlaceholder="Search scripts…"
      emptyText="No matching scripts."
      size={compact ? "md" : "sm"}
      triggerTestID="viewer-app-script-picker"
    />
  );
}
