import type { ArtifactsErrorCode } from "@getpaseo/protocol/artifacts";

/** A caller-visible artifact failure. The code crosses the wire; the message is bounded. */
export class ArtifactsFailure extends Error {
  constructor(
    public readonly code: ArtifactsErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ArtifactsFailure";
  }
}

/** Storage that cannot be read or written. Never silently replaced. */
export class ArtifactsStorageError extends Error {
  readonly code = "ARTIFACTS_UNAVAILABLE" as const;

  constructor(message: string) {
    super(message);
    this.name = "ArtifactsStorageError";
  }
}
