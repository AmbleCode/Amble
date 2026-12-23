import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { failedReplyResources } from "@/i18n/resources/failed-reply";
import { KeyboardActionDispatcherProvider } from "@/keyboard/keyboard-action-dispatcher-context";
import { FailedReplyCard } from "./card";

const host = vi.hoisted(() => ({
  sendAgentMessage: vi.fn(async () => undefined),
  items: [] as unknown[],
}));

vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeClient: () => host }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        server: {
          agentStreamTail: new Map([["agent", host.items]]),
          agentStreamHead: new Map(),
          agents: new Map(),
        },
      },
    }),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
let element: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("React", React);
  host.sendAgentMessage.mockClear();
  element = document.createElement("div");
  document.body.appendChild(element);
  root = createRoot(element);
});

afterEach(() => {
  act(() => root.unmount());
  element.remove();
  vi.unstubAllGlobals();
});

const asked = { kind: "user_message", id: "ask", text: "Ship it" };
const step = { kind: "tool_call", id: "step", payload: { source: "agent", data: {} } };
const failed = { kind: "activity_log", id: "row" };

function show(items: unknown[]): void {
  host.items = items;
  act(() =>
    root.render(
      <KeyboardActionDispatcherProvider>
        <FailedReplyCard
          failure={{ kind: "limit", provider: "codex", resetsAt: null, detail: "" }}
          serverId="server"
          agentId="agent"
          itemId="row"
          readOnly={false}
        />
      </KeyboardActionDispatcherProvider>,
    ),
  );
}

const find = (id: string) => element.querySelector<HTMLElement>(`[data-testid="${id}"]`);

describe("Continue on a failed reply", () => {
  it("carries on a reply that had run steps, without sending the request again", async () => {
    expect(i18n.exists("failedReply.continueAction")).toBe(true);
    show([asked, step, failed]);
    await act(async () => find("failed-reply-continue")!.click());
    expect(host.sendAgentMessage).toHaveBeenCalledWith(
      "agent",
      failedReplyResources.en.continueMessage,
      expect.objectContaining({ attachments: [] }),
    );
  });

  it("offers only Retry when no step ran", () => {
    show([asked, failed]);
    expect(find("failed-reply-continue")).toBeNull();
    expect(find("failed-reply-retry")).not.toBeNull();
  });
});
