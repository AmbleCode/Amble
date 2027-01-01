/**
 * The public error for a failed native open. A plan refusal is the one the viewer can act on;
 * every other cause stays undisclosed, so the original error is deliberately not carried.
 */
export function openRefusal(error: unknown): Error {
  const paid = error instanceof Error && error.message === "PREVIEW_PAID_REQUIRED";
  return new Error(paid ? "PREVIEW_PAID_REQUIRED" : "PREVIEW_ACCESS_DENIED");
}
