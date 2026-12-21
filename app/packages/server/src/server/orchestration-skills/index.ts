// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AgentSkillSelection } from "@getpaseo/protocol/messages";

import type { DaemonConfigStore } from "../daemon-config-store.js";
import {
  createSkillsController,
  type SkillsController,
  type SkillsSaveResult,
  type SkillsSnapshot,
} from "./internal/controller.js";
import { resolveSkillTargets } from "./internal/paths.js";
import { createSkillSelectionStore } from "./internal/selection-store.js";
import type {
  SkillCatalogDetail,
  SkillCatalogConfiguration,
  SkillCatalogItem,
  SkillCatalogProject,
} from "./internal/catalog.js";
import type { InstallAllLibrarySkillsResult } from "./internal/library.js";

export interface OrchestrationSkills {
  getStatus(): Promise<SkillsSnapshot>;
  reconcile(): Promise<SkillsSnapshot>;
  uninstall(): Promise<SkillsSnapshot>;
  saveSelection(
    selection: AgentSkillSelection,
    confirmedRemovals?: readonly string[],
  ): Promise<SkillsSaveResult>;
  importLegacySelectionIfUnset(selection: AgentSkillSelection): Promise<{
    imported: boolean;
    selection: AgentSkillSelection;
  }>;
  autoUpdate(): Promise<SkillsSnapshot>;
  listCatalog(
    projects?: readonly SkillCatalogProject[],
    includeLibrary?: boolean,
  ): Promise<SkillCatalogItem[]>;
  installCatalog(id: string): Promise<{
    status: "installed" | "conflict";
    detail: SkillCatalogDetail | null;
  }>;
  installAllCatalog(): Promise<InstallAllLibrarySkillsResult>;
  readCatalog(id: string, project?: SkillCatalogProject): Promise<SkillCatalogDetail | null>;
  readCatalogConfiguration(
    id: string,
    project?: SkillCatalogProject,
    authorize?: () => Promise<boolean>,
  ): Promise<SkillCatalogConfiguration | null>;
  saveCatalog(
    id: string,
    content: string,
    expectedRevision: string,
    project?: SkillCatalogProject,
  ): Promise<{
    status: "saved" | "conflict";
    detail: SkillCatalogDetail | null;
  }>;
  removeCatalog(
    id: string,
    expectedRevision: string,
    project?: SkillCatalogProject,
  ): Promise<{
    status: "removed" | "conflict";
    detail: SkillCatalogDetail | null;
  }>;
}

export function createOrchestrationSkills(
  configStore: DaemonConfigStore,
  resolveTargets = resolveSkillTargets,
): OrchestrationSkills {
  const controller: SkillsController = createSkillsController({
    resolveTargets,
    selectionStore: createSkillSelectionStore(configStore),
  });
  return {
    getStatus: () => controller.status(),
    reconcile: () => controller.update(),
    uninstall: () => controller.uninstall(),
    saveSelection: (selection, confirmedRemovals = []) =>
      controller.save({ ...selection, confirmedRemovals }),
    importLegacySelectionIfUnset: (selection) => controller.importLegacySelectionIfUnset(selection),
    autoUpdate: () => controller.autoUpdate(),
    listCatalog: (projects, includeLibrary) => controller.listCatalog(projects, includeLibrary),
    installCatalog: (id) => controller.installCatalog(id),
    installAllCatalog: () => controller.installAllCatalog(),
    readCatalog: (id, project) => controller.readCatalog(id, project),
    readCatalogConfiguration: (id, project, authorize) =>
      controller.readCatalogConfiguration(id, project, authorize),
    saveCatalog: (id, content, expectedRevision, project) =>
      controller.saveCatalog(id, content, expectedRevision, project),
    removeCatalog: (id, expectedRevision, project) =>
      controller.removeCatalog(id, expectedRevision, project),
  };
}

export type { SkillsSaveResult, SkillsSnapshot } from "./internal/controller.js";
export type { SkillCatalogDetail, SkillCatalogItem } from "./internal/catalog.js";
export type { SkillCatalogConfiguration } from "./internal/catalog.js";
export type { SkillCatalogProject } from "./internal/catalog.js";
export type { InstallAllLibrarySkillsResult } from "./internal/library.js";
export { listCatalogProjects, resolveCatalogProject } from "./project-scopes.js";
export {
  createSetupImportService,
  type SetupImportRequest,
  type SetupImportPreview,
  type SetupImportResult,
} from "./setup-import.js";
