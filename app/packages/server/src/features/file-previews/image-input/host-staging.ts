import path from "node:path";
import type { Logger } from "pino";
import { InputImageStaging, type ImageInputStagingOwner } from "./input-staging.js";

/**
 * The daemon's private image-input files, rooted in its own home. A host that cannot
 * protect that folder still starts; image sends that need files are then denied.
 * The caller closes it after providers have stopped reading.
 */
export async function createHostImageInputStaging(
  home: string,
  logger: Logger,
): Promise<{ owner: ImageInputStagingOwner; close(): void }> {
  const owner = new InputImageStaging({
    rootDirectory: path.join(home, "image-input-staging"),
    onCleanupError: ({ code }) => logger.warn({ code }, "Temporary image cleanup failed"),
  });
  try {
    await owner.initialize();
  } catch {
    logger.warn(
      { code: "IMAGE_ATTACHMENT_STAGING_UNAVAILABLE" },
      "Private image input files are unavailable",
    );
  }
  return {
    owner,
    close() {
      try {
        owner.dispose();
      } catch {
        // The next start recovers what a dead owner left behind.
        logger.warn({ code: "IMAGE_ATTACHMENT_CLEANUP_FAILED" }, "Temporary image cleanup failed");
      }
    },
  };
}
