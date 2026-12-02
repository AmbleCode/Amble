/** Browser-only public entry for producer overlays. No VS Code/Node imports. */
export {
  createStudioAsyncStorage,
  createStudioUiStatePort,
} from "../../../app/src/features/app-development/vscode-studio/persistence/index";
export type {
  StudioBackingStorage,
  StudioUiStateApi,
} from "../../../app/src/features/app-development/vscode-studio/persistence/index";
