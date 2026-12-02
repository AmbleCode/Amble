import { describe, expect, it, vi } from "vitest";
import type { Artifact, ArtifactsResult } from "@getpaseo/protocol/artifacts";
import type { ArtifactsPorts } from "@/features/agent-session/artifacts";
import { createPublishedCatalog, type PublishedHost } from "./published";

function artifact(id: string, patch: Partial<Artifact> = {}): Artifact {
  return {
    id,
    kind: "markdown",
    title: id,
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-02T00:00:00.000Z",
    archivedAt: null,
    versionCount: 1,
    currentVersionId: `${id}-v1`,
    currentVersion: 1,
    currentContentHash: "a".repeat(64),
    contentBytes: 10,
    ...patch,
  };
}

const listed = (...ids: string[]): ArtifactsResult => ({
  kind: "list",
  artifacts: ids.map((id) => artifact(id)),
});

function host(
  serverId: string,
  request: ArtifactsPorts["request"],
  patch: Partial<PublishedHost> = {},
): PublishedHost {
  let sequence = 0;
  return {
    serverId,
    serverName: serverId.toUpperCase(),
    connected: true,
    denied: false,
    supported: true,
    connection: 1,
    ports: {
      supports: () => true,
      request,
      newRequestId: () => `${serverId}-${++sequence}`,
    },
    ...patch,
  };
}

function deferred() {
  let resolve: (result: ArtifactsResult) => void = () => {};
  const promise = new Promise<ArtifactsResult>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const titles = (catalog: ReturnType<typeof createPublishedCatalog>) =>
  catalog.getSnapshot().entries.map((entry) => `${entry.serverId}:${entry.published.title}`);

describe("published artifacts from several computers", () => {
  it("lists every capable computer, including archived items, and skips older ones silently", async () => {
    const mac = vi.fn<ArtifactsPorts["request"]>(async () => listed("plan"));
    const pc = vi.fn<ArtifactsPorts["request"]>(async () => listed("report"));
    const old = vi.fn<ArtifactsPorts["request"]>(async () => listed("never"));
    const catalog = createPublishedCatalog();
    catalog.updateHosts([host("mac", mac), host("old", old, { supported: false }), host("pc", pc)]);
    await settle();
    expect(titles(catalog)).toEqual(["mac:plan", "pc:report"]);
    expect(mac.mock.calls[0]).toMatchObject([
      { type: "artifacts.request", action: { op: "list", includeArchived: true } },
    ]);
    expect(old).not.toHaveBeenCalled();
    expect(catalog.getSnapshot().hosts.map((entry) => [entry.serverId, entry.status])).toEqual([
      ["mac", "ready"],
      ["pc", "ready"],
    ]);
  });

  it("reports a damaged or unreachable store without losing the other computers", async () => {
    const catalog = createPublishedCatalog();
    catalog.updateHosts([
      host("mac", async () => listed("plan")),
      host("damaged", async () => ({
        kind: "error",
        code: "ARTIFACTS_UNAVAILABLE",
        message: "Artifact storage could not be read.",
      })),
      host("silent", async () => {
        throw new Error("timeout");
      }),
    ]);
    await settle();
    expect(titles(catalog)).toEqual(["mac:plan"]);
    expect(catalog.getSnapshot().hosts).toEqual([
      { serverId: "mac", serverName: "MAC", status: "ready" },
      {
        serverId: "damaged",
        serverName: "DAMAGED",
        status: "error",
        message: "Artifact storage could not be read.",
      },
      { serverId: "silent", serverName: "SILENT", status: "error" },
    ]);
  });

  it("reads once per connection and again only for a new connection or a retry", async () => {
    const request = vi.fn<ArtifactsPorts["request"]>(async () => listed("plan"));
    const catalog = createPublishedCatalog();
    catalog.updateHosts([host("mac", request)]);
    await settle();
    catalog.updateHosts([host("mac", request)]);
    await settle();
    expect(request).toHaveBeenCalledTimes(1);
    catalog.updateHosts([host("mac", request, { connection: 2 })]);
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    await catalog.refresh("mac");
    expect(request).toHaveBeenCalledTimes(3);
    await catalog.refresh();
    expect(request).toHaveBeenCalledTimes(4);
  });

  it("keeps listed items while a computer is offline and drops them when access ends", async () => {
    const request = vi.fn<ArtifactsPorts["request"]>(async () => listed("plan"));
    const catalog = createPublishedCatalog();
    catalog.updateHosts([host("mac", request)]);
    await settle();
    catalog.updateHosts([host("mac", request, { connected: false, supported: false })]);
    expect(titles(catalog)).toEqual(["mac:plan"]);
    catalog.updateHosts([host("mac", request, { connected: false, denied: true })]);
    expect(titles(catalog)).toEqual([]);

    catalog.updateHosts([host("mac", request)]);
    await settle();
    catalog.updateHosts([host("mac", request, { supported: false })]);
    expect(titles(catalog)).toEqual([]);

    catalog.updateHosts([host("mac", request)]);
    await settle();
    catalog.updateHosts([]);
    expect(catalog.getSnapshot()).toEqual({ entries: [], hosts: [] });
  });

  it("drops listed items when a later read is refused", async () => {
    let denied = false;
    const catalog = createPublishedCatalog();
    catalog.updateHosts([
      host("mac", async () =>
        denied
          ? { kind: "error", code: "ARTIFACTS_DENIED", message: "No access." }
          : listed("plan"),
      ),
    ]);
    await settle();
    denied = true;
    await catalog.refresh();
    expect(titles(catalog)).toEqual([]);
    expect(catalog.getSnapshot().hosts[0]).toMatchObject({ status: "error" });
  });

  it("ignores replies that arrive after reconnection or disposal", async () => {
    const first = deferred();
    const second = deferred();
    const request = vi
      .fn<ArtifactsPorts["request"]>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const catalog = createPublishedCatalog();
    const listener = vi.fn();
    catalog.subscribe(listener);
    catalog.updateHosts([host("mac", request)]);
    expect(catalog.getSnapshot().hosts[0].status).toBe("loading");
    catalog.updateHosts([host("mac", request, { connection: 2 })]);
    second.resolve(listed("new"));
    await settle();
    first.resolve(listed("stale"));
    await settle();
    expect(titles(catalog)).toEqual(["mac:new"]);

    const late = deferred();
    request.mockReturnValueOnce(late.promise);
    const pending = catalog.refresh();
    catalog.dispose();
    listener.mockClear();
    late.resolve(listed("late"));
    await pending;
    expect(listener).not.toHaveBeenCalled();
    expect(catalog.getSnapshot().entries).toEqual([]);
    // An effect replay reconnects the same catalog.
    request.mockResolvedValueOnce(listed("again"));
    catalog.updateHosts([host("mac", request, { connection: 2 })]);
    await settle();
    expect(titles(catalog)).toEqual(["mac:again"]);
  });
});
