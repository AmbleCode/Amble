import { ComparisonBaseRefSchema } from "@getpaseo/protocol/review-base";

export interface ReviewBaseGitRunner {
  (
    args: string[],
    options: {
      cwd: string;
      envOverlay: { GIT_OPTIONAL_LOCKS: string };
      timeout: number;
      maxOutputBytes: number;
      acceptExitCodes: number[];
    },
  ): Promise<{ stdout: string; exitCode: number | null; truncated?: boolean }>;
}

export class ReviewComparisonBaseError extends Error {
  readonly code = "NOT_ALLOWED" as const;
}

/** Resolve a display-only branch to a commit. The caller owns project authorization. */
export async function resolveReviewComparisonBase(
  cwd: string,
  ref: string,
  run: ReviewBaseGitRunner,
): Promise<{ ref: string; oid: string }> {
  if (
    !ComparisonBaseRefSchema.safeParse(ref).success ||
    !/^refs\/(?:heads|remotes)\/.+/u.test(ref)
  ) {
    throw new ReviewComparisonBaseError("Choose an available local or remote comparison branch.");
  }
  try {
    const result = await run(["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`], {
      cwd,
      envOverlay: { GIT_OPTIONAL_LOCKS: "0" },
      timeout: 5_000,
      maxOutputBytes: 1024,
      acceptExitCodes: [0, 1, 128],
    });
    const oid = result.stdout.trim();
    if (
      result.exitCode === 0 &&
      !result.truncated &&
      /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/iu.test(oid)
    ) {
      return { ref, oid: oid.toLowerCase() };
    }
  } catch {
    // Git diagnostics may contain local paths or configuration. Keep them host-owned.
  }
  throw new ReviewComparisonBaseError(
    "The comparison branch is unavailable. Choose another base or use the workspace base.",
  );
}
