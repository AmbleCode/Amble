const { createHash } = require("node:crypto");

function fixtureColors(nonce) {
  if (!/^[a-f0-9]{24}$/.test(nonce ?? "")) throw new Error("INVALID_TEST_NONCE");
  return [0, 1, 2, 3].map((stage) =>
    [0, 1, 2].map((segment) => {
      const bytes = createHash("sha256").update(`${nonce}:${stage}:${segment}`).digest();
      if (stage === 0) return [128 + (bytes[0] % 96), bytes[1] % 50, 128 + (bytes[2] % 96)];
      if (stage === 1) return [bytes[0] % 50, 128 + (bytes[1] % 96), bytes[2] % 50];
      if (stage === 2) return [bytes[0] % 50, bytes[1] % 50, 128 + (bytes[2] % 96)];
      return [128 + (bytes[0] % 96), 128 + (bytes[1] % 96), bytes[2] % 50];
    }),
  );
}

function frameMatches(samples, expected) {
  if (
    !Array.isArray(samples) ||
    samples.length < 30 ||
    !Array.isArray(expected) ||
    expected.length !== 3
  )
    return false;
  const matches = (sample, target) =>
    Array.isArray(sample) &&
    sample.length === 3 &&
    sample.every(
      (part, channel) => Number.isFinite(part) && Math.abs(part - target[channel]) <= 25,
    );
  const middle = Math.floor(samples.length / 2);
  if (!samples.slice(middle - 5, middle + 5).every((sample) => matches(sample, expected[1])))
    return false;
  let position = 0;
  let run = 0;
  for (const sample of samples) {
    if (matches(sample, expected[position])) {
      run += 1;
      if (run >= 5) {
        position += 1;
        run = 0;
      }
      if (position === 3) return true;
    } else run = 0;
  }
  return false;
}

module.exports = { fixtureColors, frameMatches };
