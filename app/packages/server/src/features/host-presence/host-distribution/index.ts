export {
  resolveHostDistribution,
  appResourcesForExecutable,
  appBundleForExecutable,
  parseHostEditionMarker,
  MAC_APP_STORE_EDITION,
  MAC_HELPER_PRODUCT_NAMES,
} from "./edition.js";
export {
  assertHostOperation,
  assertHostRequest,
  restrictedRequestOperation,
  HostDistributionError,
  MAC_APP_STORE_UNAVAILABLE,
} from "./policy.js";
export type { HostDistribution, HostEdition, HostDistributionOperation } from "./policy.js";
export { parseFolderBookmarks, HostFolderAccess, createHostFolderAccess } from "./folder-access.js";
export type { FolderBookmark, NativeBookmarkAdapter } from "./folder-access.js";
export {
  RecipientConsentRegistry,
  openRecipientConsentScope,
  createRecipientConsentRuntime,
  RECIPIENT_DISCLOSURE_VERSION,
  RecipientConsentError,
} from "./recipient-consent.js";
export type {
  RecipientInput,
  RecipientDisclosure,
  RecipientConsentScope,
  RecipientConsentRuntime,
} from "./recipient-consent.js";
export { applyHostEditionFeatures } from "./edition-features.js";
