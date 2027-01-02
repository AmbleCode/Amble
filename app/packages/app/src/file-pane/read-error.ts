import type { TFunction } from "i18next";

/** The host reports an oversized file with this text, on every host version. */
const HOST_FILE_TOO_LARGE = "File is too large to display";

/** A failed file read in the user's language. Other errors are shown as the host wrote them. */
export function describeFileReadError(error: string, t: TFunction): string {
  return error === HOST_FILE_TOO_LARGE ? t("panels.file.tooLargeToDisplay") : error;
}
