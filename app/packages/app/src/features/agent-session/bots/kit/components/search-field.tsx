import { useBotsStrings } from "../strings";
import { SearchField as AppSearchField } from "@/components/ui/search-field";

/** A search field under a list's title, with a clear button once something is typed. */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  testID,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  testID?: string;
}) {
  const { t } = useBotsStrings();
  return (
    <AppSearchField
      value={value}
      onChangeText={onChangeText}
      placeholder={t(placeholder)}
      clearAccessibilityLabel={t("Clear search")}
      fullWidth
      testID={testID}
    />
  );
}
