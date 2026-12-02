import type { ReaderChromeStringKey } from "./strings";

/** What a reader actually shows, stated plainly. The owner supplies exact limitations. */
export type ReaderFidelityKind =
  | "content-preview"
  | "saved-preview"
  | "saved-thumbnail"
  | "text-only"
  | "saved-values"
  | "reflowed-text"
  | "read-only-archive"
  | "legacy-preview";

export type ReaderFidelityTone = "info" | "warning";

const DESCRIPTORS: Record<
  ReaderFidelityKind,
  { labelKey: ReaderChromeStringKey; tone: ReaderFidelityTone }
> = {
  "content-preview": { labelKey: "readerChrome.fidelity.contentPreview", tone: "info" },
  "saved-preview": { labelKey: "readerChrome.fidelity.savedPreview", tone: "info" },
  "saved-thumbnail": { labelKey: "readerChrome.fidelity.savedThumbnail", tone: "warning" },
  "text-only": { labelKey: "readerChrome.fidelity.textOnly", tone: "warning" },
  "saved-values": { labelKey: "readerChrome.fidelity.savedValues", tone: "info" },
  "reflowed-text": { labelKey: "readerChrome.fidelity.reflowedText", tone: "info" },
  "read-only-archive": { labelKey: "readerChrome.fidelity.readOnlyArchive", tone: "info" },
  "legacy-preview": { labelKey: "readerChrome.fidelity.legacyPreview", tone: "warning" },
};

export function fidelityDescriptor(kind: ReaderFidelityKind) {
  return DESCRIPTORS[kind];
}
