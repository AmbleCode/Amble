import { randomUUID } from "node:crypto";
import type { PaseoApi } from "@getpaseo/client";
import type { ContextStore } from "./store";
import { documentSchema, providerSchema, type Excerpt, type Shelf } from "../shared/actions";
import { attachmentText, filterExcerpts, sources, countLabel } from "../shared/presentation";

export function createContextService(store: ContextStore, now = Date.now, newId = randomUUID) {
  const reviews = new Map<
    string,
    { workspaceId: string; projectId: string; expiresAt: number; excerpt: Excerpt }
  >();
  let tail: Promise<unknown> = Promise.resolve();
  let disposed = false;
  let reads = 0;
  const check = () => {
    if (disposed) throw new Error("CONTEXT_STOPPED: The extension has stopped.");
  };
  const exclusive = <T>(fn: () => Promise<T>): Promise<T> => {
    const task = tail.then(() => {
      check();
      return fn();
    });
    tail = task.catch(() => {});
    return task;
  };
  async function selected(workspaceId: string, paseo: PaseoApi) {
    check();
    const workspace = await paseo.workspaces.ref(workspaceId).refresh();
    if (!workspace || workspace.archivingAt)
      throw new Error("CONTEXT_SCOPE_DENIED: Select an active workspace.");
    return workspace;
  }
  async function shelf(workspaceId: string, paseo: PaseoApi): Promise<Shelf> {
    const workspace = await selected(workspaceId, paseo);
    // Current hosts list every connectable provider; the shelf only reads the ones it can cite.
    const connections = ((await paseo.integrations?.list()) ?? []).filter(
      (connection): connection is Shelf["connections"][number] =>
        providerSchema.safeParse(connection.provider).success,
    );
    const items = await store.read(workspaceId, workspace.projectId);
    return { workspaceId, workspaceName: workspace.name, connections, items };
  }
  return {
    list: (workspaceId: string, paseo: PaseoApi) => exclusive(() => shelf(workspaceId, paseo)),
    async preview(workspaceId: string, url: string, paseo: PaseoApi) {
      const workspace = await selected(workspaceId, paseo);
      if (!paseo.integrations)
        throw new Error("CONTEXT_HOST_UNSUPPORTED: Update this computer to read linked context.");
      if (reads >= 3) throw new Error("CONTEXT_READ_BUSY: Wait for a current read to finish.");
      reads++;
      try {
        const result = await paseo.integrations.read(url);
        check();
        if (result.status === "unavailable") return result;
        // Revalidate after external work before retaining private data.
        const current = await selected(workspaceId, paseo);
        if (current.projectId !== workspace.projectId)
          throw new Error("CONTEXT_SCOPE_DENIED: The workspace changed during this read.");
        for (const [id, review] of reviews) if (review.expiresAt < now()) reviews.delete(id);
        if (reviews.size >= 20)
          throw new Error(
            "CONTEXT_REVIEW_LIMIT: Save or discard a review before reading another link.",
          );
        const excerpt = { id: newId(), document: documentSchema.parse(result.document) };
        reviews.set(excerpt.id, {
          workspaceId,
          projectId: workspace.projectId,
          expiresAt: now() + 20 * 60_000,
          excerpt,
        });
        return { status: "resolved" as const, review: structuredClone(excerpt) };
      } finally {
        reads--;
      }
    },
    save: (workspaceId: string, id: string, paseo: PaseoApi) =>
      exclusive(async () => {
        const current = await shelf(workspaceId, paseo);
        if (current.items.some((item) => item.id === id)) return current;
        const review = reviews.get(id);
        const workspace = await selected(workspaceId, paseo);
        if (
          !review ||
          review.workspaceId !== workspaceId ||
          review.projectId !== workspace.projectId ||
          review.expiresAt < now()
        )
          throw new Error(
            "CONTEXT_REVIEW_EXPIRED: Read the link again before saving. Nothing has been saved.",
          );
        if (current.items.length >= 100)
          throw new Error(
            "CONTEXT_STORAGE_LIMIT: Delete an unneeded excerpt before saving another.",
          );
        const items = [review.excerpt, ...current.items];
        await store.write(workspaceId, workspace.projectId, items);
        reviews.delete(id);
        return { ...current, items };
      }),
    remove: (workspaceId: string, id: string, paseo: PaseoApi) =>
      exclusive(async () => {
        const current = await shelf(workspaceId, paseo);
        const workspace = await selected(workspaceId, paseo);
        const items = current.items.filter((item) => item.id !== id);
        await store.write(workspaceId, workspace.projectId, items);
        return { ...current, items };
      }),
    discard: async (workspaceId: string, id: string, paseo: PaseoApi) => {
      await selected(workspaceId, paseo);
      if (reviews.get(id)?.workspaceId === workspaceId) reviews.delete(id);
      return null;
    },
    search: async (workspaceId: string, query: string, paseo: PaseoApi) => {
      const current = await exclusive(() => shelf(workspaceId, paseo));
      return {
        items: filterExcerpts(current.items, query, "all")
          .slice(0, 30)
          .map(({ id, document }) => ({
            id,
            identifier: sources[document.provider].label,
            title: document.title,
            subtitle: `${countLabel(document)} · Read ${document.readAt}${document.truncated ? " · Partial" : ""}`,
            url: document.url,
            text: attachmentText(document),
            resourceType: "linked-context",
          })),
      };
    },
    async dispose() {
      disposed = true;
      await tail;
      reviews.clear();
    },
  };
}
