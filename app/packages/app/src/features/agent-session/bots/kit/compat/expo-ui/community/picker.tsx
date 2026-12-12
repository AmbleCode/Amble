// A choice from a list, drawn by the app's select field (searchable once the list is long).
import { Children, isValidElement, useCallback, useMemo, type ReactNode } from "react";
import { useBotsStrings } from "../../../strings";
import { SelectField, type SelectFieldDisplay } from "@/components/ui/select-field";

type PickerValue = string | number;

/** Lists longer than this get a search box (`bots/DESIGN.md` §4). */
const SEARCH_FROM = 10;

function PickerItem(_props: { label: string; value: PickerValue; enabled?: boolean }) {
  return null;
}

function PickerRoot({
  selectedValue,
  onValueChange,
  enabled = true,
  accessibilityLabel,
  children,
  testID,
}: {
  selectedValue: PickerValue;
  onValueChange: (value: PickerValue, index: number) => void;
  enabled?: boolean;
  accessibilityLabel?: string;
  children: ReactNode;
  testID?: string;
}) {
  const { t } = useBotsStrings();
  const items = useMemo(() => {
    const found: { label: string; value: PickerValue; enabled?: boolean }[] = [];
    Children.forEach(children, (child) => {
      if (isValidElement<{ label: string; value: PickerValue; enabled?: boolean }>(child)) {
        found.push(child.props);
      }
    });
    return found;
  }, [children]);
  const options = useMemo(
    () =>
      items.map((item) => ({
        id: String(item.value),
        value: item.value,
        label: item.label,
        disabled: item.enabled === false,
      })),
    [items],
  );
  const chosen = items.find((item) => item.value === selectedValue);
  const display = useMemo(() => (chosen ? { label: chosen.label } : null), [chosen]);
  const change = useCallback(
    (value: PickerValue, _display: SelectFieldDisplay) =>
      onValueChange(
        value,
        items.findIndex((item) => item.value === value),
      ),
    [items, onValueChange],
  );
  return (
    <SelectField
      label={accessibilityLabel ?? t("Choose")}
      field={false}
      value={selectedValue}
      selectedDisplay={display}
      options={options}
      onChange={change}
      placeholder={t("Choose")}
      emptyText={t("Nothing to choose")}
      disabled={!enabled}
      searchable={items.length > SEARCH_FROM}
      testID={testID}
    />
  );
}

const Picker = Object.assign(PickerRoot, { Item: PickerItem });
export default Picker;
