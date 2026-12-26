/**
 * Optional "prefer AV1" choice for the viewer's WebRTC answer.
 *
 * The host's offer lists the codecs it can use; the viewer's answer lists the ones
 * both ends share, in the viewer's order, and Chromium's sender uses the first.
 * Measured on Electron 44 (Chromium 152): the answerer's order alone decided the
 * codec the sender encoded with. So the choice is capability-based by construction:
 * a codec the host did not offer, or this device cannot decode, is never put first.
 *
 * Off by default, and when it does not apply (not wanted, AV1 not offered, AV1 not
 * decodable here) it returns null so the negotiation is exactly what it was.
 *
 * HEVC is deliberately not preferred. Chromium lists H.265 in an offer on a machine
 * whose sender capabilities do not include it, so an offer does not prove
 * the host can encode it. Preferring it on that evidence could leave the
 * host unable to send. See the findings in
 * packages/desktop/src/features/remote-desktop/stream-relay/README.md.
 */

const PREFERRED_FAMILIES = ["video/av1"] as const;

/** Lower-case "video/xxx" families named in the video sections of an SDP offer. */
export function offeredVideoFamilies(sdp: string | null | undefined): Set<string> {
  const families = new Set<string>();
  if (typeof sdp !== "string" || sdp.length > 200_000) return families;
  for (const section of sdp.split(/\r?\nm=/)) {
    if (!section.startsWith("video") && !section.startsWith("m=video")) continue;
    for (const match of section.matchAll(/^a=rtpmap:\d+ ([A-Za-z0-9._-]+)\//gm))
      families.add(`video/${match[1]!.toLowerCase()}`);
  }
  return families;
}

/**
 * The receive codecs reordered so the preferred family is first, or null when the
 * preference does not apply and the default negotiation should stand.
 */
export function orderAnswerCodecs<Codec extends { mimeType: string }>(
  receiverCodecs: readonly Codec[] | null | undefined,
  offered: ReadonlySet<string>,
  enabled: boolean,
): Codec[] | null {
  if (!enabled || !receiverCodecs?.length) return null;
  const family = (codec: Codec) => codec.mimeType.toLowerCase();
  const wanted = PREFERRED_FAMILIES.find(
    (candidate) =>
      offered.has(candidate) && receiverCodecs.some((codec) => family(codec) === candidate),
  );
  if (!wanted) return null;
  return [
    ...receiverCodecs.filter((codec) => family(codec) === wanted),
    ...receiverCodecs.filter((codec) => family(codec) !== wanted),
  ];
}
