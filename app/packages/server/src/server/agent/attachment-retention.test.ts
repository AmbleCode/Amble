import { describe, expect, test } from "vitest";
import {
  ARCHIVED_ATTACHMENT_RETENTION_MS,
  archivedBeyondAttachmentRetention,
} from "./attachment-retention.js";

describe("archived attachment retention", () => {
  test("uses more than five days from current archival and respects unarchive", () => {
    const archived = "2026-09-01T00:00:00.000Z";
    const boundary = Date.parse(archived) + ARCHIVED_ATTACHMENT_RETENTION_MS;
    expect(archivedBeyondAttachmentRetention(archived, boundary)).toBe(false);
    expect(archivedBeyondAttachmentRetention(archived, boundary + 1)).toBe(true);
    expect(archivedBeyondAttachmentRetention(null, boundary + 100_000)).toBe(false);
    expect(archivedBeyondAttachmentRetention("invalid", boundary + 100_000)).toBe(false);
  });
});
