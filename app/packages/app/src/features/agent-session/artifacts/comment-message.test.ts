import type { Artifact, ArtifactVersion } from "@getpaseo/protocol/artifacts";
import { describe, expect, test } from "vitest";
import { commentMessage } from "./comment-message";

const artifact = { id: "art-1", title: "Weekly\nplan", kind: "markdown" } as Artifact;
const version = { version: 3, content: "# Plan" } as ArtifactVersion;

describe("commentMessage", () => {
  test("names the item, its version and how to publish the next one", () => {
    const message = commentMessage(artifact, version, "  Shorter, please.  ");
    expect(message.text).toContain('"Weekly plan" (version 3)');
    expect(message.text).toContain("Shorter, please.");
    expect(message.text).toContain('artifactId "art-1"');
    expect(message.attachments).toEqual([
      { type: "text", mimeType: "text/plain", title: "Weekly plan", text: "# Plan" },
    ]);
  });

  test("cuts long content and says so", () => {
    const [attachment] = commentMessage(
      artifact,
      { ...version, content: "a".repeat(30_000) },
      "x",
    ).attachments;
    expect(attachment).toMatchObject({ title: "Weekly plan (first part only)" });
    expect(attachment?.type === "text" && attachment.text.length).toBe(20_000);
  });

  test("sends no source for an image", () => {
    expect(commentMessage({ ...artifact, kind: "image" }, version, "x").attachments).toEqual([]);
  });
});
