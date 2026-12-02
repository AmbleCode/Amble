import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { CloudComputer, CloudExportStatus } from "@getpaseo/protocol/cloud-workspaces";
import { CloudExportSection } from "./export-section";
import { computerFixture } from "./testing/fixtures";
import type { CloudWorkspacesClient } from "./client";

const openUrl = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: openUrl }));

let root: Root | undefined;
let container: HTMLElement | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
});

const stopped = { ...computerFixture, status: "stopped" as const };
const running = { ...computerFixture, status: "running" as const };

function fakeClient(request: ReturnType<typeof vi.fn>) {
  return { request } as unknown as CloudWorkspacesClient;
}

async function mount(request: ReturnType<typeof vi.fn>, computer: CloudComputer = stopped) {
  container = document.createElement("div");
  container.style.cssText = "max-width:360px;margin:auto;padding:16px;background:#171717";
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(<CloudExportSection client={fakeClient(request)} computer={computer} visible />),
  );
}

test("downloads after the plan ended: start, then save from the ready address", async () => {
  openUrl.mockClear();
  let status: CloudExportStatus = {
    eligible: true,
    state: "none",
    deletionAt: "2033-01-09T00:00:00.000Z",
  };
  const request = vi.fn(async (input: { action: string }) => {
    if (input.action === "export")
      status = {
        eligible: false,
        state: "ready",
        downloadUrl: "https://control.example/v1/cloud-export/download/ticket",
      };
    return status;
  });
  await mount(request);
  await expect.element(page.getByText(/without renewing until/u)).toBeVisible();
  await act(async () => page.getByText("Download files").click());
  await act(async () => page.getByText("Save download").click());
  expect(openUrl).toHaveBeenCalledWith("https://control.example/v1/cloud-export/download/ticket");
});

test.each([
  ["an active plan", async () => ({ eligible: false, reason: "plan_active", state: "none" })],
  [
    "an older control service",
    async () => {
      throw new Error("not found");
    },
  ],
])("shows nothing for %s", async (_name, reply) => {
  const request = vi.fn(reply);
  await mount(request);
  await vi.waitFor(() => expect(request).toHaveBeenCalled());
  expect(container!.textContent).toBe("");
});

test("asks nothing for a computer that is not stopped", async () => {
  const request = vi.fn();
  await mount(request, running);
  expect(request).not.toHaveBeenCalled();
});
