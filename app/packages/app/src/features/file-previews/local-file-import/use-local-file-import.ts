import type { RefCallback } from "react";
import type { View } from "react-native";
export interface LocalFileImportOptions {
  enabled: boolean;
  serverId: string;
  workspaceRoot: string;
  directory: string;
  refresh(directory: string): Promise<unknown>;
}
export function useLocalFileImport(_options: LocalFileImportOptions): {
  ref: RefCallback<View>;
  feedback: string | null;
} {
  return { ref: () => {}, feedback: null };
}
