import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { afterEach, describe, expect, test, vi } from "vitest";
import { AgentManager } from "./agent-manager.js";
import type { AgentStorage } from "./agent-storage.js";
import { ARCHIVED_ATTACHMENT_RETENTION_MS } from "./attachment-retention.js";
import { SentAttachmentArchive } from "./sent-attachment-archive.js";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "amble-sent-attachments-"));
  roots.push(root);
  const now = Date.parse("2026-09-24T00:00:00.000Z");
  const old = new Date(now - ARCHIVED_ATTACHMENT_RETENTION_MS - 1).toISOString();
  const records = [
    { id: "archived", archivedAt: old, internal: false },
    { id: "active", archivedAt: null, internal: false },
  ];
  const list = vi.fn(async () => records);
  const get = vi.fn(async (id: string) => records.find((record) => record.id === id) ?? null);
  const registry = { listAll: list, get } as unknown as AgentStorage;
  const archive = new SentAttachmentArchive(root);
  for (const record of records)
    archive.capture(record.id, {
      type: "user_message",
      clientMessageId: "message-1",
      text: "saved text",
      images: [{ data: "bytes", mimeType: "image/png" }],
    });
  const manager = new AgentManager({
    clients: {},
    logger: pino({ level: "silent" }),
    registry,
    sentAttachmentArchive: archive,
  });
  return { now, records, list, archive, manager };
}

describe("AgentManager sent attachment cleanup", () => {
  test("prunes only copies older than five archived days; active copies remain", async () => {
    const { now, archive, manager } = fixture();
    expect(await manager.pruneArchivedAttachments(now)).toBe(1);
    expect(
      archive.enrich("archived", {
        type: "user_message",
        clientMessageId: "message-1",
        text: "saved text",
      }),
    ).toMatchObject({ removedAttachmentCount: 1 });
    expect(
      archive.enrich("active", {
        type: "user_message",
        clientMessageId: "message-1",
        text: "saved text",
      }),
    ).toMatchObject({ images: [{ data: "bytes" }] });
    expect(await manager.pruneArchivedAttachments(now)).toBe(0);
  });

  test("unarchive between discovery and the lifecycle-locked recheck prevents cleanup", async () => {
    const { now, records, list, archive, manager } = fixture();
    list.mockImplementationOnce(async () => {
      const stale = [{ ...records[0] }];
      records[0].archivedAt = null;
      return stale;
    });
    expect(await manager.pruneArchivedAttachments(now)).toBe(0);
    expect(
      archive.enrich("archived", {
        type: "user_message",
        clientMessageId: "message-1",
        text: "saved text",
      }),
    ).toMatchObject({ images: [{ data: "bytes" }] });
  });
});
