import * as vscode from "vscode";
import { createNativeStudioSaveProducer } from "./native";
export { createStudioDownloadBridge } from "./bridge";
export type { StudioDownloadDependencies, StudioNativeSave } from "./bridge";
export { createNativeStudioSaveProducer } from "./native";
/** Real VS Code chooser and native file writer, suitable for extension-host composition. */
export function createVSCodeStudioSaveProducer() {
  return createNativeStudioSaveProducer({
    async chooseDestination(suggestedName) {
      const root = vscode.workspace.workspaceFolders?.find(
        (folder) => folder.uri.scheme === "file",
      )?.uri;
      const chosen = await vscode.window.showSaveDialog({
        defaultUri: root ? vscode.Uri.joinPath(root, suggestedName) : undefined,
        saveLabel: "Save download",
        title: `Save ${suggestedName}`,
      });
      if (!chosen) return undefined;
      if (chosen.scheme !== "file") throw new Error("DOWNLOAD_SAVE_FAILED");
      return chosen.fsPath;
    },
  });
}
