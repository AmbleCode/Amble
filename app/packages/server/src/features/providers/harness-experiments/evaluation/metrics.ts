/** Missing or invalid measurements never become an apparent zero-cost run. */
export function sumKnown(values: readonly (number | null | undefined)[]): number | null {
  let total = 0;
  for (const value of values) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
    total += value;
    if (!Number.isFinite(total) || total > Number.MAX_SAFE_INTEGER) return null;
  }
  return total;
}

export function sumTokens(values: readonly (number | null | undefined)[]): number | null {
  if (values.some((value) => typeof value !== "number" || !Number.isSafeInteger(value)))
    return null;
  return sumKnown(values);
}

export function meanKnown(values: readonly (number | null | undefined)[]): number | null {
  const total = sumKnown(values);
  return values.length && total !== null ? total / values.length : null;
}

export function measuredRate(successes: number, resource: number | null): number | null {
  if (
    !Number.isFinite(successes) ||
    successes < 0 ||
    resource === null ||
    resource <= 0 ||
    !Number.isFinite(resource)
  )
    return null;
  const rate = successes / resource;
  return Number.isFinite(rate) ? rate : null;
}

/**
 * Paired differences, resampling whole repositories with a reproducible seed.
 * This descriptive interval does not cover model stochasticity across repeats,
 * distribution shifts, selection bias, or prove that a workflow is better.
 */
export function pairedDifference(
  baseline: readonly number[],
  candidate: readonly number[],
  repositoryIds: readonly string[] = baseline.map((_, index) => String(index)),
) {
  if (
    baseline.length !== candidate.length ||
    repositoryIds.length !== baseline.length ||
    repositoryIds.some((id) => !id) ||
    baseline.some(invalidScore) ||
    candidate.some(invalidScore)
  ) {
    throw new Error("HARNESS_EVALUATION_INVALID_METRICS");
  }
  const differences = candidate.map((score, index) => score - baseline[index]!);
  const count = differences.length;
  const repositories = new Map<string, number[]>();
  differences.forEach((difference, index) => {
    const id = repositoryIds[index]!;
    repositories.set(id, [...(repositories.get(id) ?? []), difference]);
  });
  const clusterCount = repositories.size;
  if (!count)
    return {
      count: 0,
      clusterCount,
      meanDifference: null,
      interval95: null,
      wins: 0,
      losses: 0,
      ties: 0,
    };
  const meanDifference = differences.reduce((sum, value) => sum + value, 0) / count;
  const wins = differences.filter((difference) => difference > 0).length;
  const losses = differences.filter((difference) => difference < 0).length;
  const ties = count - wins - losses;
  let interval95: readonly [number, number] | null = null;
  if (clusterCount >= 2) interval95 = bootstrapInterval([...repositories.values()]);
  return { count, clusterCount, meanDifference, interval95, wins, losses, ties };
}

function invalidScore(score: number): boolean {
  return !Number.isFinite(score) || score < 0 || score > 1;
}

function bootstrapInterval(
  repositories: readonly (readonly number[])[],
): readonly [number, number] {
  let state = 0x51a7;
  const samples = Array.from({ length: 2000 }, () => {
    let total = 0;
    let count = 0;
    for (let index = 0; index < repositories.length; index += 1) {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      const choice = (state >>> 0) % repositories.length;
      for (const difference of repositories[choice]!) {
        total += difference;
        count++;
      }
    }
    return total / count;
  }).sort((left, right) => left - right);
  return [samples[49]!, samples[1949]!];
}
