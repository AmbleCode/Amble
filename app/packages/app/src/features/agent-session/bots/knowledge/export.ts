import { Share } from "react-native";
export async function exportBotsKnowledge(title: string, content: string) {
  await Share.share({ title, message: content });
}
