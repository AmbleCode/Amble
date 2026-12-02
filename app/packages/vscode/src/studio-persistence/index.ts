import {
  readStudioUiState,
  emptyStudioUiState,
  type StudioUiPersistenceState,
} from "../../../app/src/features/app-development/vscode-studio/persistence/index";
import { isStudioRoute } from "../studio";
export * from "./checkpoint";

export interface StudioRestoredTab {
  version: 1;
  route: string;
  ui: StudioUiPersistenceState;
}
/** Serializer validation only: source drafts are never logs, HTML or public messages. */
export function readStudioRestoredTab(input: {
  isTrusted(): boolean;
  state: unknown;
  route?: unknown;
}): StudioRestoredTab {
  if (!input.isTrusted()) return { version: 1, route: "/open-project", ui: emptyStudioUiState() };
  return {
    version: 1,
    route: isStudioRoute(input.route) ? input.route : "/open-project",
    ui: readStudioUiState(input.state),
  };
}
