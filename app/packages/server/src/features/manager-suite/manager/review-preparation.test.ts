import { describe, expect, it, vi } from "vitest";
import { ManagerPeerError } from "../manager-peer/errors.js";
import { ManagerReviewError } from "../manager-review/contracts.js";
import { ManagerError } from "./errors.js";
import { prepareReviewWithRetry } from "./review-preparation.js";

function abortError(): Error {
  const error = new Error("This operation was aborted");
  error.name = "AbortError";
  return error;
}

describe("review preparation retry", () => {
  it("retries a canceled or unavailable preparation and returns a later attempt", async () => {
    const prepare = vi
      .fn()
      .mockRejectedValueOnce(abortError())
      .mockRejectedValueOnce(new ManagerPeerError("MANAGER_PEER_UNAVAILABLE"))
      .mockResolvedValueOnce("packet");
    await expect(prepareReviewWithRetry(prepare)).resolves.toBe("packet");
    expect(prepare).toHaveBeenCalledTimes(3);
  });

  it("ends with a distinct terminal code and the final cause after three attempts", async () => {
    const cause = new ManagerReviewError(new Error("output read failed"));
    const prepare = vi.fn().mockRejectedValue(cause);
    const failure = await prepareReviewWithRetry(prepare).catch((error: unknown) => error);
    expect(prepare).toHaveBeenCalledTimes(3);
    expect(failure).toBeInstanceOf(ManagerError);
    expect((failure as ManagerError).code).toBe("MANAGER_REVIEW_UNAVAILABLE");
    expect((failure as ManagerError).cause).toBe(cause);
  });

  it("does not retry a real refusal", async () => {
    const refusal = new ManagerError("MANAGER_REVIEW_REQUIRED");
    const prepare = vi.fn().mockRejectedValue(refusal);
    await expect(prepareReviewWithRetry(prepare)).rejects.toBe(refusal);
    expect(prepare).toHaveBeenCalledTimes(1);
  });
});
