import { mkdtemp, rm, readFile, writeFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AmbleApi } from "@amble/client";
import { expect, test, vi } from "vitest";
import { createContextStore } from "../server/store";
import { createContextService } from "../server/service";
import { shelfSchema } from "../shared/actions";

const document = {
  provider: "linear" as const,
  url: "https://linear.app/acme/issue/ENG-12/retry",
  title: "Retry spec",
  markdown: "**Dana** (2026-10-04T12:00:00Z): Preserve this exact text.",
  messageCount: 2,
  truncated: true,
  readAt: "2026-10-04T12:00:00.000Z",
};
function api() {
  const read = vi.fn(async () => ({ status: "resolved", document }));
  return {
    read,
    amble: {
      integrations: { list: async () => [{ provider: "linear", connected: true }], read },
      workspaces: {
        ref: (id: string) => ({
          refresh: async () =>
            id === "missing"
              ? null
              : { id, projectId: `project-${id}`, name: id, archivingAt: null },
        }),
      },
    } as unknown as AmbleApi,
  };
}
test("lists only the providers the shelf can cite when the host reports more", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-context-"));
  const service = createContextService(createContextStore(root));
  const { amble } = api();
  const hostProviders = ["slack", "linear", "gitlab", "jira", "asana", "trello", "sentry", "figma"];
  (amble as unknown as { integrations: { list: () => Promise<unknown[]> } }).integrations.list =
    async () => hostProviders.map((provider) => ({ provider, connected: false }));
  try {
    const shelf = await service.list("ws-1", amble);
    expect(shelf.connections.map(({ provider }) => provider)).toEqual(["slack", "linear"]);
    expect(shelfSchema.safeParse(shelf).success).toBe(true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("retains exact excerpts, saves idempotently, searches only selected workspace, and deletes without changing sources", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-context-"));
  const store = createContextStore(root);
  const service = createContextService(store);
  const { amble, read } = api();
  try {
    expect((await service.list("ws-1", amble)).items).toEqual([]);
    const result = await service.preview("ws-1", document.url, amble);
    if (result.status !== "resolved") throw new Error("expected review");
    await expect(service.save("ws-2", result.review.id, amble)).rejects.toThrow(
      "CONTEXT_REVIEW_EXPIRED",
    );
    const [first, retry] = await Promise.all([
      service.save("ws-1", result.review.id, amble),
      service.save("ws-1", result.review.id, amble),
    ]);
    expect(first.items).toEqual(retry.items);
    expect(first.items).toHaveLength(1);
    expect(first.items[0].document).toEqual(document);
    const restored = createContextService(createContextStore(root));
    expect((await restored.list("ws-1", amble)).items).toEqual(first.items);
    expect((await restored.search("ws-2", "", amble)).items).toEqual([]);
    const attached = (await restored.search("ws-1", "Dana", amble)).items[0];
    expect(attached.text).toContain(document.markdown);
    expect(attached.text).toContain("Partial excerpt");
    expect(attached.url).toBe(document.url);
    await expect(restored.list("missing", amble)).rejects.toThrow("CONTEXT_SCOPE_DENIED");
    expect((await restored.remove("ws-1", result.review.id, amble)).items).toEqual([]);
    expect(read).toHaveBeenCalledOnce();
    await restored.dispose();
  } finally {
    await service.dispose();
    await rm(root, { recursive: true, force: true });
  }
});
test("failed writes retain a review, expiry denies saving, malformed data remains intact", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-context-corrupt-"));
  let clock = 0;
  const store = createContextStore(root);
  const { amble } = api();
  const failure = vi.fn().mockRejectedValueOnce(new Error("disk")).mockImplementation(store.write);
  const service = createContextService({ read: store.read, write: failure }, () => clock);
  try {
    const result = await service.preview("ws-1", document.url, amble);
    if (result.status !== "resolved") throw new Error("expected review");
    await expect(service.save("ws-1", result.review.id, amble)).rejects.toThrow("disk");
    expect((await service.save("ws-1", result.review.id, amble)).items).toHaveLength(1);
    const expired = await service.preview("ws-1", document.url, amble);
    if (expired.status !== "resolved") throw new Error("expected review");
    clock = 21 * 60_000;
    await expect(service.save("ws-1", expired.review.id, amble)).rejects.toThrow(
      "CONTEXT_REVIEW_EXPIRED",
    );
    const file = path.join(root, (await readdir(root)).find((name) => name.endsWith(".json"))!);
    await writeFile(file, "broken data");
    await expect(service.list("ws-1", amble)).rejects.toThrow("CONTEXT_STORAGE_INVALID");
    expect(await readFile(file, "utf8")).toBe("broken data");
  } finally {
    await service.dispose();
    await rm(root, { recursive: true, force: true });
  }
});
