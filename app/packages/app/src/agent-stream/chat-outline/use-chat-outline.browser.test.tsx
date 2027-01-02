import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import type { StreamViewportHandle } from "../strategy";
import { useChatOutline } from "./use-chat-outline";

const runtime = vi.hoisted(() => ({ listAgentTimelinePrompts: vi.fn() }));

vi.mock("@/constants/platform", () => ({ isWeb: true }));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ getClient: () => runtime }),
  useHostRuntimeClient: () => runtime,
  useHostRuntimeIsConnected: () => true,
}));

let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

function OutlineProbe({
  agentId,
  timelineEpoch,
}: {
  agentId: string;
  timelineEpoch: string | null;
}) {
  const viewportRef = useRef<StreamViewportHandle | null>(null);
  const outline = useChatOutline({
    agentId,
    serverId: "server-1",
    timelineEpoch,
    tail: [],
    head: [],
    enabled: true,
    viewportRef,
    onJumpError: () => {},
  });
  return <output>{outline.prompts.map((prompt) => prompt.preview).join(", ")}</output>;
}

test("the browser outline requests only the created agent after authoritative timeline arrival", async () => {
  runtime.listAgentTimelinePrompts.mockResolvedValue({
    epoch: "epoch-1",
    prompts: [{ seq: 1, timestamp: "2026-09-30T00:00:00.000Z", preview: "Created prompt" }],
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  await act(async () => root?.render(<OutlineProbe agentId="tab_pending" timelineEpoch={null} />));
  expect(runtime.listAgentTimelinePrompts).not.toHaveBeenCalled();
  await act(async () =>
    root?.render(<OutlineProbe agentId="agent-created" timelineEpoch={null} />),
  );
  expect(runtime.listAgentTimelinePrompts).not.toHaveBeenCalled();

  await act(async () =>
    root?.render(<OutlineProbe agentId="agent-created" timelineEpoch="epoch-1" />),
  );
  await vi.waitFor(() => expect(container?.textContent).toBe("Created prompt"));
  expect(runtime.listAgentTimelinePrompts).toHaveBeenCalledExactlyOnceWith("agent-created");

  await act(async () =>
    root?.render(<OutlineProbe agentId="tab_next-draft" timelineEpoch={null} />),
  );
  expect(container.textContent).toBe("");
  expect(runtime.listAgentTimelinePrompts).toHaveBeenCalledOnce();
});
