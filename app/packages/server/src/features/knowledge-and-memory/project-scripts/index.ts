export { discoverProjectScripts } from "./discovery.js";
export { selectDefaultProjectScripts } from "./selection.js";
export type { ProjectScriptEntries } from "./sources.js";
export { createScriptDefinitionSource, type ScriptDefinitionSource } from "./definitions.js";
export { readLastKnownWorkspaceScriptConfig, withDiscoveredScripts } from "./saved-config.js";
