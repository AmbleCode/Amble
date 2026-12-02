import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { ARCHIVED_ATTACHMENT_RETENTION_MS } from "./attachment-retention.js";
import { SentAttachmentArchive } from "./sent-attachment-archive.js";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function archive() {
  const root = mkdtempSync(join(tmpdir(), "amble-sent-archive-"));
  roots.push(root);
  return new SentAttachmentArchive(root);
}
const image = { data: "image-data", mimeType: "image/png" };

describe("host-owned sent attachment archive", () => {
  test("restores after store reconstruction only by exact native identifiers", () => {
    const first = archive();
    const root = roots[0];
    first.capture("agent-a", {
      type: "user_message",
      text: "saved",
      clientMessageId: "client-1",
      images: [image],
    });
    first.associateProviderId("agent-a", "client-1", "native-1");
    const restarted = new SentAttachmentArchive(root);
    expect(
      restarted.enrich("agent-a", { type: "user_message", text: "changed", messageId: "native-1" }),
    ).toMatchObject({ images: [image] });
    expect(
      restarted.enrich("agent-a", { type: "user_message", text: "saved", messageId: "other" }),
    ).not.toHaveProperty("images");
    expect(
      restarted.enrich("agent-b", { type: "user_message", text: "saved", messageId: "native-1" }),
    ).not.toHaveProperty("images");
  });

  test("five-day boundary, unarchive, shared copies and tombstone", () => {
    const store = archive();
    for (const agentId of ["archived", "active"])
      store.capture(agentId, {
        type: "user_message",
        text: "saved",
        clientMessageId: "same",
        images: [image],
      });
    const now = Date.parse("2026-09-24T00:00:00.000Z");
    const exactlyFiveDays = new Date(now - ARCHIVED_ATTACHMENT_RETENTION_MS).toISOString();
    expect(store.pruneAgent("archived", exactlyFiveDays, now)).toBe(0);
    expect(store.pruneAgent("archived", null, now + 1)).toBe(0);
    expect(store.pruneAgent("archived", exactlyFiveDays, now + 1)).toBe(1);
    expect(
      store.enrich("archived", { type: "user_message", text: "saved", clientMessageId: "same" }),
    ).toMatchObject({ removedAttachmentCount: 1 });
    const staleLiveRow = store.enrich("archived", {
      type: "user_message",
      text: "saved",
      clientMessageId: "same",
      images: [image],
    });
    expect(staleLiveRow).toMatchObject({ text: "saved", removedAttachmentCount: 1 });
    expect(staleLiveRow).not.toHaveProperty("images");
    expect(
      store.enrich("active", { type: "user_message", text: "saved", clientMessageId: "same" }),
    ).toMatchObject({ images: [image] });
    expect(store.pruneAgent("archived", exactlyFiveDays, now + 2)).toBe(0);
  });

  test("bounded sweep eventually reaches records past the first batch", () => {
    const store = archive();
    for (let index = 0; index < 105; index++)
      store.capture("many", {
        type: "user_message",
        text: "saved",
        clientMessageId: `id-${index}`,
        images: [image],
      });
    const now = Date.parse("2026-09-24T00:00:00.000Z");
    const old = new Date(now - ARCHIVED_ATTACHMENT_RETENTION_MS - 1).toISOString();
    expect(store.pruneAgent("many", old, now)).toBe(100);
    expect(store.pruneAgent("many", old, now)).toBe(5);
    expect(store.pruneAgent("many", old, now)).toBe(0);
  });
});
