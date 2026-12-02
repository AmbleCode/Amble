const path = require("node:path");
const { existsSync, readFileSync } = require("node:fs");
const { verifyNativeSpeechPayload, verifyOfficialOnnxBinding } = require("./integrity.cjs");

/** A target the descriptor lists but has not qualified ships no native speech payload at all. */
function isPendingTarget(descriptor, target) {
  const record = descriptor?.targets?.[target];
  return record !== undefined && record.qualification !== "qualified";
}

function verifyPreparedSpeechTarget(dist, platform, arch) {
  const targets =
    arch === "universal" ? [`${platform}-arm64`, `${platform}-x64`] : [`${platform}-${arch}`];
  const expected = JSON.parse(readFileSync(path.join(__dirname, "source.json"), "utf8"));
  const pending = targets.filter((target) => isPendingTarget(expected, target));
  const qualified = targets.filter((target) => !pending.includes(target));
  for (const target of qualified) verifyOfficialOnnxBinding(target, expected);
  for (const layout of ["server", "src"]) {
    const runtime = path.join(dist, layout, "server/speech/providers/local/sherpa/native-runtime");
    const built = JSON.parse(readFileSync(path.join(runtime, "source.json"), "utf8"));
    if (JSON.stringify(built) !== JSON.stringify(expected))
      throw new Error("NATIVE_SPEECH_DIST_DESCRIPTOR_STALE");
    for (const target of qualified)
      verifyNativeSpeechPayload(path.join(runtime, "assets", target), target, expected);
    // The runtime denies a pending target, so nothing for it may be packaged.
    for (const target of pending) {
      if (existsSync(path.join(runtime, "assets", target)))
        throw new Error("NATIVE_SPEECH_UNQUALIFIED_PAYLOAD_PRESENT");
    }
  }
}

module.exports = { verifyPreparedSpeechTarget, isPendingTarget };
