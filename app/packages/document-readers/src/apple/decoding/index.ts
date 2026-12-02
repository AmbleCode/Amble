// Pure decoder entry: no React or platform modules.
export { decodeAppleDocument, type AppleDocument } from "../model.js";
export { appleArchive as readBoundedAppleArchive } from "../archive.js";
export { iwaText as validateAppleIwa } from "../iwa.js";
export { ApplePreviewError, APPLE_MAX_BYTES, isAppleDocumentFilePath } from "../errors.js";
