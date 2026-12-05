export { LocalModelError, LOCAL_MODEL_CODES, LOCAL_MODEL_DOC } from "./errors.js";
export {
  LocalModelCatalog,
  parseSavedLocalModel,
  buildLocalModelProfile,
  localModelProviderId,
} from "./catalog.js";
export type { SavedLocalModel, LocalModelCatalogDependencies } from "./catalog.js";
export { inspectLocalModel } from "./inspect.js";
export type {
  LocalModelCommandResult,
  LocalModelEnvironment,
  LocalModelInspectResult,
} from "./inspect.js";
export { installLocalModelTool, getLocalModelInstallRecipe } from "./install.js";
export type {
  LocalModelInstallEnvironment,
  LocalModelInstallRecipe,
  LocalModelInstallRecipeId,
  LocalModelInstallResult,
} from "./install.js";
export {
  readLocalModelHardware,
  computeLocalModelMemoryBudget,
  TOTAL_MEMORY_SHARE,
  FREE_MEMORY_SHARE,
} from "./hardware.js";
export type { LocalModelHardwareEnvironment } from "./hardware.js";
export { APPROVED_LOCAL_MODELS, APPROVED_LOCAL_MODEL_CATALOG_VERSION } from "./approved-models.js";
export {
  recommendLocalModels,
  configuredRemoteProviders,
  matchInstalledModel,
} from "./recommendation.js";
export type { RecommendLocalModelsInput, InstalledLocalModel } from "./recommendation.js";
export {
  LocalModelRecommendationService,
  DEFAULT_RECOMMENDATION_TTL_MS,
} from "./recommendation-service.js";
export type { LocalModelRecommendationDependencies } from "./recommendation-service.js";
export { ManagedLocalModelAcquisition } from "./managed-model.js";
export type {
  ManagedModelDependencies,
  ManagedModelJob,
  ManagedModelPhase,
} from "./managed-model.js";
export { MANAGED_OLLAMA_MODELS } from "./managed-model-pins.js";
export { ExistingOllamaModels } from "./existing-ollama.js";
export { OpenCodeLocalModelRuntime } from "./opencode-runtime.js";
