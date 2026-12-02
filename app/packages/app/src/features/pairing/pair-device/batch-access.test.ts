import { expect, it, vi } from "vitest";
import { applyAccessBatch, type AccessResult, type PairedEntry } from "./batch-access";

const entries: PairedEntry[] = [
  { kind: "owner", id: "same", label: "Phone" },
  { kind: "user", id: "same", label: "Phone", app: "Notes" },
];
const targets = [
  { workspaceId: "notes", scriptName: "dev", title: "Notes" },
  { workspaceId: "stock", scriptName: "start", title: "Stock" },
];

it("does not revoke grants for an unavailable permission replacement", async () => {
  const revoke = vi.fn();
  await applyAccessBatch({
    entries,
    replacement: { kind: "owner" },
    revoke,
    publish: vi.fn(),
    isCurrent: () => true,
  });
  expect(revoke).not.toHaveBeenCalled();
});

it("revokes exactly the selected grant families, retaining same-ID grants independently", async () => {
  const revoke = vi.fn().mockResolvedValue(undefined);
  const invite = vi.fn();
  const publish = vi.fn();
  await applyAccessBatch({
    entries: [entries[0], entries[1]],
    replacement: null,
    revoke,
    invite,
    publish,
    isCurrent: () => true,
  });
  expect(revoke.mock.calls).toEqual([[entries[0]], [entries[1]]]);
  expect(invite).not.toHaveBeenCalled();
  expect(publish.mock.lastCall?.[0]).toHaveLength(2);
});

it("revokes all old grants before issuing exact app replacements and retains links as they arrive", async () => {
  const order: string[] = [];
  const revoke = vi.fn(async (entry: PairedEntry) => {
    order.push(`revoke:${entry.id}`);
  });
  const invite = vi.fn(async (entry: PairedEntry, target) => {
    order.push(`invite:${entry.id}`);
    return `${entry.kind}:${target.workspaceId}`;
  });
  const publish = vi.fn();
  await applyAccessBatch({
    entries,
    replacement: { kind: "user", targets },
    revoke,
    invite,
    publish,
    isCurrent: () => true,
  });
  expect(order.slice(0, 2)).toEqual(["revoke:same", "revoke:same"]);
  expect(invite.mock.calls).toEqual(
    entries.flatMap((entry) => targets.map((target) => [entry, target])),
  );
  const final = publish.mock.lastCall?.[0] as AccessResult[];
  expect(final.every((result) => result.revoked && result.invitations.length === 2)).toBe(true);
  expect(publish.mock.calls[0][0][0].invitations).toEqual([]);
});

it("never creates replacement authority after an uncertain revocation and continues other grants", async () => {
  const revoke = vi
    .fn()
    .mockResolvedValue(undefined)
    .mockRejectedValueOnce(new Error("private detail"));
  const invite = vi.fn().mockResolvedValue("new-link");
  const publish = vi.fn();
  await applyAccessBatch({
    entries,
    replacement: { kind: "owner" },
    revoke,
    invite,
    publish,
    isCurrent: () => true,
  });
  expect(revoke).toHaveBeenCalledTimes(2);
  expect(invite.mock.calls).toEqual([
    [entries[1], undefined],
  ]);
  expect(publish.mock.lastCall?.[0][0]).toMatchObject({ revoked: false, invitations: [] });
  expect(JSON.stringify(publish.mock.calls)).not.toContain("private detail");
});

it("reports partial invitation failure without restoring old access or discarding successful links", async () => {
  const revoke = vi.fn().mockResolvedValue(undefined);
  const invite = vi.fn().mockResolvedValue("link").mockRejectedValueOnce(new Error("secret"));
  const publish = vi.fn();
  await applyAccessBatch({
    entries: [entries[0]],
    replacement: { kind: "user", targets },
    revoke,
    invite,
    publish,
    isCurrent: () => true,
  });
  expect(revoke).toHaveBeenCalledOnce();
  expect(invite).toHaveBeenCalledTimes(2);
  expect(publish.mock.lastCall?.[0][0]).toMatchObject({
    revoked: true,
    failedInvitations: 1,
    invitations: [{ title: "Stock", link: "link" }],
  });
});

it.each(["revoke", "invite"])(
  "stops later mutations and publishing when the host retires during %s",
  async (phase) => {
    let current = true;
    const revoke = vi.fn(async () => {
      if (phase === "revoke") current = false;
    });
    const invite = vi.fn(async () => {
      current = false;
      return "link";
    });
    const publish = vi.fn();
    await applyAccessBatch({
      entries,
      replacement: { kind: "user", targets },
      revoke,
      invite,
      publish,
      isCurrent: () => current,
    });
    expect(revoke).toHaveBeenCalledTimes(phase === "revoke" ? 1 : 2);
    expect(invite).toHaveBeenCalledTimes(phase === "revoke" ? 0 : 1);
    expect(publish).toHaveBeenCalledTimes(phase === "revoke" ? 0 : 2);
  },
);
