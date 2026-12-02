import type { FastlaneActionParameters } from "@getpaseo/protocol/store-submission";
import type { StoreReleaseEnvironment } from "./inspect.js";
import { STORE_SUBMISSION_CODES, StoreSubmissionError } from "./errors.js";

/** Fastlane takes release notes from metadata files, not a --changelog flag. */
export function prepareActionMetadata(
  env: StoreReleaseEnvironment,
  id: string,
  parameters: FastlaneActionParameters,
): { path: string; dispose(): void } | null {
  if (!parameters.changelog || (id !== "android.supply" && id !== "ios.deliver")) return null;
  if (!env.createTemporaryDir || !env.removeTemporaryDir || !env.ensureDir || !env.writeTextFile)
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.notReady,
      "This computer cannot prepare release notes.",
    );
  if (id === "ios.deliver" && parameters.uploadMetadata)
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.undeclaredParameter,
      "When uploading project metadata, put release notes in its release_notes.txt files and leave Changelog empty.",
    );
  const locales = parameters.locales?.length ? parameters.locales : ["en-US"];
  if (locales.some((locale) => !/^[a-zA-Z]{2,3}(?:[-_][a-zA-Z0-9]{2,8})*$/.test(locale)))
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.undeclaredParameter,
      "Use valid locale codes for release notes.",
    );
  const directory = env.createTemporaryDir();
  try {
    for (const locale of locales) {
      const parts = id === "android.supply" ? [locale, "changelogs"] : [locale];
      env.ensureDir(env.join(directory, ...parts));
      env.writeTextFile(
        env.join(
          directory,
          ...parts,
          id === "android.supply" ? "default.txt" : "release_notes.txt",
        ),
        parameters.changelog,
      );
    }
    return { path: directory, dispose: () => env.removeTemporaryDir?.(directory) };
  } catch {
    env.removeTemporaryDir(directory);
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.notReady,
      "Could not prepare release notes on this computer.",
    );
  }
}
