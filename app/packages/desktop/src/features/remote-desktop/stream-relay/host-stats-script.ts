import {
  buildHostStatsMessage,
  classifyEncoderImplementation,
} from "@getpaseo/protocol/desktop-host-stats";

/**
 * Capture-page code that turns one WebRTC outbound sample into the bounded
 * host-stats message. The page cannot import, so the protocol's own functions
 * are embedded as source (both are self-contained by contract), and a test
 * runs this exact text so the page and the protocol cannot drift apart.
 */
export function hostStatsScript(): string {
  return `
const classifyEncoderImplementation = (${classifyEncoderImplementation.toString()});
const buildHostStatsMessage = (${buildHostStatsMessage.toString()});
let hostStatsChannel = null;
function sendHostStats(sample) {
  if (!hostStatsChannel || hostStatsChannel.readyState !== "open") return;
  try {
    hostStatsChannel.send(JSON.stringify(buildHostStatsMessage(sample, classifyEncoderImplementation)));
  } catch {}
}
`;
}
