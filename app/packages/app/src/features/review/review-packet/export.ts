import { saveGeneratedArchive } from "@/features/file-previews/file-downloads";

/** Retain the existing review export name, call contract and unavailable code. */
export async function saveReviewArchive(bytes: Uint8Array, isActive: () => boolean) {
  const name = `amble-review-${new Date().toISOString().slice(0, 10)}.zip`;
  try {
    await saveGeneratedArchive(bytes, name, isActive);
  } catch (error) {
    if (error instanceof Error && error.message === "ARCHIVE_EXPORT_UNAVAILABLE")
      throw new Error("REVIEW_EXPORT_UNAVAILABLE", { cause: error });
    throw error;
  }
}
