import { afterEach, expect, test } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { ComposerAttachment } from "@/attachments/types";
import { markStagingFailed, useSharedQueueStore, useStagingFailureStore } from "../store";
import { resolveQueueDelivery } from "./index";

afterEach(() => {
  useSharedQueueStore.setState({ hosts: {} });
  useStagingFailureStore.setState({ items: {} });
});

test.each([
  {
    name: "older host",
    shared: false,
    staged: false,
    attachment: false,
    images: false,
    expected: "local",
  },
  {
    name: "synchronized text",
    shared: true,
    staged: false,
    attachment: false,
    images: false,
    expected: "host",
  },
  {
    name: "pending retirement reconciliation",
    shared: true,
    staged: false,
    attachment: false,
    images: false,
    syncing: true,
    expected: "waiting",
  },
  {
    name: "held edit",
    shared: true,
    staged: false,
    attachment: false,
    images: false,
    held: true,
    expected: "waiting",
  },
  {
    name: "image awaiting host staging",
    shared: true,
    staged: false,
    attachment: true,
    images: true,
    expected: "waiting",
  },
  {
    name: "host-staged image",
    shared: true,
    staged: true,
    attachment: true,
    images: true,
    expected: "host",
  },
  {
    name: "image whose host staging failed",
    shared: true,
    staged: false,
    attachment: true,
    images: true,
    stagingFailed: true,
    expected: "local",
  },
  {
    name: "image requiring originating-device review",
    shared: true,
    staged: false,
    attachment: true,
    images: false,
    expected: "local",
  },
  {
    name: "host without shared Send",
    shared: true,
    staged: false,
    attachment: false,
    images: false,
    noSend: true,
    expected: "local",
  },
])("reconnect delivery retains $name ownership", (scenario) => {
  const entry = {
    sourceId: "publisher",
    sourceLabel: "Phone",
    agentId: "agent",
    agentLabel: "Conversation",
    workspaceId: null,
    id: "request",
    text: "Recover the queued request",
    order: 1,
    online: true,
    attachmentCount: scenario.attachment ? 1 : 0,
    staged: scenario.staged,
    heldForEditing: scenario.held,
  };
  useSharedQueueStore.setState({
    hosts: {
      host: {
        sourceId: "publisher",
        status: scenario.syncing ? "syncing" : "synced",
        revision: 1,
        entries: [entry],
      },
    },
  });
  if (scenario.stagingFailed) markStagingFailed("host", "agent", "request");
  const client = {
    getLastServerInfoMessage: () => ({
      features: {
        sharedPendingQueue: scenario.shared,
        sharedPendingQueueSend: !scenario.noSend,
        sharedPendingQueueAttachments: true,
        sharedPendingQueueImages: scenario.images,
      },
    }),
  } as unknown as DaemonClient;
  const attachments: ComposerAttachment[] = scenario.attachment
    ? [
        {
          kind: "image",
          metadata: {
            id: "image",
            mimeType: "image/png",
            storageType: "web-indexeddb",
            storageKey: "image",
            createdAt: 1,
          },
        },
      ]
    : [];
  expect(resolveQueueDelivery("host", "agent", client, { id: "request", attachments }).kind).toBe(
    scenario.expected,
  );
});
