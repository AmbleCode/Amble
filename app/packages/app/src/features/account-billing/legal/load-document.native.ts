import { Asset } from "expo-asset";
import * as FileSystem from "expo-file-system/legacy";
import { isLocalLegalAssetUri, type LegalDocument, type LegalDocumentFile } from "./documents";

// Metro requires literal asset references to include these files in the native bundle.
/* eslint-disable @typescript-eslint/no-require-imports */
const assets: Record<LegalDocumentFile, number> = {
  "OpenDots-LICENSE.txt": require("../../../../assets/legal/OpenDots-LICENSE.txt"),
  "Orca-LICENSE.txt": require("../../../../assets/legal/Orca-LICENSE.txt"),
  "CMUdict-NOTICE.txt": require("../../../../assets/legal/CMUdict-NOTICE.txt"),
  "HeadTTS-English-LICENSE.txt": require("../../../../assets/legal/HeadTTS-English-LICENSE.txt"),
  "third-party-notices.txt": require("../../../../assets/legal/third-party-notices.txt"),
  "PASEO-LICENSE.txt": require("../../../../assets/legal/PASEO-LICENSE.txt"),
  "expo-two-way-audio-LICENSE.txt": require("../../../../assets/legal/expo-two-way-audio-LICENSE.txt"),
  "astro-LICENSE.txt": require("../../../../assets/legal/astro-LICENSE.txt"),
  "DeskPad-LICENSE.txt": require("../../../../assets/legal/DeskPad-LICENSE.txt"),
  "third-party-notices.generated.txt": require("../../../../assets/legal/third-party-notices.generated.txt"),
};
/* eslint-enable @typescript-eslint/no-require-imports */

/**
 * Reads the packaged notice file directly. The generated text module is deliberately
 * not imported here: the asset copy is already in the bundle, and importing the TS
 * text would duplicate ~1.4 MB into the native bundle for a screen most users never
 * open. `scripts/build-legal-notices.mjs --check` and `documents.test.ts` keep the
 * packaged bytes identical to the generated text.
 */
export async function loadLegalDocument(document: LegalDocument): Promise<string> {
  const asset = Asset.fromModule(assets[document.file]);
  // Development assets resolve to Metro over http until they are cached locally.
  // Production assets already carry a local file URI.
  if (!asset.localUri) {
    await asset.downloadAsync();
  }
  const uri = asset.localUri ?? asset.uri;
  if (!isLocalLegalAssetUri(uri)) {
    throw new Error("LEGAL_ASSET_UNAVAILABLE");
  }
  return FileSystem.readAsStringAsync(uri);
}
