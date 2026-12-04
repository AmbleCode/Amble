// The refusal shape shared Bots screens expect: an error with the host's sentence, a status and a
// code. Seams turn host refusals into it, so a shared screen shows the host's reason rather than a
// dead control (`bots/DESIGN.md` §1.3, §7).

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly security = false,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** The code a seam uses for a place Amble does not offer (organizations, sign-in, …). */
export const NOT_AVAILABLE = "NOT_AVAILABLE_IN_AMBLE";
/** The code for a read or write tried while no host is connected. */
export const HOST_UNAVAILABLE = "HOST_UNAVAILABLE";

export function notAvailable(what: string): ApiError {
  return new ApiError(`${what} is not available in Amble.`, 501, NOT_AVAILABLE);
}

export function hostUnavailable(): ApiError {
  return new ApiError("Connect to a computer to see this.", 503, HOST_UNAVAILABLE);
}

/**
 * A host refusal as the shared screens read it. Host errors carry a code as their message
 * (`SONG_BOTS_DENIED`); the code is kept, and so is the sentence when the host wrote one.
 */
export function fromHostError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  const message = error instanceof Error ? error.message : String(error);
  const code = /^[A-Z][A-Z0-9_]+$/.test(message) ? message : undefined;
  let status = 400;
  if (code?.endsWith("_DENIED")) status = 403;
  else if (code?.endsWith("_UNAVAILABLE")) status = 503;
  else if (code?.endsWith("_NOT_FOUND")) status = 404;
  else if (code?.endsWith("_CONFLICT") || code?.endsWith("_UNCERTAIN")) status = 409;
  return new ApiError(message, status, code);
}
