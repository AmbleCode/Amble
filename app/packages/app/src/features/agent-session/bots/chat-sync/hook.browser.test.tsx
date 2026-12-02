import React, { act, useCallback, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { DotChat } from "../model";
import { useBotsChatSync } from "./hook";
import {
  currentBotsChatMetadata,
  botsChatTargetKey,
  type BotsChatMetadataClient,
  type BotsChatSyncPorts,
} from "./controller";

const chat = (draftId: string, dotId = "dot"): DotChat => ({
  draftId,
  dotId,
  pageId: null,
  title: `Saved ${draftId}`,
  createdAt: 0,
  serverId: "host",
  workspaceId: "workspace",
  agentId: draftId,
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { resolve, promise };
}
function Fixture({
  dotId = "dot",
  rows,
  ports,
  active = true,
}: {
  dotId?: string;
  rows: DotChat[];
  ports: BotsChatSyncPorts;
  active?: boolean;
}) {
  const [limit, setLimit] = useState(1);
  const loadMore = useCallback(() => setLimit((value) => value + 1), []);
  const model = useBotsChatSync({ dotId, chats: rows, limit, ports, active });
  return (
    <>
      <input aria-label="Unsent draft" defaultValue="Draft survives metadata refresh" />
      <span data-testid="sync-state">{model.state}</span>
      <button type="button" onClick={model.refresh}>
        Refresh
      </button>
      <button type="button" onClick={loadMore}>
        Load more
      </button>
      {rows
        .filter((row) => row.dotId === dotId)
        .slice(-limit)
        .toReversed()
        .map((row) => (
          <div key={row.draftId}>
            {currentBotsChatMetadata(row, model.metadata)?.title || row.title}
          </div>
        ))}
    </>
  );
}
const titleResult = (id: string, title: string) => ({
  agent: { id, workspaceId: "workspace", title, updatedAt: "2026-10-19T12:00:00Z" },
});
function makePorts(
  client: BotsChatMetadataClient,
  online: BotsChatSyncPorts["online"],
  current: BotsChatSyncPorts["current"],
): BotsChatSyncPorts {
  return { client: () => client, online, current };
}
test("refresh and Load more hydrate exact newest saved names while drafts persist", async () => {
  const rows = [chat("old"), chat("new"), chat("unrelated", "other")];
  const fetchAgent = vi.fn(async ({ agentId }: { agentId: string }) =>
    titleResult(agentId, `Remote ${agentId}`),
  );
  const client: BotsChatMetadataClient = { fetchAgent };
  const ports = makePorts(
    client,
    () => true,
    (dotId, row) =>
      dotId === "dot" && rows.some((item) => botsChatTargetKey(item) === botsChatTargetKey(row)),
  );
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<Fixture rows={rows} ports={ports} />));
    await expect.element(page.getByText("Remote new", { exact: true })).toBeVisible();
    expect(fetchAgent).toHaveBeenCalledExactlyOnceWith({ agentId: "new", timeout: 10000 });
    await page.getByRole("button", { name: "Load more", exact: true }).click();
    await expect.element(page.getByText("Remote old", { exact: true })).toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Unsent draft" }))
      .toHaveValue("Draft survives metadata refresh");
    expect(fetchAgent.mock.calls.map(([input]) => input.agentId)).not.toContain("unrelated");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
test("offline refresh retains last known name and retries through current host owner", async () => {
  const rows = [chat("a")];
  let online = true;
  const client = { fetchAgent: vi.fn(async () => titleResult("a", "Current name")) };
  const ports = makePorts(
    client,
    () => online,
    () => true,
  );
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<Fixture rows={rows} ports={ports} />));
    await expect.element(page.getByText("Current name", { exact: true })).toBeVisible();
    online = false;
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect.element(page.getByTestId("sync-state")).toHaveTextContent("offline");
    await expect.element(page.getByText("Current name", { exact: true })).toBeVisible();
    expect(client.fetchAgent).toHaveBeenCalledOnce();
    online = true;
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect.element(page.getByTestId("sync-state")).toHaveTextContent("ready");
    expect(client.fetchAgent).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
test("selection and retained-hide fences discard stale metadata and pause requests", async () => {
  const rows = [chat("a"), chat("b", "other")];
  let selected = "dot";
  const old = deferred<ReturnType<typeof titleResult>>();
  const client = {
    fetchAgent: vi.fn(async ({ agentId }: { agentId: string }) =>
      agentId === "a" ? old.promise : titleResult(agentId, "Other current name"),
    ),
  };
  const ports = makePorts(
    client,
    () => true,
    (dotId) => selected === dotId,
  );
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<Fixture rows={rows} ports={ports} />));
    selected = "other";
    await act(async () =>
      root.render(<Fixture dotId="other" rows={rows} ports={ports} active={false} />),
    );
    expect(client.fetchAgent).toHaveBeenCalledOnce();
    await act(async () => {
      old.resolve(titleResult("a", "OLD_STALE_NAME"));
      await old.promise;
    });
    expect(container.textContent).not.toContain("OLD_STALE_NAME");
    await act(async () => root.render(<Fixture dotId="other" rows={rows} ports={ports} />));
    await expect.element(page.getByText("Other current name", { exact: true })).toBeVisible();
    expect(client.fetchAgent).toHaveBeenCalledTimes(2);
    expect(container.textContent).not.toContain("OLD_STALE_NAME");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
