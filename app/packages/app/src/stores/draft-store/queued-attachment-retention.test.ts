import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { AttachmentMetadata } from "@/attachments/types";
import { useSessionStore } from "@/stores/session-store";
import { collectGarbageCollectionReferencedIds } from "./index";

const SERVER_ID = "queued-image-server";

function imageMetadata(id: string): AttachmentMetadata {
  return {
    id,
    mimeType: "image/png",
    storageType: "web-indexeddb",
    storageKey: id,
    createdAt: 0,
    fileName: `${id}.png`,
    byteSize: 10,
  };
}

describe("attachment cleanup and queued messages", () => {
  beforeEach(() => {
    useSessionStore.getState().initializeSession(SERVER_ID, null as unknown as DaemonClient);
  });
  afterEach(() => {
    useSessionStore.getState().clearSession(SERVER_ID);
  });

  it("keeps the image of a queued message, whose draft was already cleared", () => {
    useSessionStore.getState().setQueuedMessages(
      SERVER_ID,
      new Map([
        [
          "agent-1",
          [
            {
              id: "queued-1",
              text: "look at this",
              attachments: [{ kind: "image" as const, metadata: imageMetadata("queued-image") }],
            },
          ],
        ],
      ]),
    );

    expect(collectGarbageCollectionReferencedIds().has("queued-image")).toBe(true);
  });

  it("lets go of the image once the queued message is gone", () => {
    useSessionStore.getState().setQueuedMessages(SERVER_ID, new Map());

    expect(collectGarbageCollectionReferencedIds().has("queued-image")).toBe(false);
  });
});
