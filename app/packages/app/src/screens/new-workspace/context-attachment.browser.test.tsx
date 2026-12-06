import { expect, test } from "vitest";
import type { MessagePayload } from "@/composer/types";
import { createWorkspaceChatAgent } from "@/screens/new-workspace-screen";
import {
  CONVERSATION_CONTEXT_ATTACHMENT_TITLE,
  withConversationContextAttachments,
} from "./context-attachment";

const CONTEXT = "Specialist: Writer\n\nHelp with the user's research.";

test("the saved context is attached once and other attachments are kept", () => {
  const file = {
    type: "text",
    mimeType: "text/plain",
    title: "source.txt",
    text: "reference notes",
  } as const;
  const attached = withConversationContextAttachments({ attachments: [file], context: CONTEXT });
  expect(attached).toEqual([
    file,
    {
      type: "text",
      mimeType: "text/plain",
      title: CONVERSATION_CONTEXT_ATTACHMENT_TITLE,
      text: CONTEXT,
    },
  ]);
  // A second send of the same draft context does not repeat it.
  expect(withConversationContextAttachments({ attachments: attached, context: CONTEXT })).toBe(
    attached,
  );
  expect(withConversationContextAttachments({})).toBeUndefined();
});

test("a Bot's first message carries its saved context to the host", async () => {
  let sentAgent: { attachments?: unknown } | undefined;
  const outcome = await createWorkspaceChatAgent({
    payload: { text: "Research this", attachments: [] } as unknown as MessagePayload,
    backgroundContext: CONTEXT,
    composerState: {
      selectedProvider: "mock",
      effectiveModeId: null,
      effectiveModelId: "ten-second-stream",
      effectiveThinkingOptionId: null,
      providerOptions: {},
      selectedSystemPrompt: null,
      metadata: {},
    } as never,
    ensureWorkspace: async (request) => {
      sentAgent = request.agent as { attachments?: unknown };
      return {
        workspace: { id: "ws-1", workspaceDirectory: "/tmp/ws-1" },
        agent: { id: "agent-1" },
      } as never;
    },
    serverId: "srv-1",
    draftKey: "draft-key",
    clearDraft: () => {},
    draftId: "draft-1",
    draftContextScopeKey: null,
    supportsForgeSearch: false,
    resolveClient: () => ({}) as never,
    isStillOnCreateScreen: () => true,
    labels: { composerStateRequired: "state", selectModel: "model" },
  });
  expect(outcome).toBe("background");
  expect(sentAgent?.attachments).toEqual([
    {
      type: "text",
      mimeType: "text/plain",
      title: CONVERSATION_CONTEXT_ATTACHMENT_TITLE,
      text: CONTEXT,
    },
  ]);
});
