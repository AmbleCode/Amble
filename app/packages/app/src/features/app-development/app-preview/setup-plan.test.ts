import { expect, test, vi } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { inspectPreviewPlan } from "./setup-plan";

test("a successful host response without a preview plan has a bounded diagnostic", async () => {
  const client = {
    readProjectPreviewPlan: vi.fn(async () => ({ ok: true as const })),
  } as unknown as Pick<DaemonClient, "readProjectPreviewPlan">;
  await expect(inspectPreviewPlan(client, "/project", 5173)).rejects.toThrow(
    "PREVIEW_CONFIG_READ: The host did not return a preview plan. Retry inspection.",
  );
  expect(client.readProjectPreviewPlan).toHaveBeenCalledWith({ repoRoot: "/project", port: 5173 });
});
