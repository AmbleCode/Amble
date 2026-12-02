import { expect, test, vi } from "vitest";
import { createContextModel, type ContextPort } from "../client/model";
import type { Shelf } from "../shared/actions";
const shelf: Shelf = { workspaceId: "ws-1", workspaceName: "Checkout", items: [], connections: [] };
const review = {
  id: "00000000-0000-4000-8000-000000000001",
  document: {
    provider: "slack" as const,
    url: "https://acme.slack.com/archives/C1/p1234567890123456",
    title: "Discussion",
    markdown: "Exact body",
    messageCount: 1,
    truncated: false,
    readAt: "2026-10-04T12:00:00.000Z",
  },
};
const port = (): ContextPort => ({
  list: async () => shelf,
  preview: async () => ({ status: "resolved", review }),
  save: async () => ({ ...shelf, items: [review] }),
  remove: async () => shelf,
  discard: async () => null,
});

test.each(["save", "remove"] as const)(
  "%s invalidates an older shelf refresh",
  async (operation) => {
    const model = createContextModel();
    const target = port();
    model.connect(target);
    await model.refresh();
    model.link(review.document.url);
    await model.read();
    let resolve!: (value: Shelf) => void;
    target.list = () =>
      new Promise((done) => {
        resolve = done;
      });
    const pending = model.refresh();
    if (operation === "save") await model.save();
    else await model.remove(review.id);
    const confirmed = model.getSnapshot().shelf;
    expect(model.getSnapshot().loading).toBe(false);
    resolve({ ...shelf, items: operation === "save" ? [] : [review] });
    await pending;
    expect(model.getSnapshot().shelf).toEqual(confirmed);
    model.dispose();
  },
);
test("drafts survive tab changes, duplicate reads are prevented, and failed saves retain review", async () => {
  const model = createContextModel();
  const target = port();
  target.preview = vi.fn(target.preview);
  target.save = vi
    .fn()
    .mockRejectedValueOnce(new Error("CONTEXT_SAVE_FAILED: Try saving again."))
    .mockResolvedValue({ ...shelf, items: [review] });
  model.connect(target);
  model.link(review.document.url);
  model.tab("read");
  model.tab("saved");
  model.tab("read");
  expect(model.getSnapshot().link).toBe(review.document.url);
  await Promise.all([model.read(), model.read()]);
  expect(target.preview).toHaveBeenCalledOnce();
  await model.save();
  expect(model.getSnapshot().review).toEqual(review);
  await model.save();
  expect(model.getSnapshot().shelf?.items).toHaveLength(1);
  expect(model.getSnapshot().tab).toBe("saved");
  model.dispose();
});

test("closing either of two panels keeps the surviving panel connected", async () => {
  for (const closeFirst of [true, false]) {
    const model = createContextModel();
    const first = port();
    const second = port();
    first.preview = vi.fn(first.preview);
    second.preview = vi.fn(second.preview);
    const disconnectFirst = model.connect(first);
    const disconnectSecond = model.connect(second);
    if (closeFirst) disconnectFirst();
    else disconnectSecond();
    model.link(review.document.url);
    await model.read();
    expect(model.getSnapshot().review).toEqual(review);
    expect(closeFirst ? second.preview : first.preview).toHaveBeenCalledOnce();
    model.dispose();
    expect(model.getSnapshot().review).toBeNull();
    expect(model.getSnapshot().shelf).toBeNull();
    disconnectFirst();
    disconnectSecond();
  }
});
test("dismissed, edited and disconnected reads cannot replace the view; late reviews are discarded", async () => {
  const model = createContextModel();
  const target = port();
  let resolve!: (result: { status: "resolved"; review: typeof review }) => void;
  target.preview = () =>
    new Promise((done) => {
      resolve = done;
    });
  target.discard = vi.fn(target.discard);
  const disconnect = model.connect(target);
  model.link(review.document.url);
  const pending = model.read();
  model.cancel();
  model.link("a partial new link");
  disconnect();
  resolve({ status: "resolved", review });
  await pending;
  expect(model.getSnapshot().review).toBeNull();
  expect(model.getSnapshot().link).toBe("a partial new link");
  expect(target.discard).toHaveBeenCalledWith(review.id);
  model.dispose();
});
