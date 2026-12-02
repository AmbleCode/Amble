import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { CloudRestoreSection } from "./restore-section";
import { computerFixture } from "./testing/fixtures";
import type { CloudWorkspacesClient } from "./client";

const confirm = vi.hoisted(() => vi.fn());
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: confirm }));

let root: Root | undefined;
let container: HTMLElement | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
});

interface Request {
  action: string;
  input?: { restoreFrom?: unknown; region?: string };
}

function fakeClient(request: ReturnType<typeof vi.fn>) {
  return { request } as unknown as CloudWorkspacesClient;
}

async function mount(request: ReturnType<typeof vi.fn>, onChanged = vi.fn()) {
  container = document.createElement("div");
  container.style.cssText = "max-width:720px;margin:auto;padding:16px;background:#171717";
  document.body.append(container);
  root = createRoot(container);
  const client = fakeClient(request);
  await act(async () =>
    root!.render(
      <CloudRestoreSection client={client} computer={computerFixture} onChanged={onChanged} />,
    ),
  );
  return onChanged;
}

const snapshots = {
  snapshots: [
    { id: "snap-ok", status: "created", restorable: true },
    { id: "snap-pending", status: "pending", restorable: false },
  ],
};

test("restores a finished snapshot into a new computer and disables an unfinished one", async () => {
  confirm.mockReset().mockResolvedValue(true);
  const request = vi.fn(async (r: Request) =>
    r.action === "snapshots" ? snapshots : { computer: computerFixture },
  );
  const changed = await mount(request);
  await act(async () => page.getByText("Restore from a snapshot").click());
  await expect.element(page.getByText("Not ready to restore")).toBeDisabled();
  await act(async () => page.getByText("Restore into new computer").click());
  await vi.waitFor(() => expect(changed).toHaveBeenCalled());
  const create = request.mock.calls.map((c) => c[0] as Request).find((r) => r.action === "create");
  expect(create?.input?.restoreFrom).toEqual({
    computerId: computerFixture.id,
    snapshotId: "snap-ok",
  });
  expect(create?.input?.region).toBe(computerFixture.region);
});

test("declining the confirmation creates nothing", async () => {
  confirm.mockReset().mockResolvedValue(false);
  const request = vi.fn(async (_r: Request) => snapshots);
  await mount(request);
  await act(async () => page.getByText("Restore from a snapshot").click());
  await act(async () => page.getByText("Restore into new computer").click());
  expect(request.mock.calls.some((c) => c[0].action === "create")).toBe(false);
});
