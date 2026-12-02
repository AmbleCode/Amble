// The dependency is a pure public adapter entry; it imports no foundation UI/runtime.
export {
  STUDIO_CHANNEL,
  STUDIO_VERSION,
  isStudioRoute,
  isStudioTheme,
  parseStudioClientMessage,
  parseStudioHostMessage,
} from "../../../app/src/features/app-development/vscode-studio";
export type {
  StudioTheme,
  StudioHostMessage,
  StudioClientMessage,
} from "../../../app/src/features/app-development/vscode-studio";

export interface StudioBundleManifest {
  version: 1;
  /** Plain-web export resources, in their original execution order. */
  scripts: string[];
  styles: string[];
  bootstrap: string;
}
export interface StudioAssets {
  manifest: StudioBundleManifest;
  resourceUri(path: string): string;
  cspSource: string;
  nonce: string;
  sessionId: string;
  /** Inventoried original export HTML, for generated font/reset styles only. */
  exportHtml?: string;
  /** Only parent-reviewed public account/service origins; no host owner endpoints. */
  connectOrigins?: readonly string[];
}
