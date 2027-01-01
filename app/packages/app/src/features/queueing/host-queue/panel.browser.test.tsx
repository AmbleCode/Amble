import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { HostBadgeModel } from "@/hosts/appearance";
import { i18n } from "@/i18n/i18next";
import { useSessionStore } from "@/stores/session-store";
import { QueuePanel } from "./panel";

const mocks = vi.hoisted(() => ({
  items: [
    { id: "queued", text: "waiting", sender: { kind: "user" }, state: "queued" },
  ] as unknown[],
  badge: {
    serverId: "server",
    label: "Study Mac",
    color: "none",
    icon: "desktop",
    showLabel: true,
  } as HostBadgeModel | null,
}));

vi.mock("@/agent-queue", () => {
  const model = { withdraw: vi.fn(), move: vi.fn(), promote: vi.fn(), retry: vi.fn() };
  return {
    useAgentQueue: () => ({
      model,
      queue: { status: "ready", held: false, busy: new Set<string>(), items: mocks.items },
    }),
  };
});
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => null,
}));
vi.mock("@/hosts/use-host-badges", () => ({
  useHostBadges: () => new Map(mocks.badge ? [[mocks.badge.serverId, mocks.badge]] : []),
}));

async function withQueue(
  items: unknown[],
  badge: HostBadgeModel | null,
  assert: () => Promise<void>,
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
  mocks.items = items;
  mocks.badge = badge;
  const container = document.createElement("div");
  container.style.width = "390px";
  document.body.append(container);
  const root = createRoot(container);
  const ignore = vi.fn();
  try {
    await act(async () =>
      root.render(
        <QueuePanel serverId="server" agentId="agent" onRestore={ignore} onError={ignore}>
          <div>queued row</div>
        </QueuePanel>,
      ),
    );
    await assert();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
}

test("a non-empty queue names the computer that holds it above the rows", async () => {
  const badge: HostBadgeModel = {
    serverId: "server",
    label: "Study Mac",
    color: "none",
    icon: "desktop",
    showLabel: true,
  };
  await withQueue(
    [{ id: "queued", text: "waiting", sender: { kind: "user" }, state: "queued" }],
    badge,
    async () => {
      const header = page.getByTestId("queue-host-header");
      await expect.element(header).toBeVisible();
      await expect.element(header).toHaveTextContent("Study Mac");
      await expect.element(page.getByTestId("host-badge-server")).toBeVisible();
    },
  );
});

test("an empty queue shows no computer label", async () => {
  const badge: HostBadgeModel = {
    serverId: "server",
    label: "Study Mac",
    color: "none",
    icon: "desktop",
    showLabel: true,
  };
  await withQueue([], badge, async () => {
    const headers = document.querySelectorAll('[data-testid="queue-host-header"]');
    expect(headers).toHaveLength(0);
  });
});

test("a message already in the transcript leaves no toggle or computer label behind", async () => {
  const badge: HostBadgeModel = {
    serverId: "server",
    label: "Study Mac",
    color: "none",
    icon: "desktop",
    showLabel: true,
  };
  // The host keeps a delivered message as `dispatching` until its next snapshot. The rows already
  // hide it; counting it here would keep this panel's chrome for a frame and shift the chat.
  useSessionStore.setState((state) => ({
    sessions: {
      ...state.sessions,
      server: {
        observedDeliveredQueueIds: new Map([["agent", new Set(["sent"])]]),
      } as unknown as (typeof state.sessions)[string],
    },
  }));
  try {
    await withQueue(
      [{ id: "sent", text: "on its way", sender: { kind: "user" }, state: "dispatching" }],
      badge,
      async () => {
        expect(document.querySelectorAll('[data-testid="pending-queue-toggle"]')).toHaveLength(0);
        expect(document.querySelectorAll('[data-testid="queue-host-header"]')).toHaveLength(0);
      },
    );
  } finally {
    useSessionStore.setState((state) => {
      const { server: _removed, ...rest } = state.sessions;
      return { sessions: rest };
    });
  }
});
