import { Text } from "react-native";
import { settingsStyles } from "@/styles/settings";

export function TextFileSelection(_props: {
  label: string;
  nativeHint: string;
  maxBytes: number;
  onSelect(text: string): void;
  onStart(): void;
  onError(error: "fileFailed" | "tooLarge"): void;
  disabled: boolean;
}) {
  return <Text style={settingsStyles.rowHint}>{_props.nativeHint}</Text>;
}
