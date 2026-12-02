/** Existing project filesystem gateway; callers retain their role/project admission. */
export {
  readExplorerFileBytes,
  readExplorerFileSnapshotSync,
  assertDeveloperWorkspaceFileAccess,
  assertDeveloperWorkspaceFileAccessSync,
  assertDeveloperSourceAccess,
  getExplorerFileVersion,
  importExplorerFile,
  createExplorerEntry,
  writeExplorerFile,
  type ReadFileParams,
  type FileExplorerFileBytes,
} from "./service.js";
export {
  searchWorkspaceFiles,
  type SourceReadPolicy,
  type WorkspaceSearchOptions,
  type WorkspaceSearchResult,
} from "./workspace-search.js";
