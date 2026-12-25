import Plus from "lucide-react-native/icons/plus";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { botsColor } from "../tokens";
import { IconButton } from "./icon-button";
import { SearchField } from "./search-field";

/** The bar at the foot of a list: search what is listed, and start a new one beside it. */
export function SearchBar({
  value,
  onChange,
  placeholder,
  newLabel,
  onNew,
}: {
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
  newLabel?: string;
  onNew?: () => void;
}) {
  return (
    <View style={styles.bar}>
      <View style={styles.field}>
        <SearchField value={value} onChangeText={onChange} placeholder={placeholder} />
      </View>
      {onNew && newLabel ? (
        <IconButton icon={Plus} label={newLabel} variant="outline" onPress={onNew} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[2],
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: botsColor(theme, "border"),
  },
  field: { flex: 1, minWidth: 0 },
}));
