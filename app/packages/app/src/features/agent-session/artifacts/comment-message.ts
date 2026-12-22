import type { Artifact, ArtifactVersion } from "@getpaseo/protocol/artifacts";
import type { AgentAttachment } from "@getpaseo/protocol/messages";

/** Enough to work from; a longer item is cut and said to be cut. */
const CONTENT_MAX = 20_000;

/** A person's comment on a published item, as the message their Bot receives. */
export function commentMessage(
  artifact: Artifact,
  version: ArtifactVersion,
  comment: string,
): { text: string; attachments: AgentAttachment[] } {
  const title = artifact.title.replace(/\s+/g, " ").trim();
  const text = [
    `My comment on the published artifact "${title}" (version ${version.version}):`,
    comment.trim(),
    `To change it, publish a new version with publish_artifact, artifactId "${artifact.id}".`,
  ].join("\n\n");
  // An image's content is its source, which is no help to read.
  if (artifact.kind === "image" || !version.content) return { text, attachments: [] };
  const cut = version.content.length > CONTENT_MAX;
  return {
    text,
    attachments: [
      {
        type: "text",
        mimeType: "text/plain",
        title: cut ? `${title} (first part only)` : title,
        text: version.content.slice(0, CONTENT_MAX),
      },
    ],
  };
}
