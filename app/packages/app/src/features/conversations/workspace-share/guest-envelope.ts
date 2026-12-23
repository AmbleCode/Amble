// Reads back the wrapper the host writes around a guest's message (see the server's
// collab/guest-envelope.ts, which this must stay in step with), so the owner's chat can show who
// sent it instead of the raw wrapper text. Display only: nothing here grants a guest anything.

const TAG = "collab-guest-message";
const NOTICE =
  "A guest watching this session through a shared link sent the message below. " +
  "They are not the owner of this session.";

const ENVELOPE = new RegExp(
  `^${NOTICE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\n<${TAG} from="([^"<>]*)">\\n([^<>]*)\\n</${TAG}>$`,
);

function unescapeXml(value: string): string {
  return value.replace(/&(amp|lt|gt|quot);/g, (_, entity: string) => {
    switch (entity) {
      case "amp":
        return "&";
      case "lt":
        return "<";
      case "gt":
        return ">";
      default:
        return '"';
    }
  });
}

/** The guest's name and own words when this prompt is one the host wrapped, else null. */
export function parseGuestEnvelope(text: string): { sender: string; text: string } | null {
  const match = ENVELOPE.exec(text);
  if (!match) return null;
  return { sender: unescapeXml(match[1] ?? ""), text: unescapeXml(match[2] ?? "") };
}
