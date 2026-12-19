// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import {
  ComputerHomeError,
  CreateHomeCheckpointInputSchema,
  HomeCheckpointSchema,
  RestoreHomeCheckpointOptionsSchema,
  browserProfileKeyForHome,
  isSafeHomeRelativePath,
  MAX_HOME_FILES,
  MAX_HOME_FILE_BYTES,
  MAX_HOME_PATH_LENGTH,
  MAX_HOME_TOTAL_BYTES,
  type CreateHomeCheckpointInput,
  type HomeCheckpoint,
  type RestoreHomeCheckpointOptions,
  type RestoredHome,
} from "./contracts.js";

/**
 * Validate, normalize and bound a home file map. Keys are NFC-normalized, checked as safe
 * relative paths and emitted in sorted order; contents are kept byte-for-byte and limited in
 * UTF-8 bytes. Duplicate paths after normalization are rejected instead of overwritten.
 */
export function checkpointFiles(files: Readonly<Record<string, string>>): Record<string, string> {
  if (files === null || typeof files !== "object" || Array.isArray(files)) {
    throw new ComputerHomeError(
      "INVALID_INPUT",
      "Home files must be a record of relative paths to text.",
    );
  }
  const entries = Object.entries(files);
  if (entries.length > MAX_HOME_FILES) {
    throw new ComputerHomeError(
      "FILE_LIMIT",
      `A home checkpoint may contain at most ${MAX_HOME_FILES} files.`,
    );
  }
  const normalized = new Map<string, string>();
  let totalBytes = 0;
  for (const [rawPath, content] of entries) {
    if (typeof content !== "string") {
      throw new ComputerHomeError("INVALID_INPUT", "Home file contents must be strings.");
    }
    if (rawPath.length === 0 || rawPath.length > MAX_HOME_PATH_LENGTH) {
      throw new ComputerHomeError("INVALID_PATH", `Unsafe relative home path: ${rawPath}`);
    }
    const relativePath = rawPath.normalize("NFC");
    if (!isSafeHomeRelativePath(relativePath)) {
      throw new ComputerHomeError("INVALID_PATH", `Unsafe relative home path: ${rawPath}`);
    }
    if (normalized.has(relativePath)) {
      throw new ComputerHomeError("DUPLICATE_PATH", `Duplicate home path: ${relativePath}`);
    }
    const bytes = Buffer.byteLength(content, "utf8");
    if (bytes > MAX_HOME_FILE_BYTES) {
      throw new ComputerHomeError(
        "FILE_TOO_LARGE",
        `Home file ${relativePath} exceeds ${MAX_HOME_FILE_BYTES} UTF-8 bytes.`,
      );
    }
    totalBytes += bytes;
    if (totalBytes > MAX_HOME_TOTAL_BYTES) {
      throw new ComputerHomeError(
        "TOTAL_TOO_LARGE",
        `Home checkpoint exceeds ${MAX_HOME_TOTAL_BYTES} UTF-8 bytes.`,
      );
    }
    normalized.set(relativePath, content);
  }
  const sorted = [...normalized.entries()].sort(([left], [right]) => {
    if (left < right) return -1;
    if (left > right) return 1;
    return 0;
  });
  return Object.fromEntries(sorted);
}

/**
 * Build one portable home checkpoint. The browser profile key is always derived from the
 * home id and mode; if the caller supplies a profile key it must match that derivation.
 */
export function createHomeCheckpoint(input: CreateHomeCheckpointInput): HomeCheckpoint {
  const parsed = CreateHomeCheckpointInputSchema.parse(input);
  const files = checkpointFiles(parsed.files);
  const profileKey = browserProfileKeyForHome(
    parsed.homeId,
    parsed.mode,
    parsed.mode === "private" ? parsed.botId : undefined,
  );
  if (parsed.browser.profileKey !== undefined && parsed.browser.profileKey !== profileKey) {
    throw new ComputerHomeError(
      "PROFILE_KEY_MISMATCH",
      "Browser profile key does not match the home identity and mode.",
    );
  }
  const checkpoint: HomeCheckpoint = {
    version: 1,
    homeId: parsed.homeId,
    botId: parsed.botId,
    mode: parsed.mode,
    createdAt: parsed.now,
    generation: parsed.generation ?? 1,
    files,
    browser: {
      profileKey,
      checkpointVersion: parsed.browser.checkpointVersion,
    },
  };
  return HomeCheckpointSchema.parse(checkpoint);
}

/**
 * Restore a checkpoint into a requested mode. A private home restores only a private
 * checkpoint for the same home id; a team home restores only a team checkpoint for the same
 * home id and shares its files and browser identity across the team. An optional explicit
 * homeId must match the checkpoint. The stored browser profile key must match the derivation.
 */
export function restoreHomeCheckpoint(
  checkpoint: HomeCheckpoint,
  options: RestoreHomeCheckpointOptions,
): RestoredHome {
  const source = HomeCheckpointSchema.parse(checkpoint);
  const request = RestoreHomeCheckpointOptionsSchema.parse(options);
  if (request.homeId !== undefined && request.homeId !== source.homeId) {
    throw new ComputerHomeError("HOME_MISMATCH", "Checkpoint belongs to a different home.");
  }
  if (request.mode !== source.mode) {
    throw new ComputerHomeError(
      "MODE_MISMATCH",
      `A ${source.mode} checkpoint cannot be restored in ${request.mode} mode.`,
    );
  }
  if (request.mode === "private" && request.botId !== undefined && request.botId !== source.botId) {
    throw new ComputerHomeError(
      "BOT_MISMATCH",
      "A private checkpoint can only be restored by its owning Bot.",
    );
  }
  const profileKey = browserProfileKeyForHome(
    source.homeId,
    request.mode,
    request.mode === "private" ? source.botId : undefined,
  );
  if (source.browser.profileKey !== profileKey) {
    throw new ComputerHomeError(
      "PROFILE_KEY_MISMATCH",
      "Browser profile key does not match the home identity and mode.",
    );
  }
  return {
    homeId: source.homeId,
    botId: source.botId,
    mode: request.mode,
    generation: source.generation,
    createdAt: source.createdAt,
    restoredAt: request.now,
    files: { ...source.files },
    browser: {
      homeId: source.homeId,
      profileKey,
      checkpointVersion: source.browser.checkpointVersion,
    },
  };
}
