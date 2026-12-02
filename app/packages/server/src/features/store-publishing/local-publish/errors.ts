import { LOCAL_PUBLISH_CODES } from "@getpaseo/protocol/errors";
import { localPublishMessage, type LocalPublishCode } from "@getpaseo/protocol/local-publish";

export class LocalPublishError extends Error {
  constructor(readonly code: LocalPublishCode) {
    super(localPublishMessage(code));
    this.name = "LocalPublishError";
  }
}
export function localPublishFailure(
  error: unknown,
  fallback: LocalPublishCode = LOCAL_PUBLISH_CODES.UNAVAILABLE,
): LocalPublishError {
  return error instanceof LocalPublishError ? error : new LocalPublishError(fallback);
}
export { LOCAL_PUBLISH_CODES };
