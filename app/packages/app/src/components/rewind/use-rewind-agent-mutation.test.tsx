/** @vitest-environment jsdom */
import React from "react";
import { act, render, cleanup } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { collectRetainedAttachmentIds } from "@/attachments/gc-retention";
import { useRewindAgentMutation } from "./use-rewind-agent-mutation";

afterEach(cleanup);
const fixture = vi.hoisted(() => ({ complete: vi.fn(), fetch: vi.fn(), error: vi.fn() }));
vi.mock("@/contexts/toast-context", () => {
  const toastMock = { useToast: () => ({ error: fixture.error }) };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("./composer-restore", () => ({
  useRewindComposerRestore: () => ({ completeRewind: fixture.complete }),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: { getState: () => ({ sessions: {} }) },
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ fetchAgentTimeline: fixture.fetch }),
}));
vi.mock("@/attachments/service", () => ({
  persistAttachmentFromDataUrl: async () => ({ id: "restored-image" }),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@tanstack/react-query", async () => {
  const hooks = await import("react");
  return {
    useQueryClient: () => ({ isMutating: () => 0 }),
    useIsMutating: () => 0,
    useMutation: (options: {
      mutationFn: (input: unknown) => Promise<void>;
      onSuccess: (data: unknown, input: unknown) => void;
      onError: (error: unknown) => void;
    }) => {
      const latest = hooks.useRef(options);
      latest.current = options;
      return {
        isPending: false,
        mutateAsync: async (input: unknown) => {
          try {
            const result = await options.mutationFn(input);
            latest.current.onSuccess(result, input);
          } catch (error) {
            latest.current.onError(error);
            throw error;
          }
        },
      };
    },
  };
});

test("late restore cannot replace a newly selected conversation's draft", async () => {
  fixture.complete.mockClear();
  fixture.fetch.mockClear();
  let finish!: () => void;
  const client = {
    rewindAgent: vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    ),
  } as unknown as DaemonClient;
  let mutation!: ReturnType<typeof useRewindAgentMutation>;
  function Probe({ agentId }: { agentId: string }) {
    mutation = useRewindAgentMutation({
      serverId: "host",
      agentId,
      messageId: "message",
      client,
      images: undefined,
      attachments: undefined,
    });
    return null;
  }
  const screen = render(<Probe agentId="first" />);
  let operation!: Promise<void>;
  act(() => {
    operation = mutation.rewindAgent({ mode: "conversation", rewoundText: "OLD MESSAGE" });
  });
  // The reply cannot start until the rewound prompt's images have been read.
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  screen.rerender(<Probe agentId="second" />);
  await act(async () => {
    finish();
    await operation;
  });
  expect(fixture.complete).not.toHaveBeenCalled();
  expect(fixture.fetch).toHaveBeenCalledWith("host", "first", expect.anything());
});
test("same-target restore retains existing composer owner and forwards reviewed file token", async () => {
  fixture.complete.mockClear();
  const client = { rewindAgent: vi.fn(async () => undefined) } as unknown as DaemonClient;
  let mutation!: ReturnType<typeof useRewindAgentMutation>;
  function Probe() {
    mutation = useRewindAgentMutation({
      serverId: "host",
      agentId: "agent",
      messageId: "message",
      client,
      images: undefined,
      attachments: undefined,
    });
    return null;
  }
  render(<Probe />);
  await act(async () =>
    mutation.rewindAgent({ mode: "both", rewoundText: "MESSAGE", reviewToken: "token" }),
  );
  expect(client.rewindAgent).toHaveBeenCalledWith("agent", "message", "both", "token");
  expect(fixture.complete).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ text: "MESSAGE" }),
  );
});
test("restores the draft when the rewound prompt leaves the timeline before the host replies", async () => {
  fixture.complete.mockClear();
  let finish!: () => void;
  const client = {
    rewindAgent: vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    ),
  } as unknown as DaemonClient;
  let mutation!: ReturnType<typeof useRewindAgentMutation>;
  // The Command Center follows the latest prompt, which the rewind itself removes.
  function Probe({ messageId }: { messageId: string }) {
    mutation = useRewindAgentMutation({
      serverId: "host",
      agentId: "agent",
      messageId,
      client,
      images: undefined,
      attachments: undefined,
    });
    return null;
  }
  const screen = render(<Probe messageId="latest" />);
  let operation!: Promise<void>;
  act(() => {
    operation = mutation.rewindAgent({ mode: "conversation", rewoundText: "LATEST PROMPT" });
  });
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  screen.rerender(<Probe messageId="earlier" />);
  await act(async () => {
    finish();
    await operation;
  });
  expect(fixture.complete).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ text: "LATEST PROMPT" }),
  );
});
test("keeps the restored pictures from clean-up until they are back in the draft", async () => {
  fixture.complete.mockClear();
  let finish!: () => void;
  const client = {
    rewindAgent: vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    ),
  } as unknown as DaemonClient;
  let held = false;
  fixture.complete.mockImplementationOnce(() => {
    held = collectRetainedAttachmentIds().has("restored-image");
  });
  let mutation!: ReturnType<typeof useRewindAgentMutation>;
  function Probe() {
    mutation = useRewindAgentMutation({
      serverId: "host",
      agentId: "agent",
      messageId: "message",
      client,
      images: undefined,
      inlineImages: [{ id: "inline", mimeType: "image/png", data: "aGk=" }],
      attachments: undefined,
    });
    return null;
  }
  render(<Probe />);
  let operation!: Promise<void>;
  act(() => {
    operation = mutation.rewindAgent({ mode: "conversation", rewoundText: "MESSAGE" });
  });
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  // The rewind removes the message here, and with it the only other reference.
  expect(collectRetainedAttachmentIds().has("restored-image")).toBe(true);
  await act(async () => {
    finish();
    await operation;
  });
  expect(held).toBe(true);
  expect(collectRetainedAttachmentIds().has("restored-image")).toBe(false);
});
