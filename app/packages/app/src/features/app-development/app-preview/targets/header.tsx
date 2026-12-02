import { Text } from "react-native";
import { styles } from "./styles";

export const pickerHeader = {
  title: "Previews",
  get subtitle() {
    return (
      <Text style={styles.note}>Choose a development preview or test and share a built app</Text>
    );
  },
};
