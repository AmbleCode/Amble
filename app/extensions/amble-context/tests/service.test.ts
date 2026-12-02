import { mkdtemp, rm, readFile, writeFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { PaseoApi } from "@getpaseo/client";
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
    paseo: {
      integrations: { list: async () => [{ provider: "linear", connected: true }], read },
      workspaces: {
        ref: (id: string) => ({
          refresh: async () =>
            id === "missing"
              ? null
              : { id, projectId: `project-${id}`, name: id, archivingAt: null },
        }),
      },
    } as unknown as PaseoApi,
  };
}
test("lists only the providers the shelf can cite when the host reports more", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-context-"));
  const service = createContextService(createContextStore(root));
  const { paseo } = api();
  const hostProviders = ["slack", "linear", "gitlab", "jira", "asana", "trello", "sentry", "figma"];
  (paseo as unknown as { integrations: { list: () => Promise<unknown[]> } }).integrations.list =
    async () => hostProviders.map((provider) => ({ provider, connected: false }));
  try {
    const shelf = await service.list("ws-1", paseo);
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
  const { paseo, read } = api();
  try {
    expect((await service.list("ws-1", paseo)).items).toEqual([]);
    const result = await service.preview("ws-1", document.url, paseo);
    if (result.status !== "resolved") throw new Error("expected review");
    await expect(service.save("ws-2", result.review.id, paseo)).rejects.toThrow(
      "CONTEXT_REVIEW_EXPIRED",
    );
    const [first, retry] = await Promise.all([
      service.save("ws-1", result.review.id, paseo),
      service.save("ws-1", result.review.id, paseo),
    ]);
    expect(first.items).toEqual(retry.items);
    expect(first.items).toHaveLength(1);
    expect(first.items[0].document).toEqual(document);
    const restored = createContextService(createContextStore(root));
    expect((await restored.list("ws-1", paseo)).items).toEqual(first.items);
    expect((await restored.search("ws-2", "", paseo)).items).toEqual([]);
    const attached = (await restored.search("ws-1", "Dana", paseo)).items[0];
    expect(attached.text).toContain(document.markdown);
    expect(attached.text).toContain("Partial excerpt");
    expect(attached.url).toBe(document.url);
    await expect(restored.list("missing", paseo)).rejects.toThrow("CONTEXT_SCOPE_DENIED");
    expect((await restored.remove("ws-1", result.review.id, paseo)).items).toEqual([]);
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
  const { paseo } = api();
  const failure = vi.fn().mockRejectedValueOnce(new Error("disk")).mockImplementation(store.write);
  const service = createContextService({ read: store.read, write: failure }, () => clock);
  try {
    const result = await service.preview("ws-1", document.url, paseo);
    if (result.status !== "resolved") throw new Error("expected review");
    await expect(service.save("ws-1", result.review.id, paseo)).rejects.toThrow("disk");
    expect((await service.save("ws-1", result.review.id, paseo)).items).toHaveLength(1);
    const expired = await service.preview("ws-1", document.url, paseo);
    if (expired.status !== "resolved") throw new Error("expected review");
    clock = 21 * 60_000;
    await expect(service.save("ws-1", expired.review.id, paseo)).rejects.toThrow(
      "CONTEXT_REVIEW_EXPIRED",
    );
    const file = path.join(
      root,
      (await readdir(root)).find((name) => name.endsWith(".json"))!,
    );
    await writeFile(file, "broken data");
    await expect(service.list("ws-1", paseo)).rejects.toThrow("CONTEXT_STORAGE_INVALID");
    expect(await readFile(file, "utf8")).toBe("broken data");
  } finally {
    await service.dispose();
    await rm(root, { recursive: true, force: true });
  }
});
