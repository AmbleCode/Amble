/** Authored capture-page code; one transaction queue owns every live sender mutation. */
export function captureBitrateScript(): string {
  return `
let routeBitrate = 50_000_000;
let appliedBitrate = null;
let bitrateChain = Promise.resolve();
async function selectedRouteCeiling() {
  const report = await pc.getStats();
  const values = [];
  for (const item of report.values()) {
    values.push(item);
    if (values.length >= 128) break;
  }
  const transport = values.find((item) => item.type === "transport" && item.selectedCandidatePairId);
  const pair = transport ? report.get(transport.selectedCandidatePairId)
    : values.find((item) => item.type === "candidate-pair" && item.state === "succeeded" && item.nominated);
  if (!pair) return null;
  const local = report.get(pair.localCandidateId), remote = report.get(pair.remoteCandidateId);
  if (local?.candidateType === "relay" || remote?.candidateType === "relay") return 8_000_000;
  const directTypes = ["host", "srflx", "prflx"];
  return directTypes.includes(local?.candidateType) && directTypes.includes(remote?.candidateType) ? 50_000_000 : null;
}
function applySenderCeiling(requested, routeOnly = false) {
  const task = bitrateChain.then(async () => {
    if (captureDisposed || !videoSender || pc?.connectionState !== "connected")
      return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "failed" };
    let selected;
    try { selected = await selectedRouteCeiling(); }
    catch { return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "unknown" }; }
    if (captureDisposed) return { status: "denied", code: "STREAM_REVOKED" };
    if (pc?.connectionState !== "connected") return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "unknown" };
    if (selected === null) return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "unknown" };
    routeBitrate = selected;
    const nextRequested = routeOnly ? maxBitrate : requested;
    const ceiling = Math.min(nextRequested ?? 50_000_000, routeBitrate);
    if (routeOnly && appliedBitrate === ceiling)
      return { status: "applied", maxBitrateKbps: nextRequested === null ? null : nextRequested / 1000, effectiveMaxBitrateKbps: ceiling / 1000 };
    try {
      const parameters = videoSender.getParameters();
      if (!parameters.encodings?.length) parameters.encodings = [{}];
      parameters.encodings[0].maxBitrate = ceiling;
      await videoSender.setParameters(parameters);
      if (captureDisposed) return { status: "denied", code: "STREAM_REVOKED" };
      if (pc?.connectionState !== "connected") return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "unknown" };
      if (!routeOnly) maxBitrate = nextRequested;
      appliedBitrate = ceiling;
      return { status: "applied", maxBitrateKbps: nextRequested === null ? null : nextRequested / 1000, effectiveMaxBitrateKbps: ceiling / 1000 };
    } catch {
      return { status: "denied", code: "STREAM_UNAVAILABLE", reason: "failed" };
    }
  });
  bitrateChain = task.then(() => undefined, () => undefined);
  return task;
}
ipcRenderer.on("amble:capture.bitrate", async (_event, request) => {
  if (!request || typeof request.requestId !== "string" || request.requestId.length < 1 || request.requestId.length > 200) return;
  const value = request.maxBitrateKbps;
  const valid = value === null || (Number.isInteger(value) && value >= 1000 && value <= 50000);
  const result = valid ? await applySenderCeiling(value === null ? null : value * 1000)
    : { status: "denied", code: "STREAM_UNAVAILABLE", reason: "invalid" };
  if (!captureDisposed) ipcRenderer.send("amble:capture.bitrate-result", { requestId: request.requestId, result });
});
`;
}
